import { randomInt } from "node:crypto";
import { AppError, notFound } from "../../core/errors.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditAction, AuditLog } from "../audit/audit.js";
import type { RequestContext } from "../auth/auth.service.js";
import type { Mailer } from "../auth/mailer.js";
import type { SettingsRepository } from "../settings/settings.js";
import type { InviteListQuery, PilotInvite, PilotInviteRepository } from "./pilot.types.js";

export interface PilotDeps {
  invites: PilotInviteRepository;
  settings: SettingsRepository;
  audit: AuditLog;
  mailer: Mailer;
  now?: () => Date;
}

// Same alphabet as referral codes: no 0/O/1/I/L look-alikes, easy to read aloud or type from a screenshot.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const INVITE_PATTERN = /^[2-9A-HJKMNP-Z]{8}$/;
/** A sign-up that has not finished after this long gives its place back. */
export const CLAIM_TTL_MS = 15 * 60_000;
const DAY = 24 * 60 * 60_000;

export const makeInviteCode = (): string =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const normalise = (raw: string | undefined): string | undefined => {
  const code = raw?.trim().toUpperCase();
  return code === undefined || code === "" ? undefined : code;
};

/** One answer for a missing, wrong, used, revoked or expired code: nothing to learn by guessing. */
const denied = (): AppError =>
  new AppError(
    403,
    "INVITE_REQUIRED",
    "Sign-up is open to invited learners during our pilot. Use the link in your invitation, or join the waiting list.",
  );
const cohortFull = (): AppError =>
  new AppError(
    403,
    "COHORT_FULL",
    "The pilot group is full for now. Join the waiting list and we will write to you when a place opens.",
  );

/** What a sign-up holds between "the code was taken" and "the account exists". */
export interface Admission {
  /** The account was created: the invitation is now used by it. */
  bind(userId: string): Promise<void>;
  /** The account was not created: give the place back. */
  release(): Promise<void>;
}

