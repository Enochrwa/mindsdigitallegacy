import { describe, expect, it } from "vitest";
import { STATE_COPY, stateFrom } from "./support";

describe("stateFrom", () => {
  it("maps the API's word and a failed request to three honest states", () => {
    const at = "2027-01-12T10:00:00.000Z";
    expect(stateFrom({ ok: true, data: { status: "operational", checkedAt: at } })).toEqual({
      state: "operational",
      checkedAt: at,
    });
    expect(stateFrom({ ok: true, data: { status: "degraded", checkedAt: at } }).state).toBe(
      "degraded",
    );
    // An unknown word is never reported as healthy.
    expect(stateFrom({ ok: true, data: { status: "???", checkedAt: at } }).state).toBe("degraded");
    expect(stateFrom({ ok: false })).toEqual({ state: "unreachable", checkedAt: null });
  });

  it("has wording for every state", () => {
    for (const s of ["operational", "degraded", "unreachable"] as const)
      expect(STATE_COPY[s].title.length).toBeGreaterThan(5);
  });
});
