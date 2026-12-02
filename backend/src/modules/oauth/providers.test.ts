import { SignJWT, exportJWK, generateKeyPair } from "jose";
import type { JWK } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { createProviders } from "./providers.js";
import { ProviderError } from "./oauth.types.js";
import type { HttpFetch, OAuthSettings } from "./oauth.types.js";

const KEYS = { clientId: "client-123", clientSecret: "SUPER-SECRET-VALUE" };
const SETTINGS: OAuthSettings = {
  google: KEYS,
  github: KEYS,
};
const REDIRECT = "https://api.example.rw/api/v1/auth/oauth/google/callback";
const TID = "9188040d-6c67-4c5b-b112-36a304b66dad";
const NONCE = "nonce-value-abc";

let signing: Awaited<ReturnType<typeof generateKeyPair>>;
let other: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;

beforeAll(async () => {
  signing = await generateKeyPair("RS256", { extractable: true });
  other = await generateKeyPair("RS256", { extractable: true });
  jwk = { ...(await exportJWK(signing.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
});

async function idToken(
  claims: Record<string, unknown>,
  opts: { key?: "signing" | "other"; exp?: string } = {},
) {
  const key = opts.key === "other" ? other.privateKey : signing.privateKey;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "5m")
    .sign(key);
}

interface Call {
  url: string;
  init?: RequestInit;
}

/** A fake internet: answers only the URLs a test registers, and records every call. */
function fakeNet(routes: Record<string, (init?: RequestInit) => object | Response>) {
  const calls: Call[] = [];
  const fetchFn: HttpFetch = (url, init) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (key === undefined) return Promise.reject(new Error(`unexpected request to ${url}`));
    const out = routes[key]?.(init);
    return Promise.resolve(out instanceof Response ? out : Response.json(out));
  };
  return { fetchFn, calls };
}

const jwks = () => ({ keys: [jwk] });
const exchangeInput = {
  code: "the-code",
  verifier: "v".repeat(43),
  redirectUri: REDIRECT,
  nonce: NONCE,
};

async function rejected(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(ProviderError);
    return err as ProviderError;
  }
  throw new Error("expected a rejection");
}

describe("authorize URLs", () => {
  const providers = createProviders(SETTINGS, () => Promise.reject(new Error("no network")));
  const params = {
    state: "STATE1",
    nonce: "NONCE1",
    challenge: "CHALLENGE1",
    redirectUri: REDIRECT,
  };

  it("sends the state and redirect address, and never the client secret", () => {
    for (const [id, adapter] of providers) {
      const url = new URL(adapter.authorizeUrl(params));
      expect(url.searchParams.get("state"), id).toBe("STATE1");
      expect(url.searchParams.get("redirect_uri"), id).toBe(REDIRECT);
      expect(url.searchParams.get("client_id"), id).toBe("client-123");
      expect(url.toString(), id).not.toContain("SUPER-SECRET");
      expect(url.protocol).toBe("https:");
    }
  });

  it("uses PKCE (S256) for Google and GitHub", () => {
    for (const id of ["google", "github"] as const) {
      const url = new URL(providers.get(id)?.authorizeUrl(params) ?? "");
      expect(url.searchParams.get("code_challenge"), id).toBe("CHALLENGE1");
      expect(url.searchParams.get("code_challenge_method"), id).toBe("S256");
    }
    expect(new URL(providers.get("google")?.authorizeUrl(params) ?? "").searchParams.get("nonce")).toBe(
      "NONCE1",
    );
  });

  it("offers only Google and GitHub", () => {
    expect([...providers.keys()].sort()).toEqual(["github", "google"]);
  });

  it("asks only for identity scopes", () => {
    expect(
      new URL(providers.get("google")?.authorizeUrl(params) ?? "").searchParams.get("scope"),
    ).toBe("openid email profile");
    expect(
      new URL(providers.get("github")?.authorizeUrl(params) ?? "").searchParams.get("scope"),
    ).toBe("read:user user:email");
  });

  it("only offers providers whose keys are set", () => {
    const some = createProviders({
      ...SETTINGS,
      github: undefined,
    });
    expect([...some.keys()]).toEqual(["google"]);
    expect(createProviders({}).size).toBe(0);
  });
});

