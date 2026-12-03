import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

const all = {
  R2_ENDPOINT: "https://account.r2.cloudflarestorage.com",
  R2_BUCKET: "mdl-media",
  R2_ACCESS_KEY_ID: "access-key-id",
  R2_SECRET_ACCESS_KEY: "secret-access-key",
};

describe("media storage settings", () => {
  it("accepts all four or none", () => {
    expect(loadEnv({}).R2_BUCKET).toBeUndefined();
    expect(loadEnv(all).R2_BUCKET).toBe("mdl-media");
  });

  it("refuses a partial set without printing any value", () => {
    const partial = { ...all, R2_SECRET_ACCESS_KEY: undefined };
    expect(() => loadEnv(partial)).toThrow(/R2_SECRET_ACCESS_KEY/);
    expect(() => loadEnv(partial)).not.toThrow(/access-key-id/);
  });

  it("refuses an endpoint with a path", () => {
    expect(() => loadEnv({ ...all, R2_ENDPOINT: `${all.R2_ENDPOINT}/mdl-media` })).toThrow(
      /R2_ENDPOINT/,
    );
  });
});
