/**
 * Proves the email settings work by sending one real message. Needs EMAIL_PROVIDER (brevo or resend),
 * EMAIL_API_KEY and EMAIL_FROM.
 *
 *   npm run mail:check -- you@example.com
 */
import { ConfigError, loadEnv } from "../config/env.js";
import { sendCheckMail } from "../modules/auth/mailer.http.js";

const FREE_DOMAINS = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com"];

async function main(): Promise<void> {
  const env = loadEnv();
  const to = process.argv[2];
  if (to === undefined || !to.includes("@"))
    throw new Error("use: mail:check <address to send to>");
  if (env.EMAIL_PROVIDER === "log" || !env.EMAIL_API_KEY || !env.EMAIL_FROM) {
    throw new ConfigError(["set EMAIL_PROVIDER (brevo or resend), EMAIL_API_KEY and EMAIL_FROM"]);
  }
  if (FREE_DOMAINS.includes(env.EMAIL_FROM.split("@")[1]?.toLowerCase() ?? "")) {
    process.stderr.write(
      "Warning: EMAIL_FROM is a free mail address. Providers may replace it and mail often lands in " +
        "spam. Use an address on your own domain with SPF, DKIM and DMARC.\n",
    );
  }
  const result = await sendCheckMail(
    {
      provider: env.EMAIL_PROVIDER,
      apiKey: env.EMAIL_API_KEY,
      fromEmail: env.EMAIL_FROM,
      fromName: env.EMAIL_FROM_NAME,
      replyTo: env.EMAIL_REPLY_TO,
      webBaseUrl: env.WEB_BASE_URL,
    },
    to,
  );
  if (!result.ok) {
    throw new Error(`the provider refused (HTTP ${String(result.status)}): ${result.reply}`);
  }
  process.stdout.write(
    `Accepted by ${env.EMAIL_PROVIDER} (HTTP ${String(result.status)}). Now check the inbox and the spam folder.\n`,
  );
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : "failed"}\n`);
  process.exitCode = 1;
});
