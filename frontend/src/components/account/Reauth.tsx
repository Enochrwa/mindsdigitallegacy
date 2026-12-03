import { useCallback, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Notice } from "@/components/auth/AuthShell";
import { SocialButtons } from "@/components/auth/SocialButtons";
import { PasswordField } from "@/components/auth/PasswordField";
import { failureText, inputClass } from "@/components/auth/helpers";
import { api } from "@/lib/api";
import type { ApiResult, Profile } from "@/lib/api";
import { GuardContext } from "./guard";
import type { Guard } from "./guard";

const needsConfirm = (r: ApiResult<unknown>): boolean =>
  !r.ok && r.reason === "rejected" && r.code === "REAUTH_REQUIRED";

export function ReauthProvider({ user, children }: { user: Profile; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const waiter = useRef<((confirmed: boolean) => void) | null>(null);

  const ask = useCallback((): Promise<boolean> => {
    setOpen(true);
    return new Promise((resolve) => {
      waiter.current = resolve;
    });
  }, []);

  const finish = (confirmed: boolean) => {
    setOpen(false);
    waiter.current?.(confirmed);
    waiter.current = null;
  };

  const guard = useMemo<Guard>(
    () => async (action) => {
      const first = await action();
      if (!needsConfirm(first)) return first;
      if (!(await ask())) return first;
      return action();
    },
    [ask],
  );

  return (
    <GuardContext.Provider value={guard}>
      {children}
      {open && <ReauthDialog user={user} onDone={finish} />}
    </GuardContext.Provider>
  );
}

function ReauthDialog({ user, onDone }: { user: Profile; onDone: (confirmed: boolean) => void }) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Three kinds of account: with a password, with only an authenticator, or only a connected-account sign-in.
  const mode = user.hasPassword ? "password" : user.mfaEnabled ? "code" : "provider";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await api.users.reauth(
      mode === "password" ? { password: secret } : { code: secret.replace(/\s/g, "") },
    );
    setBusy(false);
    if (r.ok) return onDone(true);
    setError(
      r.reason === "invalid_credentials" || r.reason === "rejected"
        ? mode === "password"
          ? "That password is not correct."
          : "That code is not right."
        : failureText(r.reason),
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onDone(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm it&apos;s you</DialogTitle>
          <DialogDescription>
            For your security, we check again before changing how your account is protected.
          </DialogDescription>
        </DialogHeader>
        {mode === "provider" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Your account signs in with a connected account such as Google or GitHub. Sign in again
              with it to continue, and you will come straight back here.
            </p>
            <SocialButtons mode="signin" next="/account" />
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            {mode === "password" ? (
              <PasswordField
                label="Password"
                autoComplete="current-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            ) : (
              <label className="block text-sm font-semibold">
                Authenticator or recovery code
                <input
                  autoComplete="one-time-code"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </label>
            )}
            {error && <Notice kind="error">{error}</Notice>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onDone(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="gold" disabled={busy || secret.length === 0}>
                {busy ? "Checking…" : "Continue"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
