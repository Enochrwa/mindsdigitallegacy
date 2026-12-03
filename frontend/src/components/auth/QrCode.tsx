import { useMemo } from "react";
import { qrMatrix, qrSvgPath } from "@/lib/qr";

/**
 * A scannable QR code drawn as inline SVG. Always dark on white with a quiet zone, whatever the site theme,
 * because scanners need that contrast. Nothing leaves the browser.
 */
export function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  /** Read out by screen readers in place of the picture. Never put the secret itself here. */
  label: string;
  size?: number;
}) {
  const shape = useMemo(() => {
    try {
      return qrSvgPath(qrMatrix(value));
    } catch {
      return null;
    }
  }, [value]);
  if (shape === null) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid="qr-code"
      width={size}
      height={size}
      viewBox={`0 0 ${String(shape.size)} ${String(shape.size)}`}
      shapeRendering="crispEdges"
      className="rounded-md border border-border"
      style={{ maxWidth: "100%", height: "auto" }}
    >
      <rect width={shape.size} height={shape.size} fill="#ffffff" />
      <path d={shape.d} fill="#000000" />
    </svg>
  );
}
