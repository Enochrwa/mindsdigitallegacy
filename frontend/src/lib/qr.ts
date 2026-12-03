import qrcode from "qrcode-generator";

/** Quiet zone, in modules. The QR standard asks for 4; scanners struggle with less. */
export const QR_QUIET_ZONE = 4;

/**
 * Builds a QR code entirely in the browser. The text (for two-step verification it holds the secret key) is
 * never sent to another site or service: do not replace this with an online "QR code API".
 * Error correction M (about 15%) is the usual choice for on-screen codes; the version is picked automatically.
 */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => qr.isDark(row, col)),
  );
}

/** One SVG path for all dark modules (merged per row) in a viewBox that already includes the quiet zone. */
export function qrSvgPath(matrix: boolean[][]): { d: string; size: number } {
  const size = matrix.length + QR_QUIET_ZONE * 2;
  let d = "";
  matrix.forEach((cells, row) => {
    let col = 0;
    while (col < cells.length) {
      if (cells[col] !== true) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < cells.length && cells[col] === true) col += 1;
      d += `M${String(start + QR_QUIET_ZONE)} ${String(row + QR_QUIET_ZONE)}h${String(col - start)}v1h-${String(col - start)}z`;
    }
  });
  return { d, size };
}

/** "ABCD EFGH …": a setup key is easier to read and type in groups of four than as 32 characters in a row. */
export const groupKey = (secret: string): string => secret.replace(/(.{4})/g, "$1 ").trim();
