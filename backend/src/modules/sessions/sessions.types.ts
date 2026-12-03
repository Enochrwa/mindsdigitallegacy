export interface Session {
  id: string;
  userId: string;
  tokenHash: string;
  /** All sessions descended from one login share a family; reuse of a rotated id revokes the family. */
  family: string;
  createdAt: Date;
  lastUsedAt: Date;
  /** Idle expiry, pushed forward on use but never beyond absoluteExpiresAt. */
  expiresAt: Date;
  absoluteExpiresAt: Date;
  rotatedAt?: Date | undefined;
  /** Set once the second factor is passed. Admin routes require it; carried across id rotation. */
  mfaVerifiedAt?: Date | undefined;
  /** When the person last proved who they are in this session (sign-in, or the "confirm it's you" step). */
  reauthAt?: Date | undefined;
  /** Short device label such as "Chrome on Windows". Never the raw user agent. */
  userAgentSummary: string;
  ipPrefix: string;
  /** Two-letter country the network is in, when the hosting platform tells us. Approximate and display-only. */
  place?: string | undefined;
}

export type NewSession = Omit<Session, "id" | "rotatedAt">;

export interface SessionRepository {
  create(session: NewSession): Promise<Session>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  markRotated(id: string, at: Date): Promise<void>;
  touch(id: string, lastUsedAt: Date, expiresAt: Date): Promise<void>;
  revokeFamily(family: string): Promise<void>;
  setMfaVerified(family: string, at: Date): Promise<void>;
  setReauth(family: string, at: Date): Promise<void>;
  /** One row per live sign-in (the newest id of each family), most recently used first. */
  listActiveForUser(userId: string, now: Date): Promise<Session[]>;
  /** Revokes every session of a user, optionally keeping one family (used on password reset). */
  revokeAllForUser(userId: string, exceptFamily?: string): Promise<void>;
}
