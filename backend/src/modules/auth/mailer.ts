import type { Logger } from "../../core/logger.js";

/**
 * Email port. No provider is chosen yet (Sprint 1 founder decision, see sprint plan), so the only
 * implementation logs. In development the link is logged so flows can be tried locally. In
 * production nothing containing a token is ever logged: the process warns that no provider is set.
 */
export interface Mailer {
  sendVerification(to: string, token: string): Promise<void>;
  sendPasswordReset(to: string, token: string): Promise<void>;
  sendGuardianConsent(guardianEmail: string, learnerName: string, token: string): Promise<void>;
  /** Sent instead of a verification mail when someone registers an address that already has an account. */
  sendExistingAccountNotice(to: string): Promise<void>;
  /** One-time code that proves the person controls the mailbox, for sign-in providers that do not vouch for it. */
  sendSignInCode(to: string, name: string, code: string): Promise<void>;
  /** One-time code for the second step of a sign-in, for people who cannot use their authenticator app. */
  sendTwoStepCode(to: string, name: string, code: string): Promise<void>;
  /** Link sent to the NEW address when someone asks to change their email. */
  sendEmailChangeVerification(to: string, token: string): Promise<void>;
  /**
   * Fixed-text alert about a change to the account's security (password, email, second factor, sign-in
   * methods, sessions). Carries no token or link that grants access: it tells the owner what happened and to
   * use "forgot password" if it was not them. `detail` is only ever a masked address.
   */
  sendSecurityNotice(
    to: string,
    name: string,
    kind: SecurityNotice,
    detail?: string,
  ): Promise<void>;
  /** Pilot invitation (Sprint 7). Fixed text; the link carries the single-use code. */
  sendPilotInvite(to: string, name: string, code: string): Promise<void>;
  /** To the founders: a rule name and a count (modules/ops/alerts.ts), never personal data. */
  sendOpsAlert(to: string, rule: string, summary: string): Promise<void>;
  /** Fixed-text status mail about an internship application. Links to the signed-in page, never carries details. */
  /** A new internship matches the person's alert. Links to the public page. */
  sendInternshipAlert(to: string, name: string, postingTitle: string, slug: string): Promise<void>;
  /** A saved or half-finished application is about to close. */
  sendInternshipReminder(
    to: string,
    name: string,
    postingTitle: string,
    slug: string,
    daysLeft: number,
    kind: "saved" | "draft",
  ): Promise<void>;
  sendInternshipUpdate(
    to: string,
    name: string,
    postingTitle: string,
    kind: InternshipMail,
  ): Promise<void>;
  /**
   * Fixed-text mail for client delivery and organisation training (Sprint 9). `subject` is the one staff-entered
   * name the text mentions (a project title or an organisation name); `path` is a site path such as
   * `/review/<token>`, added to the web address. Carries no other personal data.
   */
  sendDelivery(
    to: string,
    name: string,
    kind: DeliveryMail,
    opts?: { subject?: string; path?: string },
  ): Promise<void>;
}

export type DeliveryMail =
  | "lead_declined"
  | "satisfaction_request"
  | "review_due"
  | "organisation_invite";

export type SecurityNotice =
  | "password_changed"
  | "password_reset"
  | "password_added"
  | "email_change_requested"
  | "email_changed"
  | "mfa_enabled"
  | "mfa_disabled"
  | "recovery_codes_renewed"
  | "provider_linked"
  | "provider_unlinked"
  | "signed_out_everywhere"
  | "account_paused"
  | "account_deleted";

/** Programme updates an applicant receives. The text is fixed, so nothing a reviewer types is ever emailed. */
export type InternshipMail =
  "received" | "shortlisted" | "interview" | "offered" | "rejected" | "placed";

export function createLogMailer(logger: Logger, webBaseUrl: string, production: boolean): Mailer {
  const emit = (kind: string, path?: string, devOnlyCode?: string): Promise<void> => {
    if (production) {
      logger.warn({ kind }, "email not sent: no email provider configured");
    } else {
      logger.info(
        { kind, link: path === undefined ? undefined : `${webBaseUrl}${path}`, code: devOnlyCode },
        "dev email",
      );
    }
    return Promise.resolve();
  };
  return {
    sendVerification: (_to, token) => emit("verify_email", `/verify-email?token=${token}`),
    sendPasswordReset: (_to, token) => emit("reset_password", `/reset-password?token=${token}`),
    sendGuardianConsent: (_to, _name, token) =>
      emit("guardian_consent", `/guardian-consent?token=${token}`),
    sendExistingAccountNotice: () => emit("existing_account"),
    sendOpsAlert: (_to, rule) => emit(`ops_alert_${rule}`),
    sendPilotInvite: (_to, _name, code) => emit("pilot_invite", `/register?invite=${code}`),
    sendEmailChangeVerification: (_to, token) =>
      emit("change_email", `/confirm-email-change?token=${token}`),
    sendSecurityNotice: (_to, _name, kind) => emit(`security_${kind}`),
    // Printed in development only, like the verification links, so the code step can be tried locally.
    sendSignInCode: (_to, _name, code) => emit("signin_code", undefined, code),
    sendTwoStepCode: (_to, _name, code) => emit("twostep_code", undefined, code),
    sendInternshipAlert: (_to, _name, _title, slug) =>
      emit("internship_alert", `/internships/${slug}`),
    sendInternshipReminder: (_to, _name, _title, slug, _days, kind) =>
      emit(`internship_reminder_${kind}`, `/internships/${slug}`),
    sendInternshipUpdate: (_to, _name, _title, kind) =>
      emit(`internship_${kind}`, "/account/internships"),
    sendDelivery: (_to, _name, kind, opts) => emit(`delivery_${kind}`, opts?.path),
  };
}