describe("Google", () => {
  const claims = (over: Record<string, unknown> = {}) => ({
    iss: "https://accounts.google.com",
    aud: "client-123",
    sub: "g-1",
    nonce: NONCE,
    email: "ada@example.rw",
    email_verified: true,
    name: "Ada Uwase",
    ...over,
  });
  const run = (token: string, extra: Parameters<typeof fakeNet>[0] = {}) => {
    const net = fakeNet({
      "https://oauth2.googleapis.com/token": () => ({ id_token: token, access_token: "x" }),
      "https://www.googleapis.com/oauth2/v3/certs": jwks,
      ...extra,
    });
    const adapter = createProviders(SETTINGS, net.fetchFn).get("google");
    if (adapter === undefined) throw new Error("no adapter");
    return { net, result: adapter.exchange(exchangeInput) };
  };

  it("returns the verified identity", async () => {
    const { result } = run(await idToken(claims()));
    await expect(result).resolves.toEqual({
      provider: "google",
      subject: "g-1",
      email: "ada@example.rw",
      emailVerified: true,
      name: "Ada Uwase",
    });
  });

  it("sends the client secret and PKCE verifier in the POST body, not the URL", async () => {
    const { net, result } = run(await idToken(claims()));
    await result;
    const token = net.calls.find((c) => c.url.includes("token"));
    expect(token?.url).not.toContain("SUPER-SECRET");
    const body = (token?.init?.body as URLSearchParams).toString();
    expect(body).toContain("client_secret=SUPER-SECRET-VALUE");
    expect(body).toContain(`code_verifier=${"v".repeat(43)}`);
    expect(token?.init?.method).toBe("POST");
  });

  it("does not trust an email Google has not verified", async () => {
    const { result } = run(await idToken(claims({ email_verified: false })));
    expect((await result).emailVerified).toBe(false);
    const { result: text } = run(await idToken(claims({ email_verified: "true" })));
    expect((await text).emailVerified).toBe(true);
  });

  it("rejects a wrong nonce, audience, issuer, expiry and signing key", async () => {
    const bad: [string, Promise<string>][] = [
      ["nonce", idToken(claims({ nonce: "other" }))],
      ["audience", idToken(claims({ aud: "someone-else" }))],
      ["issuer", idToken(claims({ iss: "https://evil.example" }))],
      ["expired", idToken(claims(), { exp: "-10m" })],
      ["signature", idToken(claims(), { key: "other" })],
    ];
    for (const [name, token] of bad) {
      const { result } = run(await token);
      expect((await rejected(result)).code, name).toBe("invalid_token");
    }
  });

  it("rejects a token with no subject, an unsigned token and a missing id_token", async () => {
    const { result: noSub } = run(await idToken(claims({ sub: undefined })));
    expect((await rejected(noSub)).code).toBe("invalid_token");
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify(claims())).toString("base64url")}.`;
    const { result: none } = run(unsigned);
    expect((await rejected(none)).code).toBe("invalid_token");
    const net = fakeNet({ "https://oauth2.googleapis.com/token": () => ({ access_token: "x" }) });
    const adapter = createProviders(SETTINGS, net.fetchFn).get("google");
    expect((await rejected(adapter?.exchange(exchangeInput) ?? Promise.resolve())).code).toBe(
      "exchange_failed",
    );
  });

  it("reports a failing token endpoint without leaking provider text or secrets", async () => {
    const net = fakeNet({
      "https://oauth2.googleapis.com/token": () =>
        new Response('{"error":"invalid_grant","secret":"SUPER-SECRET-VALUE"}', { status: 400 }),
    });
    const err = await rejected(
      createProviders(SETTINGS, net.fetchFn).get("google")?.exchange(exchangeInput) ??
        Promise.resolve(),
    );
    expect(err.code).toBe("exchange_failed");
    expect(err.message).not.toContain("SUPER-SECRET");
  });

  it("caches the provider keys, and refreshes them once when a new key id appears", async () => {
    const token = await idToken(claims());
    let keySets = 0;
    let served: { keys: JWK[] } = { keys: [{ ...jwk, kid: "old" }] };
    const net = fakeNet({
      "https://oauth2.googleapis.com/token": () => ({ id_token: token }),
      "https://www.googleapis.com/oauth2/v3/certs": () => {
        keySets += 1;
        return served;
      },
    });
    const adapter = createProviders(SETTINGS, net.fetchFn).get("google");
    // First call: cached set lacks kid "k1", so one refresh is made. The server now serves the right key.
    served = { keys: [{ ...jwk, kid: "old" }] };
    const first = adapter?.exchange(exchangeInput);
    await expect(first).rejects.toBeInstanceOf(ProviderError);
    expect(keySets).toBe(2);
    served = { keys: [jwk] };
    await expect(adapter?.exchange(exchangeInput)).resolves.toMatchObject({ subject: "g-1" });
    const before = keySets;
    await adapter?.exchange(exchangeInput);
    expect(keySets).toBe(before);
  });
});

describe("GitHub", () => {
  const net = (emails: object, user: object = { id: 4242, login: "ada", name: null }) =>
    fakeNet({
      "https://github.com/login/oauth/access_token": () => ({ access_token: "gho_token" }),
      "https://api.github.com/user/emails": () => emails,
      "https://api.github.com/user": () => user,
    });
  const exchange = (n: ReturnType<typeof net>) =>
    createProviders(SETTINGS, n.fetchFn).get("github")?.exchange(exchangeInput) ??
    Promise.reject(new Error("none"));

  it("uses the primary verified address and a numeric id as the stable subject", async () => {
    const n = net([
      { email: "old@example.rw", primary: false, verified: true },
      { email: "ada@example.rw", primary: true, verified: true },
      { email: "unverified@example.rw", primary: false, verified: false },
    ]);
    await expect(exchange(n)).resolves.toEqual({
      provider: "github",
      subject: "4242",
      email: "ada@example.rw",
      emailVerified: true,
      name: "ada",
    });
    expect(n.calls.find((c) => c.url.endsWith("/user"))?.init?.headers).toMatchObject({
      Authorization: "Bearer gho_token",
      "User-Agent": "mdl-sign-in",
    });
  });

  it("sends the PKCE verifier when trading the code", async () => {
    const n = net([{ email: "ada@example.rw", primary: true, verified: true }]);
    await exchange(n);
    const token = n.calls.find((c) => c.url.includes("access_token"));
    const body = (token?.init?.body as URLSearchParams).toString();
    expect(body).toContain(`code_verifier=${"v".repeat(43)}`);
  });

  it("falls back to any verified address, and never to an unverified one", async () => {
    const some = await exchange(net([{ email: "x@example.rw", primary: false, verified: true }]));
    expect(some.email).toBe("x@example.rw");
    const none = await exchange(net([{ email: "x@example.rw", primary: true, verified: false }]));
    expect(none).toMatchObject({ email: undefined, emailVerified: false });
  });

  it("fails cleanly when GitHub returns no user id or no token", async () => {
    expect((await rejected(exchange(net([], {})))).code).toBe("profile_failed");
    const noToken = fakeNet({
      "https://github.com/login/oauth/access_token": () => ({ error: "bad_verification_code" }),
    });
    const err = await rejected(
      createProviders(SETTINGS, noToken.fetchFn).get("github")?.exchange(exchangeInput) ??
        Promise.resolve(),
    );
    expect(err.code).toBe("exchange_failed");
  });
});

