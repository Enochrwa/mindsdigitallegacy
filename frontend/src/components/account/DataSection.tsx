import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/auth/AuthShell";
import { PasswordField } from "@/components/auth/PasswordField";
import { failureText, inputClass } from "@/components/auth/helpers";
import { api } from "@/lib/api";
import type { Profile } from "@/lib/api";
import { useClearSession } from "@/lib/session";
import { useGuard } from "./guard";

type Message = { kind: "error" | "success"; text: string } | null;

export function DataSection({ user }: { user: Profile }) {
  const navigate = useNavigate();
  const clear = useClearSession();
  const guard = useGuard();
  const [message, setMessage] = useState<Message>(null);
  const [confirmingPause, setConfirmingPause] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [proof, setProof] = useState("");
  const [busy, setBusy] = useState(false);

  // What closing an account removes and keeps, so the person knows before they confirm.
  const info = useQuery({
    queryKey: ["deletion-info"],
    enabled: confirmingDelete,
    queryFn: async () => {
      const r = await api.users.deletionInfo();
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });

  const exportData = async () => {
    setMessage(null);
    const result = await api.users.exportData();
    if (!result.ok) return setMessage({ kind: "error", text: failureText(result.reason) });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "mdl-my-data.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const pause = async () => {
    setBusy(true);
    setMessage(null);
    const r = await guard(() => api.users.deactivate());
    setBusy(false);
    if (r.ok) {
      clear();
      await navigate({ to: "/login" });
    } else {
      setMessage({ kind: "error", text: failureText(r.reason) });
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setMessage(null);
    const result = await api.users.deleteAccount(
      user.hasPassword ? { password: proof } : { confirmEmail: proof },
    );
    setBusy(false);
    if (result.ok) {
      clear();
      await navigate({ to: "/" });
    } else if (result.reason === "invalid_credentials") {
      setMessage({
        kind: "error",
        text: user.hasPassword
          ? "That password is not correct."
          : "That is not the email address of this account.",
      });
    } else {
      setMessage({ kind: "error", text: failureText(result.reason) });
    }
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="export-h">
        <h2 id="export-h" className="font-bold text-primary">
          Your data
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Download a copy of the personal data we hold about your account.
        </p>
        <Button variant="outline" className="mt-3" onClick={() => void exportData()}>
          Download my data
        </Button>
      </section>

      <section aria-labelledby="pause-h" className="border-t border-border pt-6">
        <h2 id="pause-h" className="font-bold text-primary">
          Deactivate your account
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A pause, not a goodbye. Your profile is hidden and you are signed out everywhere. Nothing
          is deleted, and signing in again switches your account back on.
        </p>
        {!confirmingPause ? (
          <Button variant="outline" className="mt-3" onClick={() => setConfirmingPause(true)}>
            Deactivate my account
          </Button>
        ) : (
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="destructive" disabled={busy} onClick={() => void pause()}>
              {busy ? "Working…" : "Yes, deactivate"}
            </Button>
            <Button variant="outline" onClick={() => setConfirmingPause(false)}>
              Cancel
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="delete-h" className="border-t border-border pt-6">
        <h2 id="delete-h" className="font-bold text-destructive">
          Delete your account
        </h2>
        {!confirmingDelete ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Closes your account and removes your data after a grace period. Read what that means
              before you confirm.
            </p>
            <Button
              variant="outline"
              className="mt-3 text-destructive"
              onClick={() => setConfirmingDelete(true)}
            >
              Delete my account
            </Button>
          </>
        ) : (
          <div className="mt-3 space-y-4 rounded-md border border-destructive/30 p-4 text-sm">
            {info.data && (
              <>
                <p>
                  Your account is closed now and you are signed out everywhere. After{" "}
                  <strong>{info.data.graceDays} days</strong> your data is permanently removed.
                </p>
                <div>
                  <p className="font-semibold">Removed</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                    {info.data.removed.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold">May be kept</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                    {info.data.kept.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}
            {info.isPending && <p className="text-muted-foreground">Loading the details…</p>}
            <p>
              {user.hasPassword
                ? "Enter your password to confirm."
                : "Type the email address of this account to confirm."}
            </p>
            {user.hasPassword ? (
              <PasswordField
                label="Password"
                autoComplete="current-password"
                value={proof}
                onChange={(e) => setProof(e.target.value)}
              />
            ) : (
              <label className="block text-sm font-semibold">
                Email address
                <input
                  type="email"
                  autoComplete="off"
                  value={proof}
                  onChange={(e) => setProof(e.target.value)}
                  className={inputClass}
                />
              </label>
            )}
            <div className="flex gap-3">
              <Button
                variant="destructive"
                onClick={() => void deleteAccount()}
                disabled={busy || proof.length === 0}
              >
                {busy ? "Deleting…" : "Delete permanently"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setConfirmingDelete(false);
                  setProof("");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      {message && <Notice kind={message.kind}>{message.text}</Notice>}
    </div>
  );
}