export function createPilotService(deps: PilotDeps) {
  const { invites, settings, audit, mailer } = deps;
  const now = deps.now ?? ((): Date => new Date());
  const staleBefore = (): Date => new Date(now().getTime() - CLAIM_TTL_MS);

  const log = (
    action: AuditAction,
    actorId: string | undefined,
    ctx: RequestContext | undefined,
    meta: { targetId?: string; detail?: string },
  ) =>
    audit.append({
      at: now(),
      actorId,
      action,
      requestId: ctx?.requestId ?? "system",
      ipPrefix: ipPrefix(ctx?.ip),
      outcome: "success",
      meta: { targetType: "pilot_invite", ...meta },
    });

  const policy = async () => (await settings.get()).settings.pilot;
  const usable = (i: PilotInvite): boolean =>
    (i.expiresAt === undefined || i.expiresAt > now()) &&
    (i.status === "active" ||
      (i.status === "claimed" && i.claimedAt !== undefined && i.claimedAt < staleBefore()));

  async function placesLeft(capacity: number): Promise<number> {
    return Math.max(0, capacity - (await invites.admittedCount(staleBefore())));
  }

  return {
    /** What the sign-up page may know before anyone signs in. Reveals no counts. */
    async publicStatus() {
      const p = await policy();
      return {
        inviteOnly: p.inviteOnly,
        full: p.inviteOnly && (await placesLeft(p.capacity)) === 0,
      };
    },

    /** Public: does this code look usable? Lets the sign-up page say "invitation accepted" early. */
    async checkCode(raw: string | undefined): Promise<boolean> {
      const code = normalise(raw);
      if (code === undefined || !INVITE_PATTERN.test(code)) return false;
      const invite = await invites.findByCode(code);
      return invite !== null && usable(invite);
    },

    /**
     * Run before any sign-up work. Same answer whoever asks and whatever email they typed: it looks at the
     * code only, so the form cannot be used to find out who was invited.
     */
    async precheck(raw: string | undefined): Promise<void> {
      const p = await policy();
      if (!p.inviteOnly) return;
      const code = normalise(raw);
      if (code === undefined || !INVITE_PATTERN.test(code)) throw denied();
      const invite = await invites.findByCode(code);
      if (invite === null || !usable(invite)) throw denied();
      if ((await placesLeft(p.capacity)) === 0) throw cohortFull();
    },

    /**
     * Takes the invitation for this one sign-up, right before the account is created. Two people racing for
     * one code cannot both get it, and the cohort cap holds even when several sign-ups run at once.
     */
    async admit(raw: string | undefined): Promise<Admission | undefined> {
      const p = await policy();
      if (!p.inviteOnly) return undefined;
      const code = normalise(raw);
      if (code === undefined) throw denied();
      const invite = await invites.claim(code, now(), staleBefore());
      if (invite === null) throw denied();
      if ((await invites.admittedCount(staleBefore())) > p.capacity) {
        await invites.release(invite.id);
        throw cohortFull();
      }
      return {
        bind: async (userId) => {
          await invites.markUsed(invite.id, userId, now());
          await log("pilot.admitted", userId, undefined, { targetId: invite.id });
        },
        release: () => invites.release(invite.id),
      };
    },

    // ---------------------------------------------------------------- staff

    async summary() {
      const p = await policy();
      const counts = await invites.counts(now());
      return {
        inviteOnly: p.inviteOnly,
        capacity: p.capacity,
        admitted: await invites.admittedCount(staleBefore()),
        placesLeft: await placesLeft(p.capacity),
        counts,
      };
    },

    list: (query: InviteListQuery) => invites.list(query, now()),

    async create(
      entries: { label: string; email?: string | undefined; expiresInDays?: number | undefined }[],
      staffId: string,
      ctx: RequestContext,
    ): Promise<PilotInvite[]> {
      const made: PilotInvite[] = [];
      for (const entry of entries) {
        let created: PilotInvite | undefined;
        for (let attempt = 0; attempt < 5 && created === undefined; attempt += 1) {
          try {
            created = await invites.create({
              code: makeInviteCode(),
              label: entry.label,
              email: entry.email,
              expiresAt:
                entry.expiresInDays === undefined
                  ? undefined
                  : new Date(now().getTime() + entry.expiresInDays * DAY),
              createdBy: staffId,
              now: now(),
            });
          } catch (err) {
            if (!(err instanceof Error) || err.message !== "CODE_TAKEN") throw err;
          }
        }
        if (created === undefined)
          throw new AppError(500, "INTERNAL", "Something went wrong on our side.");
        made.push(created);
        await log("pilot.invite.create", staffId, ctx, { targetId: created.id });
      }
      return made;
    },

    async revoke(id: string, staffId: string, ctx: RequestContext): Promise<void> {
      const invite = await invites.findById(id);
      if (invite === null) throw notFound();
      if (invite.status === "used")
        throw new AppError(
          409,
          "CONFLICT",
          "This invitation was already used and cannot be revoked.",
        );
      if (invite.status === "revoked") return;
      if (!(await invites.revoke(id)))
        throw new AppError(
          409,
          "CONFLICT",
          "This invitation was already used and cannot be revoked.",
        );
      await log("pilot.invite.revoke", staffId, ctx, { targetId: id });
    },

    /** Emails the invitation to the address staff stored with it. Fixed text; the code is the only variable. */
    async send(id: string, staffId: string, ctx: RequestContext): Promise<void> {
      const invite = await invites.findById(id);
      if (invite === null) throw notFound();
      if (invite.email === undefined)
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "This invitation has no email address to send to.",
        );
      if (!usable(invite) || invite.status !== "active")
        throw new AppError(409, "CONFLICT", "Only an active invitation can be sent.");
      await mailer.sendPilotInvite(invite.email, invite.label, invite.code);
      await invites.markMailed(id, now());
      await log("pilot.invite.send", staffId, ctx, { targetId: id });
    },
  };
}
export type PilotService = ReturnType<typeof createPilotService>;
