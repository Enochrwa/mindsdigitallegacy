/**
 * Second step of replacing TOTP_ENCRYPTION_KEY (docs/17-operations.md). Set TOTP_ENCRYPTION_KEY to the new
 * key and TOTP_ENCRYPTION_KEY_PREVIOUS to the old one, deploy, then run `npm run keys:rotate`.
 */
/* eslint-disable no-console */
import { ConfigError, loadEnv } from "../config/env.js";
import { closeDb, connectDb } from "../db/connect.js";
import { resealTotpSecrets } from "../modules/admin/rotateKeys.js";
import { createSecretBox } from "../modules/admin/totp.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const { MONGODB_URI, TOTP_ENCRYPTION_KEY, TOTP_ENCRYPTION_KEY_PREVIOUS } = env;
  if (!MONGODB_URI || !TOTP_ENCRYPTION_KEY || !TOTP_ENCRYPTION_KEY_PREVIOUS) {
    throw new ConfigError([
      "MONGODB_URI, TOTP_ENCRYPTION_KEY and TOTP_ENCRYPTION_KEY_PREVIOUS are required",
    ]);
  }
  await connectDb(MONGODB_URI);
  try {
    const result = await resealTotpSecrets(
      createSecretBox(TOTP_ENCRYPTION_KEY, TOTP_ENCRYPTION_KEY_PREVIOUS),
    );
    console.log(JSON.stringify(result));
    if (result.failed > 0) process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "rotation failed");
  process.exitCode = 1;
});
