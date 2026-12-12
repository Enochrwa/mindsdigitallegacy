import { describe, expect, it } from "vitest";
import { formatFigure } from "./impact";

describe("formatFigure", () => {
  it("says no data yet for a missing value, never zero", () => {
    expect(formatFigure({ value: null, unit: "count" })).toBe("No data yet");
    expect(formatFigure({ value: null, unit: "percent" })).toBe("No data yet");
    expect(formatFigure({ value: 0, unit: "count" })).toBe("0");
  });
  it("formats each unit", () => {
    expect(formatFigure({ value: 66.7, unit: "percent" })).toBe("66.7%");
    expect(formatFigure({ value: 3.67, unit: "rating" })).toBe("3.67 / 5");
    expect(formatFigure({ value: 150.5, unit: "hours" })).toBe("150.5 h");
    expect(formatFigure({ value: 2500000, unit: "rwf" })).toBe("2,500,000 RWF");
  });
});
