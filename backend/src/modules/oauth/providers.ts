import { getJson, createJwksCache, verifyIdToken } from "./oidc.js";
import type { JWTPayload } from "jose";
import { PROVIDER_LABEL, ProviderError } from "./oauth.types.js";
import type {
  AuthorizeParams,
  ExchangeInput,
  HttpFetch,
  IdentityProfile,
  OAuthSettings,
  ProviderAdapter,
  ProviderId,
  ProviderKeys,
} from "./oauth.types.js";

const form = (fields: Record<string, string>): URLSearchParams => new URLSearchParams(fields);

async function postForm(
  fetchFn: HttpFetch,
  url: string,
  fields: Record<string, string>,
): Promise<Record<string, unknown>> {
  const json = await getJson(fetchFn, url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form(fields),
  });
  if (typeof json !== "object" || json === null)
    throw new ProviderError("exchange_failed", "bad token response");
  return json as Record<string, unknown>;
}

const bearer = (token: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/json",
});

const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

function accessToken(body: Record<string, unknown>): string {
  const token = str(body["access_token"]);
  if (token === undefined) throw new ProviderError("exchange_failed", "no access token");
  return token;
}

// ------------------------------------------------------------------ OIDC providers

interface OidcSpec {
  id: ProviderId;
  keys: ProviderKeys;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUri: string;
  scope: string;
  /** Authorization Code flow with PKCE (S256). */
  pkce: boolean;
  accept: (claims: JWTPayload) => boolean;
  profile: (claims: JWTPayload) => Omit<IdentityProfile, "provider" | "subject">;
  extraAuthorize?: Record<string, string>;
}

function oidcProvider(
  spec: OidcSpec,
  fetchFn: HttpFetch,
  jwks: ReturnType<typeof createJwksCache>,
): ProviderAdapter {
  return {
    id: spec.id,
    label: PROVIDER_LABEL[spec.id],
    authorizeUrl(p: AuthorizeParams) {
      const q = new URLSearchParams({
        client_id: spec.keys.clientId,
        redirect_uri: p.redirectUri,
        response_type: "code",
        scope: spec.scope,
        state: p.state,
        nonce: p.nonce,
        ...spec.extraAuthorize,
        ...(spec.pkce ? { code_challenge: p.challenge, code_challenge_method: "S256" } : {}),
      });
      return `${spec.authorizeUrl}?${q.toString()}`;
    },
    async exchange(input: ExchangeInput) {
      const body = await postForm(fetchFn, spec.tokenUrl, {
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: input.redirectUri,
        client_id: spec.keys.clientId,
        client_secret: spec.keys.clientSecret,
        ...(spec.pkce ? { code_verifier: input.verifier } : {}),
      });
      const idToken = str(body["id_token"]);
      if (idToken === undefined) throw new ProviderError("exchange_failed", "no id_token");
      const claims = await verifyIdToken({
        idToken,
        jwksUri: spec.jwksUri,
        audience: spec.keys.clientId,
        nonce: input.nonce,
        accept: spec.accept,
        jwks,
      });
      return { provider: spec.id, subject: String(claims.sub), ...spec.profile(claims) };
    },
  };
}

/** Google writes `email_verified` as a boolean, and some older libraries as the text "true". */
const truthy = (v: unknown): boolean => v === true || v === "true";

// ------------------------------------------------------------------ the registry

export function createProviders(
  settings: OAuthSettings,
  fetchFn: HttpFetch = (url, init) => fetch(url, init),
): Map<ProviderId, ProviderAdapter> {
  const providers = new Map<ProviderId, ProviderAdapter>();
  const jwks = createJwksCache(fetchFn);

  if (settings.google) {
    providers.set(
      "google",
      oidcProvider(
        {
          id: "google",
          keys: settings.google,
          authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
          tokenUrl: "https://oauth2.googleapis.com/token",
          jwksUri: "https://www.googleapis.com/oauth2/v3/certs",
          scope: "openid email profile",
          pkce: true,
          extraAuthorize: { prompt: "select_account" },
          accept: (c) => c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com",
          profile: (c) => ({
            email: str(c["email"]),
            emailVerified: truthy(c["email_verified"]) && str(c["email"]) !== undefined,
            name: str(c["name"]) ?? str(c["email"]) ?? "Google user",
          }),
        },
        fetchFn,
        jwks,
      ),
    );
  }

  if (settings.github) {
    const keys = settings.github;
    const gh = (token: string): Record<string, string> => ({
      ...bearer(token),
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "mdl-sign-in",
    });
    providers.set("github", {
      id: "github",
      label: PROVIDER_LABEL.github,
      authorizeUrl: (p) =>
        `https://github.com/login/oauth/authorize?${new URLSearchParams({
          client_id: keys.clientId,
          redirect_uri: p.redirectUri,
          scope: "read:user user:email",
          state: p.state,
          allow_signup: "true",
          // GitHub supports PKCE for OAuth apps; the account requirements ask for it wherever available.
          code_challenge: p.challenge,
          code_challenge_method: "S256",
        }).toString()}`,
      async exchange(input) {
        const body = await postForm(fetchFn, "https://github.com/login/oauth/access_token", {
          client_id: keys.clientId,
          client_secret: keys.clientSecret,
          code: input.code,
          redirect_uri: input.redirectUri,
          code_verifier: input.verifier,
        });
        const token = accessToken(body);
        const user = (await getJson(fetchFn, "https://api.github.com/user", {
          headers: gh(token),
        })) as Record<string, unknown>;
        const id =
          typeof user["id"] === "number" || typeof user["id"] === "string"
            ? String(user["id"])
            : undefined;
        if (id === undefined) throw new ProviderError("profile_failed", "no user id");

        // The public profile email is often empty or unverified. Only a primary, verified address counts.
        const emails = await getJson(fetchFn, "https://api.github.com/user/emails", {
          headers: gh(token),
        });
        const list = Array.isArray(emails) ? (emails as Record<string, unknown>[]) : [];
        const verified = list.filter(
          (e) => e["verified"] === true && str(e["email"]) !== undefined,
        );
        const chosen = verified.find((e) => e["primary"] === true) ?? verified[0];
        const email = str(chosen?.["email"]);
        return {
          provider: "github",
          subject: id,
          email,
          emailVerified: email !== undefined,
          name: str(user["name"]) ?? str(user["login"]) ?? "GitHub user",
        };
      },
    });
  }

  return providers;
}
