/** Plain, accessible transactional emails. Every interpolated value is HTML-escaped. */
export interface Mail {
  subject: string;
  text: string;
  html: string;
}

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function layout(
  heading: string,
  intro: string,
  link: string | undefined,
  outro: string,
): Mail["html"] {
  const button =
    link === undefined
      ? ""
      : `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background:#0b2a4a;color:#ffffff;text-decoration:none;border-radius:6px">Continue</a></p><p>If the button does not work, copy this address into your browser:<br>${escapeHtml(link)}</p>`;
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#1a1a1a"><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(intro)}</p>${button}<p>${escapeHtml(outro)}</p><p>Minds Digital Legacy, Kigali, Rwanda</p></body></html>`;
}

function build(subject: string, intro: string, link: string | undefined, outro: string): Mail {
  return {
    subject,
    text: [intro, link, outro, "Minds Digital Legacy, Kigali, Rwanda"]
      .filter((s) => s !== undefined)
      .join("\n\n"),
    html: layout(subject, intro, link, outro),
  };
}

const INTERNSHIP_COPY: Record<string, { subject: string; body: string }> = {
  received: {
    subject: "We received your internship application",
    body: "Thank you for applying. Our team will review your application. Receiving this email does not guarantee a place: we can only accept interns when we have a suitable project and a supervisor.",
  },
  shortlisted: {
    subject: "Your internship application was shortlisted",
    body: "Good news: your application has moved to the next stage. Sign in to see the status.",
  },
  interview: {
    subject: "Interview for your internship application",
    body: "We would like to talk to you. Sign in to see the status of your application; we will contact you about the time.",
  },
  offered: {
    subject: "You have an internship offer",
    body: "We would like to offer you a place. Sign in to read the intern agreement and accept or decline. The offer is not confirmed until you accept it and your placement is set up.",
  },
  rejected: {
    subject: "An update on your internship application",
    body: "Thank you for your interest. We are not able to offer you a place at this time. Sign in to see any message from our team. You are welcome to apply again when new internships open.",
  },
  placed: {
    subject: "Your internship placement is confirmed",
    body: "Your placement is confirmed and a supervisor has been assigned. Sign in to see the dates and your supervisor.",
  },
};

const SECURITY_COPY: Record<string, { subject: string; body: string }> = {
  password_changed: {
    subject: "Your password was changed",
    body: "The password for your MDL account was changed, and you were signed out of your other devices.",
  },
  password_reset: {
    subject: "Your password was reset",
    body: "The password for your MDL account was reset using an emailed link, and all devices were signed out.",
  },
  password_added: {
    subject: "A password was added to your account",
    body: "A password was added to your MDL account, so you can now also sign in with your email and password.",
  },
  email_change_requested: {
    subject: "Someone asked to change your account email",
    body: "A request was made to change the email address of your MDL account. Nothing changes until the new address is confirmed.",
  },
  email_changed: {
    subject: "Your account email was changed",
    body: "The email address of your MDL account was changed. This address no longer receives messages for the account.",
  },
  mfa_enabled: {
    subject: "Two-step verification was turned on",
    body: "Two-step verification is now on for your MDL account.",
  },
  mfa_disabled: {
    subject: "Two-step verification was turned off",
    body: "Two-step verification was turned off for your MDL account.",
  },
  recovery_codes_renewed: {
    subject: "New recovery codes were created",
    body: "New recovery codes were created for your MDL account. The old codes no longer work.",
  },
  provider_linked: {
    subject: "A sign-in method was connected",
    body: "A sign-in account (such as Google or GitHub) was connected to your MDL account.",
  },
  provider_unlinked: {
    subject: "A sign-in method was disconnected",
    body: "A sign-in account (such as Google or GitHub) was disconnected from your MDL account.",
  },
  signed_out_everywhere: {
    subject: "You were signed out of your devices",
    body: "Your MDL account was signed out of other devices.",
  },
  account_paused: {
    subject: "Your account was deactivated",
    body: "Your MDL account was deactivated and your profile is hidden. Sign in again at any time to switch it back on.",
  },
  account_deleted: {
    subject: "Your account is scheduled for deletion",
    body: "Your MDL account was closed and will be permanently deleted after the grace period.",
  },
};

