import type { Page, PageRequest } from "../../core/page.js";

/**
 * Pilot cohort (Sprint 7, P2; ADR-0010). During the pilot only people holding an invitation can create an
 * account. An invitation is a single-use code, so the sign-up form cannot be used to find out which email
 * addresses were invited, and a leaked link can admit one person, not a crowd.
 *
 *   active  -> claimed (sign-up in progress) -> used (account created)
 *   active | claimed -> revoked
 *   A claim that never finishes (the sign-up failed half way) goes stale and the code works again.
 */
export const INVITE_STATUSES = ["active", "claimed", "used", "revoked"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export interface PilotInvite {
  id: string;
  /** Public, unguessable, upper-case, no look-alike characters. Same alphabet as referral codes. */
  code: string;
  /** Who it is for, in staff words ("Aline, Kigali Heights school"). Staff only. */
  label: string;
  /** Where the invitation was (or will be) emailed. Staff only. Optional: a link can also be handed over. */
  email?: string | undefined;
  status: InviteStatus;
  createdBy: string;
  createdAt: Date;
  expiresAt?: Date | undefined;
  claimedAt?: Date | undefined;
  /** The account that used it. Cleared when that account is purged; the invitation still counts as used. */
  usedBy?: string | undefined;
  usedAt?: Date | undefined;
  mailedAt?: Date | undefined;
}

export interface InviteCounts {
  active: number;
  claimed: number;
  used: number;
  revoked: number;
  /** Active invitations whose date has passed. Not part of `active`. */
  expired: number;
}

export interface InviteListQuery extends PageRequest {
  status?: InviteStatus | "expired" | undefined;
  q?: string | undefined;
}

export interface PilotInviteRepository {
  /** Throws an Error("CODE_TAKEN") when the code already exists. */
  create(input: {
    code: string;
    label: string;
    email?: string | undefined;
    expiresAt?: Date | undefined;
    createdBy: string;
    now: Date;
  }): Promise<PilotInvite>;
  findByCode(code: string): Promise<PilotInvite | null>;
  findById(id: string): Promise<PilotInvite | null>;
  list(query: InviteListQuery, now: Date): Promise<Page<PilotInvite>>;
  /**
   * Atomically takes an invitation for one sign-up: only an active, unexpired code, or a claim older than
   * `staleBefore`, can be taken. Returns null when nothing could be taken (so two people racing for one code
   * cannot both get it).
   */
  claim(code: string, now: Date, staleBefore: Date): Promise<PilotInvite | null>;
  /** Puts a claimed invitation back (the sign-up did not happen). */
  release(id: string): Promise<void>;
  markUsed(id: string, userId: string, now: Date): Promise<void>;
  /** False when the invitation was already used or does not exist. */
  revoke(id: string): Promise<boolean>;
  markMailed(id: string, now: Date): Promise<void>;
  counts(now: Date): Promise<InviteCounts>;
  /** Places taken in the cohort: used invitations plus fresh claims. */
  admittedCount(staleBefore: Date): Promise<number>;
  /** Account purge: forget who used an invitation. The place stays taken. Returns rows changed. */
  forgetUser(userId: string): Promise<number>;
}
