/**
 * Error objects from libraries can carry personal data: a MongoDB duplicate-key error holds the email
 * address it collided on. Only the parts needed to find a bug are logged, with addresses and long
 * secrets masked.
 */
const EMAIL = /[^\s"'<>(){}[\],:;]+@[^\s"'<>(){}[\],:;]+\.[a-z]{2,}/gi;
/** Long unbroken runs of token-like characters. Our ids are 24 characters and stay readable. */
const SECRET = /\b[A-Za-z0-9_-]{32,}\b/g;
const CREDENTIALS_IN_URL = /(\/\/)[^/\s:@]+:[^/\s@]+@/g;

export function scrub(text: string): string {
  return text
    .replace(CREDENTIALS_IN_URL, "$1[credentials]@")
    .replace(EMAIL, "[email]")
    .replace(SECRET, "[secret]");
}

export function safeError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { message: scrub(String(err)).slice(0, 500) };
  const code = (err as { code?: unknown }).code;
  return {
    type: err.name,
    message: scrub(err.message).slice(0, 500),
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    // Stack frames only: the first lines repeat the message.
    stack: err.stack
      ?.split("\n")
      .filter((line) => /^\s+at /.test(line))
      .slice(0, 20)
      .join("\n"),
  };
}
