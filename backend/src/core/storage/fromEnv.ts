import type { Env } from "../../config/env.js";
import { createR2Store } from "./objectStore.js";
import type { ObjectStore } from "./objectStore.js";

/** The R2 store when all four R2 settings are present (env.ts rejects a partial set), otherwise none. */
export function objectStoreFrom(env: Env): ObjectStore | undefined {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
  if (
    R2_ENDPOINT === undefined ||
    R2_BUCKET === undefined ||
    R2_ACCESS_KEY_ID === undefined ||
    R2_SECRET_ACCESS_KEY === undefined
  ) {
    return undefined;
  }
  return createR2Store({
    endpoint: R2_ENDPOINT,
    bucket: R2_BUCKET,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  });
}
