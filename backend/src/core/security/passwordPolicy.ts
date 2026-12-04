/**
 * Password policy (LLD section 4): length over composition rules, plus a deny-list.
 * The embedded list is deliberately small; checking against breached-password data (k-anonymity
 * range API) is a planned hardening step, not done here.
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const COMMON = new Set(
  [
    "password",
    "password1",
    "password123",
    "1234567890",
    "12345678910",
    "0123456789",
    "qwertyuiop",
    "qwerty12345",
    "iloveyou12",
    "welcome123",
    "admin12345",
    "letmein123",
    "abcdefghij",
    "mindsdigital",
    "mindsdigitallegacy",
    "rwanda12345",
    "kigali12345",
    "changeme123",
    "passw0rd123",
    "1q2w3e4r5t",
  ].map((value) => value.toLowerCase()),
);

/**
 * Words anyone would try first against this site (ASVS 6.1.2). A password made of little else than these,
 * with digits and symbols added, is refused. The list is documented in docs/15-security-review.md.
 */
export const CONTEXT_WORDS = [
  "mindsdigitallegacy",
  "mindsdigital",
  "minds",
  "digital",
  "legacy",
  "academy",
  "internship",
  "intern",
  "student",
  "learner",
  "rwanda",
  "kigali",
  "password",
  "welcome",
  "mdl",
];

function onlyContextWords(lower: string): boolean {
  let rest = lower.replace(/[^a-z]/g, "");
  if (!CONTEXT_WORDS.some((word) => rest.includes(word))) return false;
  for (const word of CONTEXT_WORDS) rest = rest.split(word).join("");
  return rest.length < 4;
}

export interface PasswordContext {
  email: string;
  displayName: string;
}

/** Returns a user-safe reason, or undefined when the password is acceptable. */
export function checkPassword(password: string, context: PasswordContext): string | undefined {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return "This password is too common.";
  if (onlyContextWords(lower)) return "This password is too easy to guess for this site.";
  if (/^(.)\1+$/.test(password)) return "This password is too repetitive.";
  const local = context.email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && lower.includes(local)) return "Do not use your email in your password.";
  const name = context.displayName.toLowerCase().replace(/\s+/g, "");
  if (name.length >= 4 && lower.replace(/\s+/g, "").includes(name)) {
    return "Do not use your name in your password.";
  }
  return undefined;
}
