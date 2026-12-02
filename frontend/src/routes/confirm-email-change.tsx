import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthShell, Notice } from "@/components/auth/AuthShell";
import { authHead } from "@/components/auth/helpers";
import { api } from "@/lib/api";

export const Route = createFileRoute("/confirm-email-change")({
  head: authHead("Confirm your new email"),
  validateSearch: (s: Record<string, unknown>): { token?: string } => {
    const token = s["token"];
    return typeof token === "string" && /^[A-Za-z0-9_-]{20,128}$/.test(token) ? { token } : {};
  },
  component: ConfirmEmailChange,
});

type State = "working" | "done" | "failed";

/** Opened from the link sent to the NEW address. The link alone proves the mailbox, so no sign-in is needed. */
function ConfirmEmailChange() {
  const { token } = Route.useSearch();
  const [state, setState] = useState<State>(token === undefined ? "failed" : "working");
  // The link works once; React's dev double-run must not spend it twice.
  const sent = useRef(false);

  useEffect(() => {
    if (token === undefined || sent.current) return;
    sent.current = true;
    void api.auth.confirmEmailChange(token).then((r) => setState(r.ok ? "done" : "failed"));
  }, [token]);

  return (
    <AuthShell eyebrow="Account" title="New email address">
      {state === "working" && <p className="text-sm text-muted-foreground">Confirming…</p>}
      {state === "done" && (
        <>
          <Notice kind="success">
            Your email address was changed. Use it the next time you sign in.
          </Notice>
          <p className="mt-4 text-sm">
            <Link to="/login" className="font-medium text-primary underline">
              Go to sign in
            </Link>
          </p>
        </>
      )}
      {state === "failed" && (
        <Notice kind="error">
          This link is invalid or has expired. Start the change again from your account page.
        </Notice>
      )}
    </AuthShell>
  );
}