export const templates = {
  opsAlert: (rule: string, summary: string): Mail =>
    build(
      `MDL alert: ${rule}`,
      summary,
      undefined,
      "Check the audit log in the staff console and the API logs. If you did not expect this, follow the incident runbook.",
    ),

  securityNotice: (name: string, kind: string, detail: string | undefined): Mail => {
    const copy = SECURITY_COPY[kind] ?? SECURITY_COPY["password_changed"];
    return build(
      copy?.subject ?? "Security notice",
      `Hello ${name}. ${copy?.body ?? ""}${detail === undefined ? "" : ` (${detail})`}`,
      undefined,
      "If this was not you, reset your password right away with the 'Forgot password' link on the sign-in page, and contact us.",
    );
  },
  changeEmail: (link: string): Mail =>
    build(
      "Confirm your new email address",
      "Confirm this address to use it for your Minds Digital Legacy account. The link works once and expires in 24 hours.",
      link,
      "If you did not ask for this, ignore this email: nothing will change.",
    ),
  internshipAlert: (name: string, title: string, link: string): Mail =>
    build(
      `New internship: ${title}`,
      `Hello ${name}. A new internship matches your alert: ${title}. Open it to read the details and see whether you can apply.`,
      link,
      "You get this because you turned on internship alerts in My internships. You can turn them off there at any time.",
    ),
  internshipReminder: (
    name: string,
    title: string,
    days: number,
    kind: "saved" | "draft",
    link: string,
  ): Mail =>
    build(
      kind === "draft" ? `Finish your application: ${title}` : `Closing soon: ${title}`,
      `Hello ${name}. ${
        kind === "draft"
          ? "You started an application that is not sent yet."
          : "An internship you saved is about to close."
      } ${title} closes ${days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${String(days)} days`}.`,
      link,
      "We send this once. You can manage saved internships and alerts in My internships.",
    ),
  internshipUpdate: (name: string, title: string, kind: string, link: string): Mail => {
    const copy = INTERNSHIP_COPY[kind] ?? INTERNSHIP_COPY["received"];
    return build(
      copy?.subject ?? "Internship update",
      `Hello ${name}. About: ${title}. ${copy?.body ?? ""}`,
      link,
      "If you did not apply for an internship with us, ignore this email.",
    );
  },
  /** Sprint 9. Fixed text per kind; only the recipient's name and one staff-entered title are interpolated. */
  delivery: (
    name: string,
    kind: "lead_declined" | "satisfaction_request" | "review_due" | "organisation_invite",
    subject: string | undefined,
    link: string | undefined,
  ): Mail => {
    const what = subject ?? "this";
    switch (kind) {
      case "lead_declined":
        return build(
          "About your request to Minds Digital Legacy",
          `Hello ${name}. Thank you for telling us about your project. After looking at it carefully, we do not think we are the right team to do this work well, and we would rather say so than take it on and let you down. We are sorry we cannot help this time, and you are welcome to contact us about something else.`,
          undefined,
          "This is an automatic reply. You do not need to answer it.",
        );
      case "satisfaction_request":
        return build(
          "How did we do?",
          `Hello ${name}. Our work on ${what} has been handed over. Could you tell us how it went? It takes about a minute. The link is for you only and works once.`,
          link,
          "Your answer helps us improve. You can ignore this email if you prefer not to answer.",
        );
      case "review_due":
        return build(
          "A post-delivery review is due",
          `Hello ${name}. The handover of ${what} was some time ago. Please check in with the client and send them the satisfaction request from the project page.`,
          link,
          "This reminder is sent once per project.",
        );
      case "organisation_invite":
        return build(
          `You are invited to train with ${what}`,
          `Hello ${name}. ${what} has asked Minds Digital Legacy to train its team, and you are on the list. Open the link, sign in or create an account with this email address, and choose whether ${what} may see your progress. The link is for you only.`,
          link,
          "If you were not expecting this, ignore this email: nothing happens until you use the link.",
        );
    }
  },
  pilotInvite: (name: string, link: string): Mail =>
    build(
      "You are invited to the Minds Digital Legacy pilot",
      `Hello ${name}. We are opening our free training to a small first group, and you are in it. Use the link below to create your account. The link is for you only and works once.`,
      link,
      "If you were not expecting this, ignore this email: no account is created until you use the link.",
    ),
  verifyEmail: (link: string): Mail =>
    build(
      "Confirm your email address",
      "Welcome to Minds Digital Legacy. Confirm your email address to activate your account. The link works once and expires in 24 hours.",
      link,
      "If you did not create an account, you can ignore this email.",
    ),
  resetPassword: (link: string): Mail =>
    build(
      "Reset your password",
      "We received a request to reset your password. The link works once and expires in one hour.",
      link,
      "If you did not ask for this, ignore this email: your password has not changed.",
    ),
  guardianConsent: (learnerName: string, link: string): Mail =>
    build(
      "Consent needed for a young learner",
      `${learnerName} (under 16) has asked to join Minds Digital Legacy and named you as parent or guardian. Please review and give your consent using the link below. The account stays inactive until you do. The link works once and expires in 7 days.`,
      link,
      "If you do not know this person or do not agree, ignore this email and no account will be activated.",
    ),
  signInCode: (name: string, code: string): Mail =>
    build(
      "Your MDL confirmation code",
      `Hello ${name}. Your confirmation code is ${code}. Enter it on the page where you are finishing your sign-up. It works for 10 minutes.`,
      undefined,
      "If you did not try to sign up with this email address, ignore this message. Nobody can use the code without being on that page.",
    ),
  twoStepCode: (name: string, code: string): Mail =>
    build(
      "Your MDL sign-in code",
      `Hello ${name}. Someone entered your password and asked for a sign-in code by email. Your code is ${code}. Type it on the sign-in page. It works once, for 10 minutes.`,
      undefined,
      "If this was not you, do not share the code. Your password may be known to someone else: reset it as soon as you can.",
    ),
  existingAccount: (): Mail =>
    build(
      "About your registration",
      "Someone tried to register this email address, but an account already exists. If it was you, sign in or use the password reset option.",
      undefined,
      "If it was not you, no action is needed.",
    ),
};
