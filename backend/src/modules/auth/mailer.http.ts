import type { Logger } from "../../core/logger.js";
import { templates } from "./mailTemplates.js";
import type { Mail } from "./mailTemplates.js";
import type { Mailer } from "./mailer.js";

/**
 * Email through a provider's HTTPS API. Two providers are supported (see docs/06-third-party-providers.md):
 * Brevo (free: 300/day) and Resend. Only the request shape differs, so one small function each.
 *
 * Failures are logged WITHOUT addresses or tokens and never thrown: a provider outage must not turn
 * registration or password reset into an error that reveals whether an address exists.
 * The request shapes follow each provider's documented send endpoint but have not been exercised against
 * the live services from this environment: send a real test mail before launch.
 */
export interface HttpMailerConfig {
  provider: "brevo" | "resend";
  apiKey: string;
  fromEmail: string;
  fromName: string;
  /** Where replies go (EMAIL_REPLY_TO, e.g. support@). The sender is a no-reply address nobody reads. */
  replyTo?: string | undefined;
  webBaseUrl: string;
}

type Send = (to: string, mail: Mail) => Promise<Response>;

function senders(
  config: HttpMailerConfig,
  fetchFn: typeof fetch,
): Record<HttpMailerConfig["provider"], Send> {
  const signal = (): AbortSignal => AbortSignal.timeout(10_000);
  return {
    brevo: (to, mail) =>
      fetchFn("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": config.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: config.fromName, email: config.fromEmail },
          ...(config.replyTo ? { replyTo: { email: config.replyTo } } : {}),
          to: [{ email: to }],
          subject: mail.subject,
          htmlContent: mail.html,
          textContent: mail.text,
        }),
        signal: signal(),
        redirect: "error",
      }),
    resend: (to, mail) =>
      fetchFn("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: `${config.fromName} <${config.fromEmail}>`,
          ...(config.replyTo ? { reply_to: config.replyTo } : {}),
          to: [to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        }),
        signal: signal(),
        redirect: "error",
      }),
  };
}

/**
 * Sends one message and returns what the provider said. For the `mail:check` tool only: normal sending goes
 * through `createHttpMailer`, which never surfaces provider answers to a visitor.
 */
export async function sendCheckMail(
  config: HttpMailerConfig,
  to: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number; reply: string }> {
  const response = await senders(config, fetchFn)[config.provider](to, {
    subject: "MDL email check",
    text: "If you can read this, Minds Digital Legacy can send email.",
    html: "<p>If you can read this, Minds Digital Legacy can send email.</p>",
  });
  // The key must never be echoed back to a terminal or a log.
  const reply = (await response.text()).split(config.apiKey).join("[key]").slice(0, 300);
  return { ok: response.ok, status: response.status, reply };
}

export function createHttpMailer(
  config: HttpMailerConfig,
  logger: Logger,
  fetchFn: typeof fetch = fetch,
): Mailer {
  const send = senders(config, fetchFn)[config.provider];
  const link = (path: string, token: string): string =>
    `${config.webBaseUrl}${path}?token=${encodeURIComponent(token)}`;

  async function deliver(kind: string, to: string, mail: Mail): Promise<void> {
    try {
      const response = await send(to, mail);
      if (!response.ok)
        logger.error(
          { kind, provider: config.provider, status: response.status },
          "email send failed",
        );
    } catch {
      logger.error({ kind, provider: config.provider }, "email send failed: provider unreachable");
    }
  }

  return {
    sendVerification: (to, token) =>
      deliver("verify_email", to, templates.verifyEmail(link("/verify-email", token))),
    sendPasswordReset: (to, token) =>
      deliver("reset_password", to, templates.resetPassword(link("/reset-password", token))),
    sendGuardianConsent: (to, name, token) =>
      deliver(
        "guardian_consent",
        to,
        templates.guardianConsent(name, link("/guardian-consent", token)),
      ),
    sendOpsAlert: (to, rule, summary) =>
      deliver("ops_alert", to, templates.opsAlert(rule, summary)),
    sendExistingAccountNotice: (to) => deliver("existing_account", to, templates.existingAccount()),
    sendEmailChangeVerification: (to, token) =>
      deliver("change_email", to, templates.changeEmail(link("/confirm-email-change", token))),
    sendSecurityNotice: (to, name, kind, detail) =>
      deliver(`security_${kind}`, to, templates.securityNotice(name, kind, detail)),
    sendPilotInvite: (to, name, code) =>
      deliver(
        "pilot_invite",
        to,
        templates.pilotInvite(
          name,
          `${config.webBaseUrl}/register?invite=${encodeURIComponent(code)}`,
        ),
      ),
    sendSignInCode: (to, name, code) =>
      deliver("signin_code", to, templates.signInCode(name, code)),
    sendTwoStepCode: (to, name, code) =>
      deliver("twostep_code", to, templates.twoStepCode(name, code)),
    sendInternshipAlert: (to, name, title, slug) =>
      deliver(
        "internship_alert",
        to,
        templates.internshipAlert(name, title, `${config.webBaseUrl}/internships/${slug}`),
      ),
    sendInternshipReminder: (to, name, title, slug, days, kind) =>
      deliver(
        `internship_reminder_${kind}`,
        to,
        templates.internshipReminder(
          name,
          title,
          days,
          kind,
          `${config.webBaseUrl}/internships/${slug}`,
        ),
      ),
    sendInternshipUpdate: (to, name, title, kind) =>
      deliver(
        `internship_${kind}`,
        to,
        templates.internshipUpdate(name, title, kind, `${config.webBaseUrl}/account/internships`),
      ),
    sendDelivery: (to, name, kind, opts) =>
      deliver(
        `delivery_${kind}`,
        to,
        templates.delivery(
          name,
          kind,
          opts?.subject,
          opts?.path === undefined ? undefined : `${config.webBaseUrl}${opts.path}`,
        ),
      ),
  };
}
