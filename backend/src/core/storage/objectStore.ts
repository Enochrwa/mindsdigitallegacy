import { AwsClient } from "aws4fetch";
import { AppError } from "../errors.js";

/**
 * Private object storage for media, behind a small port. The only adapter today is Cloudflare R2 (its
 * S3-compatible API). The bucket stays private: bytes go in and out through this API, so the same
 * visibility rules apply wherever a file is stored. No public bucket URLs, no links in the browser.
 */
export interface ObjectStore {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** The object's bytes, or null when there is no such object. */
  get(key: string): Promise<Buffer | null>;
  /** Succeeds when the object is already gone, so retries are safe. */
  delete(key: string): Promise<void>;
}

export interface R2Config {
  /** https://<account id>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const TIMEOUT_MS = 10_000;

/** One generic error for callers. The message never carries keys, addresses or provider text. */
const unavailable = (action: string, status: number | string): Error =>
  Object.assign(
    new AppError(503, "STORAGE_UNAVAILABLE", "File storage is unavailable. Please try again."),
    { cause: new Error(`object storage ${action} failed (${String(status)})`) },
  );

export function createR2Store(config: R2Config): ObjectStore {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
    retries: 2,
  });
  const base = `${config.endpoint}/${config.bucket}`;
  const address = (key: string): string =>
    `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

  async function send(action: string, key: string, init: RequestInit): Promise<Response> {
    try {
      return await client.fetch(address(key), {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw unavailable(action, "network");
    }
  }

  return {
    async put(key, body, contentType) {
      const res = await send("put", key, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: new Uint8Array(body),
      });
      if (!res.ok) throw unavailable("put", res.status);
    },
    async get(key) {
      const res = await send("get", key, { method: "GET" });
      if (res.status === 404) return null;
      if (!res.ok) throw unavailable("get", res.status);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const res = await send("delete", key, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw unavailable("delete", res.status);
    },
  };
}
