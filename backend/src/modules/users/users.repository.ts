import type { Page, PageRequest } from "../../core/page.js";
import type {
  AvatarMeta,
  ConsentType,
  NewUser,
  NotificationPrefs,
  PrivacySettings,
  Role,
  TotpState,
  User,
} from "./users.types.js";
import type { ProfilePatch } from "./profile.rules.js";

/** A profile change as stored: `null` removes an optional field. */
export type ProfileUpdate = ProfilePatch;

export type UserStatus = "active" | "unverified" | "suspended" | "deleted";

export interface UserListQuery extends PageRequest {
  /** Matches the start of the email or any part of the display name, case-insensitively. */
  q?: string | undefined;
  role?: Role | undefined;
  status?: UserStatus | undefined;
}

/** Persistence port for users. Implemented with MongoDB in production and in memory for HTTP tests. */
export interface UserRepository {
  /**
   * Throws DuplicateEmailError when the (lower-cased) email already exists, including soft-deleted rows, and
   * DuplicateUsernameError when the username is taken.
   */
  create(user: NewUser): Promise<User>;
  findByUsername(username: string): Promise<User | null>;
  /** Throws DuplicateUsernameError when the new username belongs to someone else. */
  updateProfile(id: string, update: ProfileUpdate): Promise<User>;
  setPrivacy(id: string, privacy: PrivacySettings): Promise<void>;
  setNotifications(id: string, prefs: NotificationPrefs): Promise<void>;
  setAvatar(id: string, avatar: AvatarMeta | undefined): Promise<void>;
  /** Pauses (a date) or resumes (undefined) the account. */
  setDeactivated(id: string, at: Date | undefined): Promise<void>;
  /** Stores or clears the email change waiting for confirmation from the new mailbox. */
  setPendingEmail(id: string, pending: User["pendingEmail"]): Promise<void>;
  /**
   * Atomically switches the email to the pending one when the token hash matches and has not expired, marks it
   * verified and clears the request. Null when there is no such request. Throws DuplicateEmailError if the
   * address was taken in the meantime.
   */
  applyPendingEmail(
    tokenHash: string,
    now: Date,
  ): Promise<{ user: User; previousEmail: string } | null>;
  /** Members who chose to be found: not private, discoverable, active. Matches username or display name. */
  searchProfiles(query: string, limit: number): Promise<User[]>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  markEmailVerified(id: string, at: Date): Promise<void>;
  recordGuardianConsent(id: string, at: Date, method: string): Promise<void>;
  setPasswordHash(id: string, passwordHash: string): Promise<void>;
  /** Atomically increments and returns the new count. */
  incrementFailedLogins(id: string): Promise<number>;
  lockUntil(id: string, until: Date): Promise<void>;
  clearLoginState(id: string): Promise<void>;
  setConsent(
    id: string,
    type: ConsentType,
    noticeVersion: string,
    at: Date,
    granted: boolean,
  ): Promise<void>;
  softDelete(id: string, at: Date): Promise<void>;
  /** Staff operations (admin console). */
  list(query: UserListQuery): Promise<Page<User>>;
  setRoles(id: string, roles: Role[]): Promise<void>;
  setSuspended(id: string, at: Date | undefined, reason?: string): Promise<void>;
  setTotp(id: string, totp: TotpState | undefined): Promise<void>;
  /**
   * Records that an authenticator step was used, atomically: true only for the single caller that moved the
   * marker forward, so two requests racing with the same code cannot both succeed (replay protection).
   */
  advanceTotpStep(id: string, step: number): Promise<boolean>;
  /** Removes one recovery code by its hash, atomically: true only for the caller that actually removed it. */
  consumeRecoveryHash(id: string, hash: string): Promise<boolean>;
  countWithRole(role: Role): Promise<number>;
  countAll(): Promise<{ total: number; verified: number; suspended: number }>;
  signupsByDay(since: Date): Promise<{ day: string; count: number }[]>;
}
