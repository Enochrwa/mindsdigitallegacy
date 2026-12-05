import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field, Notice } from "@/components/auth/AuthShell";
import { ConnectedAccounts } from "@/components/auth/ConnectedAccounts";
import { PasswordField } from "@/components/auth/PasswordField";
import { RecoveryCodes } from "@/components/auth/RecoveryCodes";
import { TotpEnrollment } from "@/components/auth/TotpEnrollment";
import { failureText, inputClass, problemMap } from "@/components/auth/helpers";
import { api } from "@/lib/api";
import type { ApiResult, Profile } from "@/lib/api";
import { countryName } from "@/lib/countries";
import { useRefreshSession, useClearSession } from "@/lib/session";
import { useNavigate } from "@tanstack/react-router";
import { useGuard } from "./guard";

type Message = { kind: "error" | "success"; text: string } | null;

/** "123 456" and "abcde-fghij " are fine to type or paste; the API ignores the spacing too. */
const compact = (code: string): string => code.replace(/\s/g, "");

function Card({ title, children, id }: { title: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border p-5">
      <h2 id={id} className="font-bold text-primary">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function SecuritySection({ user }: { user: Profile }) {
  return (
    <div className="space-y-6">
      <PasswordCard user={user} />
      <EmailCard user={user} />
      <TwoStepCard user={user} />
      {/* ConnectedAccounts draws its own "Sign-in methods" heading. */}
      <section className="rounded-xl border border-border p-5">
        <ConnectedAccounts hasPassword={user.hasPassword} />
      </section>
      <SessionsCard />
      <ActivityCard />
    </div>
  );
}

// ------------------------------------------------------------------ password

function PasswordCard({ user }: { user: Profile }) {
  const refresh = useRefreshSession();
  const guard = useGuard();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<Message>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setMessage(null);
    setBusy(true);
    const r = await guard(() =>
      api.users.changePassword({
        ...(user.hasPassword ? { currentPassword: current } : {}),
        newPassword: next,
      }),
    );
    setBusy(false);
    if (r.ok) {
      setCurrent("");
      setNext("");
      await refresh();
      return setMessage({
        kind: "success",
        text: user.hasPassword
          ? "Password changed. Your other devices were signed out."
          : "Password added. You can now sign in with your email and password too.",
      });
    }
    if (r.reason === "invalid_credentials")
      return setError("That current password is not correct.");
    if (r.reason === "validation") {
      return setError(problemMap(r.problems)["newPassword"] ?? "Choose a different password.");
    }
    setMessage({ kind: "error", text: failureText(r.reason) });
  };

  return (
    <Card title={user.hasPassword ? "Password" : "Add a password"} id="pw-h">
      {!user.hasPassword && (
        <p className="mb-3 text-sm text-muted-foreground">
          You sign in with a connected account (such as Google or GitHub). Adding a password gives
          you another way in if that account is ever unavailable.
        </p>
      )}
      <form onSubmit={(e) => void submit(e)} className="max-w-sm space-y-4">
        {user.hasPassword && (
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        )}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          meter
          value={next}
          personal={[user.displayName, user.email.split("@")[0] ?? ""]}
          onSuggest={setNext}
          onChange={(e) => setNext(e.target.value)}
          error={error}
        />
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button
          type="submit"
          variant="gold"
          disabled={busy || next.length < 10 || (user.hasPassword && current === "")}
        >
          {busy ? "Saving…" : user.hasPassword ? "Change password" : "Add password"}
        </Button>
      </form>
    </Card>
  );
}

// --------------------------------------------------------------------- email

function EmailCard({ user }: { user: Profile }) {
  const refresh = useRefreshSession();
  const guard = useGuard();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    const r = await guard(() => api.users.requestEmailChange(email.trim().toLowerCase()));
    setBusy(false);
    if (r.ok) {
      setEmail("");
      await refresh();
      return setMessage({
        kind: "success",
        text: "Check the inbox of your new address and open the link we sent. Your email will not change until you do. We also told your current address.",
      });
    }
    if (r.reason === "validation") {
      return setMessage({
        kind: "error",
        text: problemMap(r.problems)["newEmail"] ?? "Enter a valid email address.",
      });
    }
    setMessage({ kind: "error", text: failureText(r.reason) });
  };

  const cancel = async () => {
    await api.users.cancelEmailChange();
    await refresh();
  };

  return (
    <Card title="Email address" id="email-h">
      <p className="text-sm">
        Current: <strong>{user.email}</strong>
        {user.emailVerified ? " (verified)" : ""}
      </p>
      {user.pendingEmail !== null && (
        <div className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-sm">
          Waiting for you to confirm <strong>{user.pendingEmail}</strong>. Open the link we sent
          there.
          <Button variant="outline" size="sm" className="ml-3" onClick={() => void cancel()}>
            Cancel change
          </Button>
        </div>
      )}
      <form onSubmit={(e) => void request(e)} className="mt-4 max-w-sm space-y-3">
        <Field label="New email address">
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button type="submit" variant="outline" disabled={busy || !email.includes("@")}>
          {busy ? "Sending…" : "Change email"}
        </Button>
      </form>
    </Card>
  );
}

