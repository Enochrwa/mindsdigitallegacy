import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { PilotInviteModel } from "./pilot.model.js";

/**
 * With `sanitizeFilter` on (as in production), a bare `{ $exists: false }` on a date path is cast as a literal date
 * and the query fails. These need no database: casting happens before any round trip, which is why CI's MongoDB
 * run caught what the unit tests could not.
 */
describe("pilot invite filters under sanitizeFilter", () => {
  const trusted = mongoose.trusted;
  const castError = (filter: Record<string, unknown>): string => {
    mongoose.set("sanitizeFilter", true);
    const q = PilotInviteModel.find(filter) as unknown as {
      _castConditions(): void;
      error(): Error | null;
    };
    q._castConditions();
    return String(q.error() ?? "");
  };

  it("fails when $exists is not marked trusted", () => {
    expect(castError({ expiresAt: { $exists: false } })).toMatch(/Cast to date/);
  });

  it("casts when $exists and the date comparison are trusted", () => {
    const now = new Date();
    expect(
      castError({
        $or: [{ expiresAt: trusted({ $exists: false }) }, { expiresAt: trusted({ $gt: now }) }],
      }),
    ).toBe("");
  });
});
