import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { PasswordField } from "@/components/auth/PasswordField";
import "@/lib/zod-csp";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { AuthShell, Field, Notice } from "@/components/auth/AuthShell";
import { SocialButtons } from "@/components/auth/SocialButtons";
import { authHead, failureText, inputClass } from "@/components/auth/helpers";
import { api } from "@/lib/api";
import { PROVIDER_LABEL, failureWording, isProviderId, safeNext } from "@/lib/oauth";
import type { ProviderId } from "@/lib/oauth";
import { useRefreshSession } from "@/lib/session";

/** All optional, so every existing link to /login keeps working without them. */
interface LoginSearch {
  error?: string;
  provider?: ProviderId;
  next?: string;
}

export const Route = createFileRoute("/login")({
  head: authHead("Sign in"),
  // Fixed, validated values only: `error` is a short code the API sent after a provider trip.
  validateSearch: (s: Record<string, unknown>): LoginSearch => {
    const error = s["error"];
    const next = typeof s["next"] === "string" ? safeNext(s["next"]) : undefined;
    return {
      ...(typeof error === "string" && /^[a-z_]{1,30}$/.test(error) ? { error } : {}),
      ...(isProviderId(s["provider"]) ? { provider: s["provider"] } : {}),
      ...(next === undefined ? {} : { next }),
    };
  },
  component: LoginPage,
});

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});
type Values = z.infer<typeof schema>;

function LoginPage() {
  const search = Route.useSearch();
  const providerProblem = failureWording(search.error);
  const navigate = useNavigate();
  const refresh = useRefreshSession();
  const [error, setError] = useState<{ text: string; inactive: boolean } | null>(null);
  // Set when the password was right but the account also needs an authenticator (or recovery) code.
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  // Where to go once signed in: the page the person was heading to (already checked to be on this site).
  const goAfterSignIn = async () => {
    await refresh();
    if (search.next === undefined) await navigate({ to: "/account" });
    else await navigate({ href: search.next });
  };

  // A connected-account sign-in (Google, GitHub…) for someone with two-step verification comes back here with a
  // one-time token in the URL fragment. Read it, remove it from the address bar at once, and ask for the code.
  useEffect(() => {
    const found = /^#mfa=([A-Za-z0-9_-]{20,128})$/.exec(window.location.hash);
    if (found?.[1] === undefined) return;
    setMfaToken(found[1]);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }, []);

  const [typedEmail, typedPassword] = [watch("email"), watch("password")];
  const progress =
    0.1 + (typedEmail?.includes("@") ? 0.35 : 0) + ((typedPassword?.length ?? 0) >= 10 ? 0.45 : 0);

  const onSubmit = async (values: Values) => {
    setError(null);
    const result = await api.auth.login(values.email, values.password);
    if (result.ok) {
      if (result.data.status === "mfa_required") {
        setMfaToken(result.data.mfaToken);
        return;
      }
      await goAfterSignIn();
      return;
    }
    if (result.reason === "invalid_credentials") {
      setError({ text: "Email or password is incorrect.", inactive: false });
    } else if (result.reason === "account_not_active") {
      setError({
        text: "Your account is not active yet. Open the verification link we emailed you. If you are under 16, your parent or guardian must also confirm.",
        inactive: true,
      });
    } else {
      setError({ text: failureText(result.reason), inactive: false });
    }
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaToken === null) return;
    setError(null);
    setMfaBusy(true);
    // "123 456" is fine: authenticator apps show codes with a space, and the API ignores it too.
    const result = await api.auth.loginMfa(mfaToken, mfaCode.replace(/\s/g, ""));
    setMfaBusy(false);
    if (result.ok) {
      setMfaCode("");
      await goAfterSignIn();
      return;
    }
    if (result.reason === "rejected" && result.code === "INVALID_TOKEN") {
      // The five minutes ran out: start again from the password.
      setMfaToken(null);
      setMfaCode("");
      setError({ text: "That took too long. Please sign in again.", inactive: false });
      return;
    }
    setError({
      text:
        result.reason === "rate_limited"
          ? "Too many wrong codes. Wait about 15 minutes, then try again."
          : result.reason === "rejected" || result.reason === "validation"
            ? "That code is not right. Use the newest code from your app (check that your phone's clock is set automatically), or one of your recovery codes."
            : failureText(result.reason),
      inactive: false,
    });
  };

  if (mfaToken !== null) {
    return (
      <AuthShell
        eyebrow="Two-step verification"
        title="Enter your code"
        text="Open your authenticator app and enter the 6-digit code, or use a recovery code."
        progress={0.8}
      >
        <form onSubmit={(e) => void submitCode(e)} noValidate className="space-y-4">
          <Field label="Code">
            <input
              autoFocus
              inputMode="text"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              value={mfaCode}
              maxLength={24}
              onChange={(e) => setMfaCode(e.target.value)}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Lost your phone? Type one of your 10-character recovery codes instead. Each works once.
          </p>
          {error && <Notice kind="error">{error.text}</Notice>}
          <Button
            type="submit"
            variant="gold"
            size="lg"
            className="w-full"
            disabled={mfaBusy || mfaCode.replace(/\s/g, "").length < 6}
          >
            {mfaBusy ? "Checking…" : "Verify and sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <button
              type="button"
              className="font-medium text-primary underline"
              onClick={() => {
                setMfaToken(null);
                setMfaCode("");
                setError(null);
              }}
            >
              Back to sign in
            </button>
          </p>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in"
      text="Pick up your courses where you left off."
      progress={progress}
    >
      {providerProblem !== null && (
        <div className="mb-4">
          <Notice kind="error">
            {providerProblem}
            {search.provider ? ` (${PROVIDER_LABEL[search.provider]})` : ""}
          </Notice>
        </div>
      )}
      <SocialButtons mode="signin" next={search.next} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Field label="Email" error={errors.email?.message}>
          <input type="email" autoComplete="email" {...register("email")} className={inputClass} />
        </Field>
        <PasswordField
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        {error && (
          <Notice kind="error">
            {error.text}{" "}
            {error.inactive && (
              <Link to="/resend-verification" className="font-medium underline">
                Send a new verification link
              </Link>
            )}
          </Notice>
        )}
        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          <Link to="/forgot-password" className="font-medium text-primary underline">
            Forgot your password?
          </Link>
          {" · "}
          <Link to="/register" className="font-medium text-primary underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
