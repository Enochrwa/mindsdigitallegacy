import { randomUUID } from "node:crypto";
import { paginate } from "../core/page.js";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "../modules/feedback/feedback.types.js";
import type {
  Feedback,
  FeedbackCategory,
  FeedbackRepository,
  FeedbackStatus,
  FeedbackSummary,
} from "../modules/feedback/feedback.types.js";
import type {
  InviteCounts,
  PilotInvite,
  PilotInviteRepository,
} from "../modules/pilot/pilot.types.js";

/** In-memory fake with the same contract as the Mongo invitation repository. */
export function memoryPilotInvites(): PilotInviteRepository & { all: Map<string, PilotInvite> } {
  const all = new Map<string, PilotInvite>();
  const byCode = (code: string): PilotInvite | undefined =>
    [...all.values()].find((i) => i.code === code.trim().toUpperCase());
  const expired = (i: PilotInvite, now: Date): boolean =>
    i.expiresAt !== undefined && i.expiresAt <= now;
  const set = (i: PilotInvite): void => {
    all.set(i.id, i);
  };
  return {
    all,
    create({ code, label, email, expiresAt, createdBy, now }) {
      if (byCode(code) !== undefined) return Promise.reject(new Error("CODE_TAKEN"));
      const invite: PilotInvite = {
        id: randomUUID(),
        code: code.toUpperCase(),
        label,
        email: email?.toLowerCase(),
        status: "active",
        createdBy,
        createdAt: now,
        expiresAt,
      };
      set(invite);
      return Promise.resolve({ ...invite });
    },
    findByCode: (code) => Promise.resolve(byCode(code) ?? null),
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    list({ page, pageSize, status, q }, now) {
      const needle = q?.toLowerCase();
      const rows = [...all.values()]
        .filter((i) => {
          if (status === "expired") return i.status === "active" && expired(i, now);
          if (status === "active") return i.status === "active" && !expired(i, now);
          return status === undefined || i.status === status;
        })
        .filter(
          (i) =>
            needle === undefined ||
            needle === "" ||
            i.label.toLowerCase().includes(needle) ||
            (i.email ?? "").includes(needle) ||
            i.code.toLowerCase().includes(needle),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    claim(code, now, staleBefore) {
      const invite = byCode(code);
      if (invite === undefined || expired(invite, now)) return Promise.resolve(null);
      const free =
        invite.status === "active" ||
        (invite.status === "claimed" &&
          invite.claimedAt !== undefined &&
          invite.claimedAt < staleBefore);
      if (!free) return Promise.resolve(null);
      const claimed = { ...invite, status: "claimed" as const, claimedAt: now };
      set(claimed);
      return Promise.resolve({ ...claimed });
    },
    release(id) {
      const i = all.get(id);
      if (i?.status === "claimed") set({ ...i, status: "active", claimedAt: undefined });
      return Promise.resolve();
    },
    markUsed(id, userId, now) {
      const i = all.get(id);
      if (i?.status === "claimed") set({ ...i, status: "used", usedBy: userId, usedAt: now });
      return Promise.resolve();
    },
    revoke(id) {
      const i = all.get(id);
      if (i === undefined || (i.status !== "active" && i.status !== "claimed"))
        return Promise.resolve(false);
      set({ ...i, status: "revoked" });
      return Promise.resolve(true);
    },
    markMailed(id, now) {
      const i = all.get(id);
      if (i !== undefined) set({ ...i, mailedAt: now });
      return Promise.resolve();
    },
    counts(now) {
      const out: InviteCounts = { active: 0, claimed: 0, used: 0, revoked: 0, expired: 0 };
      for (const i of all.values()) {
        if (i.status === "active" && expired(i, now)) out.expired += 1;
        else out[i.status] += 1;
      }
      return Promise.resolve(out);
    },
    admittedCount(staleBefore) {
      return Promise.resolve(
        [...all.values()].filter(
          (i) =>
            i.status === "used" ||
            (i.status === "claimed" && i.claimedAt !== undefined && i.claimedAt >= staleBefore),
        ).length,
      );
    },
    forgetUser(userId) {
      let n = 0;
      for (const i of all.values()) {
        if (i.usedBy === userId) {
          set({ ...i, usedBy: undefined });
          n += 1;
        }
      }
      return Promise.resolve(n);
    },
  };
}

/** In-memory fake with the same contract as the Mongo feedback repository. */
export function memoryFeedback(): FeedbackRepository & { all: Feedback[] } {
  const all: Feedback[] = [];
  return {
    all,
    create(input) {
      const row: Feedback = { ...input, id: randomUUID(), status: "new" };
      all.push(row);
      return Promise.resolve({ ...row });
    },
    findById: (id) => Promise.resolve(all.find((f) => f.id === id) ?? null),
    list({ page, pageSize, status, category }) {
      const rows = all
        .filter(
          (f) =>
            (status === undefined || f.status === status) &&
            (category === undefined || f.category === category),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    setStatus(id, { status, staffNote, by, at }) {
      const f = all.find((x) => x.id === id);
      if (f === undefined) return Promise.resolve(null);
      f.status = status;
      f.handledBy = by;
      f.handledAt = at;
      if (staffNote !== undefined) f.staffNote = staffNote;
      return Promise.resolve({ ...f });
    },
    summary(since) {
      const rows = all.filter((f) => since === undefined || f.createdAt >= since);
      const out: FeedbackSummary = {
        total: rows.length,
        byStatus: Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, 0])) as Record<
          FeedbackStatus,
          number
        >,
        byCategory: Object.fromEntries(FEEDBACK_CATEGORIES.map((c) => [c, 0])) as Record<
          FeedbackCategory,
          number
        >,
        ratingCount: 0,
        ratingAverage: null,
      };
      let sum = 0;
      for (const f of rows) {
        out.byStatus[f.status] += 1;
        out.byCategory[f.category] += 1;
        if (f.rating !== undefined) {
          out.ratingCount += 1;
          sum += f.rating;
        }
      }
      out.ratingAverage =
        out.ratingCount === 0 ? null : Math.round((sum / out.ratingCount) * 10) / 10;
      return Promise.resolve(out);
    },
    listForUser: (userId) => Promise.resolve(all.filter((f) => f.userId === userId)),
    removeForUser(userId) {
      let n = 0;
      for (let i = all.length - 1; i >= 0; i -= 1) {
        if (all[i]?.userId === userId) {
          all.splice(i, 1);
          n += 1;
        }
      }
      return Promise.resolve(n);
    },
  };
}
