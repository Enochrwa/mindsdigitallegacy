import { Writable } from "node:stream";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { loggerOptions } from "./logger.js";
import { safeError, scrub } from "./logSafety.js";

describe("log safety", () => {
  it("masks addresses, tokens and credentials but keeps ids", () => {
    const text = scrub(
      "dup key { email: 'a.b+c@example.co.rw' } at mongodb+srv://user:pw@host id 65f0c0ffee0ddba11c0ffee1 token " +
        "a".repeat(43),
    );
    expect(text).not.toMatch(/example\.co\.rw|user:pw|aaaa/);
    expect(text).toContain("65f0c0ffee0ddba11c0ffee1");
  });

  it("keeps only safe parts of an error, also through the logger", () => {
    const err = Object.assign(new Error("E11000 dup key someone@example.rw"), {
      code: 11000,
      keyValue: { email: "someone@example.rw" },
    });
    expect(safeError(err)).toMatchObject({ code: 11000, type: "Error" });
    let out = "";
    const sink = new Writable({
      write(chunk: Buffer, _enc, done) {
        out += chunk.toString();
        done();
      },
    });
    pino(loggerOptions("info"), sink).error({ err }, "unhandled error");
    expect(out).toContain("E11000");
    expect(out).not.toContain("someone@example.rw");
  });
});
