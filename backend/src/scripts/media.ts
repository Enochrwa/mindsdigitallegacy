/**
 * Media storage tools. Needs the R2_* settings (and MONGODB_URI for `migrate`).
 *
 *   npm run media:check              # write, read and delete a small test object: proves the keys work
 *   npm run media:migrate -- --dry   # how many photos are still in the database
 *   npm run media:migrate            # move them to the bucket (safe to run again)
 */
import { randomUUID } from "node:crypto";
import { ConfigError, loadEnv } from "../config/env.js";
import { objectStoreFrom } from "../core/storage/fromEnv.js";
import { closeDb, connectDb } from "../db/connect.js";
import { migrateAvatars } from "../modules/users/avatar.mongo.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const store = objectStoreFrom(env);
  if (store === undefined) throw new ConfigError(["R2_* settings are required"]);

  if (process.argv[2] === "check") {
    const key = `health/${randomUUID()}.txt`;
    const body = Buffer.from("mdl storage check");
    await store.put(key, body, "text/plain");
    try {
      const back = await store.get(key);
      if (back === null || !back.equals(body)) throw new Error("read back different bytes");
    } finally {
      await store.delete(key);
    }
    process.stdout.write(`OK: wrote, read and deleted a test object in ${env.R2_BUCKET ?? ""}.\n`);
    return;
  }

  if (process.argv[2] === "migrate") {
    if (env.MONGODB_URI === undefined) throw new ConfigError(["MONGODB_URI is required"]);
    await connectDb(env.MONGODB_URI);
    try {
      const result = await migrateAvatars(store, { dryRun: process.argv.includes("--dry") });
      process.stdout.write(`${JSON.stringify(result)}\n`);
    } finally {
      await closeDb();
    }
    return;
  }

  throw new Error("use: media check | media migrate [--dry]");
}

main().catch((err: unknown) => {
  const cause = err instanceof Error && err.cause instanceof Error ? ` (${err.cause.message})` : "";
  process.stderr.write(`${err instanceof Error ? err.message : "failed"}${cause}\n`);
  process.exit(1);
});
