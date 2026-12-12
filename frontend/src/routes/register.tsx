import { useLocale } from "@/lib/locale-context";
import { useEffect, useState } from "react";
import { PasswordField } from "@/components/auth/PasswordField";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import "@/lib/zod-csp";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { AuthShell, Field, Notice } from "@/components/auth/AuthShell";
import { SocialButtons } from "@/components/auth/SocialButtons";
import { authHead, failureText, inputClass, problemMap } from "@/components/auth/helpers";
import { HUMAN_CHECK_WAIT, useTurnstile } from "@/components/security/useTurnstile";
import { AboutYouFields } from "@/components/account/AboutYouFields";
import { ACCOUNT_CATEGORIES, PRIVACY_NOTICE_VERSION, api } from "@/lib/api";
import type { RegisterInput } from "@/lib/api";
import { isCountryCode } from "@/lib/countries";
import { usernameProblem } from "@/lib/profile";
import { forgetCode, looksLikeCode, normaliseCode, recalledCode } from "@/lib/referrals";
import { InviteField, PilotWaitlist } from "@/components/auth/InviteField";
import {
  forgetInvite,
  inviteBody,
  usePilotStatus,
  inviteFailureWording,
  inviteFromAddress,
  normaliseInvite,
  recalledInvite,
  rememberInvite,
} from "@/lib/pilot";

export const Route = createFileRoute("/register")({
  head: authHead("Create your account"),
  component: RegisterPage,
});

const schema = z
  .object({
    displayName: z.string().trim().min(2, "Enter your name").max(100),
    email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(128, "Use at most 128 characters"),
    username: z.string().superRefine((v, ctx) => {
      const problem = usernameProblem(v);
      if (problem !== null) ctx.addIssue({ code: "custom", message: problem });
    }),
    country: z.string().refine(isCountryCode, "Choose your country"),
    categories: z.array(z.enum(ACCOUNT_CATEGORIES)).min(1, "Choose at least one"),
    phone: z.string().trim().max(30).optional(),
    organization: z.string().trim().max(100).optional(),
    city: z.string().trim().max(80).optional(),
    ageBracket: z.enum(["16_plus", "under_16"], { message: "Select your age group" }),
    guardianEmail: z.string().trim().toLowerCase().max(254).optional(),
    referralCode: z.string().trim().max(20).optional(),
    consent: z
      .boolean()
      .refine((v) => v, "Please accept the Terms of Service and Privacy Notice to continue"),
  })
  .superRefine((v, ctx) => {
    if (v.ageBracket !== "under_16") return;
    if (
      !z
        .string()
        .email()
        .safeParse(v.guardianEmail ?? "").success
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianEmail"],
        message: "Enter your parent or guardian's email",
      });
    } else if (v.guardianEmail === v.email) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianEmail"],
        message: "This must be a different email from your own",
      });
    }
  });

type Values = z.infer<typeof schema>;

