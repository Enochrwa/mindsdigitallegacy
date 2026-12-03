/**
 * Profile photos. Only PNG, JPEG and WebP up to 256 KB are accepted, and the file's own first bytes must match
 * the type it claims (a renamed script or SVG is refused). Photos are stored apart from the profile and served
 * only through the profile's visibility rules, with `nosniff`, so a browser never treats one as anything but an
 * image. Virus scanning is not available in this deployment; the size, signature and serving rules are the
 * controls (see docs/13-accounts-and-security.md).
 */
export const AVATAR_MAX_BYTES = 256 * 1024;
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AvatarType = (typeof AVATAR_TYPES)[number];

export interface StoredAvatar {
  contentType: AvatarType;
  data: Buffer;
  updatedAt: Date;
}

export interface AvatarRepository {
  put(userId: string, avatar: StoredAvatar): Promise<void>;
  get(userId: string): Promise<StoredAvatar | null>;
  remove(userId: string): Promise<void>;
}

/** The type the bytes really are, or null. Does not trust the Content-Type header. */
export function sniffImage(input: Buffer): AvatarType | null {
  // Only real bytes are inspected: anything else (a string or array that slipped through a loosely typed
  // request body) is refused, and the copy below means later checks never touch the caller's object.
  if (!Buffer.isBuffer(input)) return null;
  const data = Buffer.from(input);
  if (
    data.length >= 8 &&
    data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("latin1") === "RIFF" &&
    data.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}
