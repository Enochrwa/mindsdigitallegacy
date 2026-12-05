import type { ObjectStore } from "../core/storage/objectStore.js";

/**
 * An in-memory stand-in for the private bucket. `presign` returns a recognisable fake address, and tests can
 * "upload" by calling `upload(key, ...)`, exactly as the browser would after receiving the address.
 */
export function memoryObjectStore() {
  const objects = new Map<string, { size: number; contentType: string }>();
  const store: ObjectStore & {
    objects: typeof objects;
    upload(key: string, size: number, contentType: string): void;
  } = {
    objects,
    upload: (key, size, contentType) => void objects.set(key, { size, contentType }),
    put: (key, body, contentType) => {
      objects.set(key, { size: body.length, contentType });
      return Promise.resolve();
    },
    get: () => Promise.resolve(null),
    head: (key) => Promise.resolve(objects.get(key) ?? null),
    presign: (method, key, { expiresInSec }) =>
      Promise.resolve(
        `https://bucket.example/${key}?method=${method}&expires=${String(expiresInSec)}`,
      ),
    delete: (key) => {
      objects.delete(key);
      return Promise.resolve();
    },
  };
  return store;
}