// ----------------------------------------------------------- two-step verify

function TwoStepCard({ user }: { user: Profile }) {
  const client = useQueryClient();
  const refresh = useRefreshSession();
  const guard = useGuard();
  const status = useQuery({
    queryKey: ["mfa", user.mfaEnabled],
    queryFn: async () => {
      const r = await api.users.mfaStatus();
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"off" | "regen" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const done = async (text: string) => {
    setCode("");
    setMode(null);
    setSetup(null);
    setMessage({ kind: "success", text });
    await refresh();
    await client.invalidateQueries({ queryKey: ["mfa"] });
  };

  const fail = (r: Extract<ApiResult<unknown>, { ok: false }>) =>
    setMessage({
      kind: "error",
      text:
        r.reason === "rejected" && r.code === "CODE_ALREADY_USED"
          ? "That code was already used. Wait for your app to show a new one (up to 30 seconds), then try again."
          : r.reason === "rejected" && r.code === "INVALID_CODE"
            ? "That code is not right. Use the newest one from your app, and check that your phone's clock is set automatically."
            : r.reason === "rejected" && r.code === "MFA_REQUIRED_FOR_STAFF"
              ? "Staff accounts must keep two-step verification on."
              : failureText(r.reason),
    });

  const begin = async () => {
    setMessage(null);
    setBusy(true);
    const r = await guard(() => api.users.mfaSetup());
    setBusy(false);
    if (r.ok) setSetup(r.data);
    else fail(r);
  };

  const enable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await guard(() => api.users.mfaEnable(compact(code)));
    setBusy(false);
    if (!r.ok) return fail(r);
    setCodes(r.data.recoveryCodes);
    await done("Two-step verification is on. Save your recovery codes below.");
  };

  const confirmOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await guard(() => api.users.mfaDisable(compact(code)));
    setBusy(false);
    if (!r.ok) return fail(r);
    await done("Two-step verification is off.");
  };

  const regenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await guard(() => api.users.mfaNewRecoveryCodes(compact(code)));
    setBusy(false);
    if (!r.ok) return fail(r);
    setCodes(r.data.recoveryCodes);
    await done("New recovery codes created. The old ones no longer work.");
  };

  const enabled = status.data?.enabled ?? user.mfaEnabled;

  return (
    <Card title="Two-step verification" id="mfa-h">
      <p className="text-sm text-muted-foreground">
        {enabled
          ? "On. After your password, you confirm it's you in one of the three ways below."
          : "Add a code from an authenticator app (such as Google Authenticator or Authy) as a second step when you sign in."}
      </p>
      {enabled && status.data && (
        <>
          <ul className="mt-4 divide-y divide-border rounded-lg border border-border text-sm">
            {status.data.methods.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span>
                  <span className="font-medium">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {m.id === "app" && "A 6-digit code from your authenticator app."}
                    {m.id === "recovery" &&
                      `Single-use codes for a lost phone. ${String(status.data?.recoveryCodesLeft ?? 0)} left.`}
                    {m.id === "email" &&
                      (m.available
                        ? "We email a code to your verified address."
                        : "Not offered for staff accounts.")}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                    m.available ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {m.available ? "Ready" : "Unavailable"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!enabled && setup === null && (
        <Button className="mt-4" variant="gold" disabled={busy} onClick={() => void begin()}>
          Set up two-step verification
        </Button>
      )}

      {setup !== null && (
        <form onSubmit={(e) => void enable(e)} className="mt-4 max-w-md space-y-3">
          <TotpEnrollment secret={setup.secret} otpauthUri={setup.otpauthUri} />
          <Field label="6-digit code">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="gold" disabled={busy || code.length !== 6}>
              Turn on
            </Button>
            <Button type="button" variant="outline" onClick={() => setSetup(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {enabled && mode === null && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setMode("regen")}>
            New recovery codes
          </Button>
          {status.data?.required !== true && (
            <Button variant="outline" className="text-destructive" onClick={() => setMode("off")}>
              Turn off
            </Button>
          )}
        </div>
      )}

      {enabled && mode !== null && (
        <form
          onSubmit={(e) => void (mode === "off" ? confirmOff(e) : regenerate(e))}
          className="mt-4 max-w-sm space-y-3"
        >
          <Field label="Enter a code from your app (or a recovery code) to confirm">
            <input
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </Field>
          <div className="flex gap-2">
            <Button
              type="submit"
              variant={mode === "off" ? "destructive" : "gold"}
              disabled={busy || compact(code).length < 6}
            >
              {mode === "off" ? "Turn off" : "Create new codes"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setMode(null);
                setCode("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {codes !== null && (
        <div className="mt-4">
          <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
        </div>
      )}
      {message && (
        <div className="mt-3">
          <Notice kind={message.kind}>{message.text}</Notice>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ sessions

const when = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function SessionsCard() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const clear = useClearSession();
  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => {
      const r = await api.users.sessions();
      if (!r.ok) throw new Error(r.reason);
      return r.data.sessions;
    },
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const revoke = async (id: string, current: boolean) => {
    setBusy(id);
    setMessage(null);
    const r = await api.users.revokeSession(id);
    setBusy(null);
    if (!r.ok) return setMessage({ kind: "error", text: failureText(r.reason) });
    if (current) {
      clear();
      await navigate({ to: "/login" });
      return;
    }
    await client.invalidateQueries({ queryKey: ["sessions"] });
  };

  const signOutOthers = async () => {
    setBusy("others");
    const r = await api.users.signOutDevices(true);
    setBusy(null);
    if (!r.ok) return setMessage({ kind: "error", text: failureText(r.reason) });
    setMessage({ kind: "success", text: "Signed out of your other devices." });
    await client.invalidateQueries({ queryKey: ["sessions"] });
  };

  const signOutEverywhere = async () => {
    setBusy("all");
    const r = await api.users.signOutDevices(false);
    setBusy(null);
    if (!r.ok) return setMessage({ kind: "error", text: failureText(r.reason) });
    clear();
    await navigate({ to: "/login" });
  };

  const list = sessions.data ?? [];
  return (
    <Card title="Where you are signed in" id="sessions-h">
      {sessions.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
      {sessions.isError && (
        <p className="text-sm text-destructive">We could not load your devices.</p>
      )}
      <ul className="divide-y divide-border">
        {list.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-semibold">
                {s.device}
                {s.current && (
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    This device
                  </span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {s.place === null ? "Location unknown" : countryName(s.place)} · network {s.network}{" "}
                · last active {when(s.lastActiveAt)}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void revoke(s.id, s.current)}
            >
              {s.current ? "Sign out" : "Sign out this device"}
            </Button>
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <Button
          className="mt-3"
          variant="outline"
          disabled={busy !== null}
          onClick={() => void signOutOthers()}
        >
          Sign out my other devices
        </Button>
      )}
      <Button
        className="ml-0 mt-3 sm:ml-2"
        variant="outline"
        disabled={busy !== null}
        onClick={() => void signOutEverywhere()}
      >
        Sign out everywhere
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        Location is approximate and only shown when our host provides it.
      </p>
      {message && (
        <div className="mt-3">
          <Notice kind={message.kind}>{message.text}</Notice>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ activity

function ActivityCard() {
  const [page, setPage] = useState(1);
  const feed = useQuery({
    queryKey: ["activity", page],
    queryFn: async () => {
      const r = await api.users.activity(page);
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const data = feed.data;
  const pages = data === undefined ? 1 : Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <Card title="Security activity" id="activity-h">
      {data !== undefined && data.failedSignInsLast24h > 0 && (
        <div className="mb-3">
          <Notice kind="error">
            {data.failedSignInsLast24h} failed sign-in attempt
            {data.failedSignInsLast24h === 1 ? "" : "s"} in the last 24 hours. If that was not you,
            change your password.
          </Notice>
        </div>
      )}
      {feed.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
      {feed.isError && <p className="text-sm text-destructive">We could not load your activity.</p>}
      <ul className="divide-y divide-border">
        {data?.items.map((e) => (
          <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
            <span className={e.outcome === "failure" ? "text-destructive" : undefined}>
              {e.title}
            </span>
            <span className="text-xs text-muted-foreground">
              {when(e.at)} · network {e.network}
            </span>
          </li>
        ))}
      </ul>
      {data !== undefined && data.items.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
      )}
      {pages > 1 && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Newer
          </Button>
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Older
          </Button>
        </div>
      )}
    </Card>
  );
}