function RegisterPage() {
  const { t } = useLocale();
  const [done, setDone] = useState<{ email: string; needsGuardian: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const human = useTurnstile("register");
  const {
    register,
    handleSubmit,
    watch,
    setError: setFieldError,
    formState: { errors, isSubmitting },
    setValue,
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { consent: false, username: "", country: "", categories: [] },
  });

  // A shared link may have left a code in this browser. Fill it in after mount (not during server render).
  useEffect(() => {
    const remembered = recalledCode();
    if (remembered) setValue("referralCode", remembered);
  }, [setValue]);
  // Pilot: a link from an invitation (`/register?invite=CODE`) fills the code in and keeps it for this tab.
  const pilot = usePilotStatus();
  const inviteOnly = pilot.data?.inviteOnly === true;
  const [invite, setInvite] = useState("");
  useEffect(() => {
    const fromLink = inviteFromAddress(window.location.search);
    if (fromLink) rememberInvite(fromLink);
    setInvite(fromLink || recalledInvite());
  }, []);
  const under16 = watch("ageBracket") === "under_16";
  const password = watch("password");
  const [name, mail, age, consent] = [
    watch("displayName"),
    watch("email"),
    watch("ageBracket"),
    watch("consent"),
  ];
  // Each finished part lights more of the pattern, so the form shows how close it is to done.
  const progress =
    0.08 +
    ((name?.trim().length ?? 0) >= 2 ? 0.17 : 0) +
    (mail?.includes("@") && mail.includes(".") ? 0.17 : 0) +
    ((password?.length ?? 0) >= 10 ? 0.2 : 0) +
    (age ? 0.1 : 0) +
    (usernameProblem(watch("username") ?? "") === null ? 0.07 : 0) +
    (watch("country") ? 0.04 : 0) +
    (consent ? 0.12 : 0);

  const onSubmit = async (values: Values) => {
    setError(null);
    if (inviteOnly && normaliseInvite(invite) === undefined) {
      setError(inviteFailureWording("INVITE_REQUIRED"));
      return;
    }
    if (human.blocked()) {
      setError(HUMAN_CHECK_WAIT);
      return;
    }
    const input: RegisterInput = {
      email: values.email,
      password: values.password,
      displayName: values.displayName,
      username: values.username.trim().toLowerCase(),
      country: values.country,
      categories: values.categories,
      ...(values.phone ? { phone: values.phone } : {}),
      ...(values.organization ? { organization: values.organization } : {}),
      ...(values.city ? { city: values.city } : {}),
      ageBracket: values.ageBracket,
      ...(values.ageBracket === "under_16" && values.guardianEmail
        ? { guardianEmail: values.guardianEmail }
        : {}),
      ...(values.referralCode && looksLikeCode(values.referralCode)
        ? { referralCode: normaliseCode(values.referralCode) }
        : {}),
      ...inviteBody(inviteOnly, invite),
      consent: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    };
    const result = await api.auth.register(input, human.token());
    human.reset();
    if (result.ok) {
      forgetCode();
      forgetInvite();
      setDone({ email: values.email, needsGuardian: values.ageBracket === "under_16" });
      return;
    }
    if (result.reason === "validation") {
      const mapped = problemMap(result.problems);
      for (const [path, message] of Object.entries(mapped)) {
        if (
          path === "password" ||
          path === "email" ||
          path === "displayName" ||
          path === "username" ||
          path === "phone" ||
          path === "guardianEmail"
        ) {
          setFieldError(path, { message });
        }
      }
      if (Object.keys(mapped).length > 0) return;
    }
    if (
      result.reason === "rejected" &&
      (result.code === "INVITE_REQUIRED" || result.code === "COHORT_FULL")
    ) {
      setError(inviteFailureWording(result.code));
      return;
    }
    if (result.reason === "rejected" && result.code === "REGISTRATION_CLOSED") {
      setError("New registrations are paused for now. Please try again later.");
      return;
    }
    setError(failureText(result.reason));
  };

  if (done) {
    return (
      <AuthShell eyebrow="Account" title="Check your email">
        <Notice kind="success">
          If this address can be registered, we have sent a verification link to {done.email}. Open
          it to activate your account.
          {done.needsGuardian &&
            " We also emailed your parent or guardian: your account stays inactive until they confirm."}
        </Notice>
        <p className="mt-4 text-sm text-muted-foreground">
          Nothing arrived after a few minutes? Check your spam folder, then{" "}
          <Link to="/resend-verification" className="font-medium text-primary underline">
            ask for a new link
          </Link>
          .
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Join MDL"
      title={t("register.title")}
      text={t("register.text")}
      progress={progress}
    >
      <SocialButtons mode="signup" />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Field label={t("register.name")} error={errors.displayName?.message}>
          <input autoComplete="name" {...register("displayName")} className={inputClass} />
        </Field>
        <Field label={t("register.email")} error={errors.email?.message}>
          <input type="email" autoComplete="email" {...register("email")} className={inputClass} />
        </Field>
        <PasswordField
          label={t("register.password")}
          autoComplete="new-password"
          meter
          value={password ?? ""}
          personal={[watch("displayName") ?? "", (watch("email") ?? "").split("@")[0] ?? ""]}
          onSuggest={(v) => setValue("password", v, { shouldValidate: true, shouldDirty: true })}
          error={errors.password?.message}
          {...register("password")}
        />
        <AboutYouFields
          value={{
            username: watch("username") ?? "",
            country: watch("country") ?? "",
            categories: watch("categories") ?? [],
          }}
          errors={{
            username: errors.username?.message,
            country: errors.country?.message,
            categories: errors.categories?.message,
          }}
          onChange={(next) => {
            const opts = { shouldValidate: true, shouldDirty: true } as const;
            setValue("username", next.username, opts);
            setValue("country", next.country, opts);
            setValue("categories", next.categories, opts);
          }}
        />
        <Field label={t("register.age")} error={errors.ageBracket?.message}>
          <select defaultValue="" {...register("ageBracket")} className={inputClass}>
            <option value="">Select…</option>
            <option value="16_plus">16 or older</option>
            <option value="under_16">Under 16</option>
          </select>
        </Field>
        {under16 && (
          <Field label={t("register.guardianEmail")} error={errors.guardianEmail?.message}>
            <input type="email" {...register("guardianEmail")} className={inputClass} />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              We email them to confirm. Your account cannot be used until they do.
            </span>
          </Field>
        )}
        <details className="rounded-lg border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">
            More about you (optional)
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Skip these for now. You can add them any time from your account, and we only ask for
            more when a course or programme needs it.
          </p>
          <div className="mt-3 space-y-4">
            <Field label="Phone number" error={errors.phone?.message}>
              <input
                type="tel"
                autoComplete="tel"
                placeholder="+250 788 000 000"
                {...register("phone")}
                className={inputClass}
              />
            </Field>
            <Field label="Organization" error={errors.organization?.message}>
              <input
                autoComplete="organization"
                {...register("organization")}
                className={inputClass}
              />
            </Field>
            <Field label="City" error={errors.city?.message}>
              <input autoComplete="address-level2" {...register("city")} className={inputClass} />
            </Field>
          </div>
        </details>
        {inviteOnly && (
          <InviteField value={invite} onChange={setInvite} full={pilot.data?.full === true} />
        )}
        <Field label={t("register.referral")} error={errors.referralCode?.message}>
          <input
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={20}
            {...register("referralCode")}
            className={`${inputClass} font-mono uppercase`}
          />
        </Field>
        <div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" {...register("consent")} className="mt-1 h-4 w-4" />
            <span>
              I accept the{" "}
              <Link to="/terms" className="font-medium text-primary underline">
                Terms of Service
              </Link>{" "}
              and agree that MDL may store and use my details to run my account, as described in the{" "}
              <Link to="/privacy" className="font-medium text-primary underline">
                Privacy Notice
              </Link>
              .
            </span>
          </label>
          {errors.consent && (
            <span className="mt-1 block text-xs text-destructive">{errors.consent.message}</span>
          )}
        </div>
        {human.widget}
        {error && <Notice kind="error">{error}</Notice>}
        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? t("register.submitting") : t("register.submit")}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-primary underline">
            Sign in
          </Link>
        </p>
      </form>
      {inviteOnly && (
        <div className="mt-6">
          <PilotWaitlist open={pilot.data?.full === true} />
        </div>
      )}
    </AuthShell>
  );
}
