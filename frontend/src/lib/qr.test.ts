import { describe, expect, it } from "vitest";
import { QR_QUIET_ZONE, qrMatrix, qrSvgPath } from "./qr";

const URI =
  "otpauth://totp/MDL:ada%40example.rw?secret=JBSWY3DPEHPK3PXP&issuer=MDL&algorithm=SHA1&digits=6&period=30";

describe("qrMatrix", () => {
  it("makes a square grid whose size fits a QR version (21 + 4 per version)", () => {
    const m = qrMatrix(URI);
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect((m.length - 21) % 4).toBe(0);
    for (const row of m) expect(row).toHaveLength(m.length);
  });

  it("draws the three 7x7 finder squares in the corners (what a scanner locks onto)", () => {
    const m = qrMatrix(URI);
    const n = m.length;
    const ring = (r0: number, c0: number): boolean => {
      for (let r = 0; r < 7; r += 1)
        for (let c = 0; c < 7; c += 1) {
          const edge = r === 0 || r === 6 || c === 0 || c === 6;
          const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          if (m[r0 + r]?.[c0 + c] !== (edge || core)) return false;
        }
      return true;
    };
    expect(ring(0, 0)).toBe(true);
    expect(ring(0, n - 7)).toBe(true);
    expect(ring(n - 7, 0)).toBe(true);
  });

  it("is deterministic and differs for different text", () => {
    expect(qrMatrix(URI)).toEqual(qrMatrix(URI));
    expect(qrMatrix(URI)).not.toEqual(qrMatrix(`${URI}x`));
  });
});

describe("qrSvgPath", () => {
  it("adds the 4-module quiet zone around the grid and only draws dark modules", () => {
    const m = [
      [true, false],
      [false, true],
    ];
    const { d, size } = qrSvgPath(m);
    expect(size).toBe(2 + QR_QUIET_ZONE * 2);
    expect(d).toBe("M4 4h1v1h-1zM5 5h1v1h-1z");
  });

  it("merges neighbouring dark modules in a row into one rectangle", () => {
    expect(qrSvgPath([[true, true, false, true]]).d).toBe("M4 4h2v1h-2zM7 4h1v1h-1z");
  });
});
