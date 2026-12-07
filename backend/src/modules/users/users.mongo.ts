import { trusted } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import type { UserRepository } from "./users.repository.js";
import { UserModel } from "./users.model.js";
import {
  DuplicateEmailError,
  DuplicateUsernameError,
  defaultNotifications,
  defaultPrivacy,
  withProfileDefaults,
} from "./users.types.js";
import type {
  AccountCategory,
  AvatarMeta,
  Consent,
  Language,
  NotificationPrefs,
  PrivacySettings,
  Role,
  TotpState,
  User,
} from "./users.types.js";

interface UserDoc {
  _id: { toString(): string };
  email: string;
  emailVerifiedAt?: Date | null;
  passwordHash?: string;
  displayName: string;
  username?: string | null;
  phone?: string | null;
  country?: string | null;
  language?: Language | null;
  timeZone?: string | null;
  city?: string | null;
  organization?: string | null;
  bio?: string | null;
  skills?: string[] | null;
  interests?: string[] | null;
  skillLevel?: User["skillLevel"] | null;
  learningGoal?: string | null;
  categories?: AccountCategory[] | null;
  privacy?: Partial<Omit<PrivacySettings, "show">> & { show?: Partial<PrivacySettings["show"]> };
  notifications?: Partial<NotificationPrefs> | null;
  avatar?: { contentType?: AvatarMeta["contentType"] | null; updatedAt?: Date | null } | null;
  deactivatedAt?: Date | null;
  pendingEmail?: {
    email?: string | null;
    tokenHash?: string | null;
    expiresAt?: Date | null;
  } | null;
  roles: Role[];
  ageBracket: "under_16" | "16_plus";
  guardian?: { email?: string | null; consentAt?: Date | null; method?: string | null } | null;
  consents?: Consent[];
  failedLogins?: number;
  lockedUntil?: Date | null;
  deletedAt?: Date | null;
  suspendedAt?: Date | null;
  suspendedReason?: string | null;
  totp?: {
    secretEnc?: string | null;
    enabledAt?: Date | null;
    recoveryHashes?: string[] | null;
    lastStep?: number | null;
  } | null;
  createdAt: Date;
}

function toUser(doc: UserDoc): User {
  const guardianEmail = doc.guardian?.email;
  return {
    id: doc._id.toString(),
    email: doc.email,
    emailVerifiedAt: doc.emailVerifiedAt ?? undefined,
    passwordHash: doc.passwordHash ?? "",
    displayName: doc.displayName,
    username: doc.username ?? undefined,
    phone: doc.phone ?? undefined,
    country: doc.country ?? undefined,
    language: doc.language ?? "en",
    timeZone: doc.timeZone ?? "Africa/Kigali",
    city: doc.city ?? undefined,
    organization: doc.organization ?? undefined,
    bio: doc.bio ?? undefined,
    skills: doc.skills ?? [],
    interests: doc.interests ?? [],
    skillLevel: doc.skillLevel ?? undefined,
    learningGoal: doc.learningGoal ?? undefined,
    categories: doc.categories ?? [],
    privacy: toPrivacy(doc),
    notifications: { ...defaultNotifications(), ...(doc.notifications ?? {}) },
    avatar:
      doc.avatar?.contentType && doc.avatar.updatedAt
        ? { contentType: doc.avatar.contentType, updatedAt: doc.avatar.updatedAt }
        : undefined,
    deactivatedAt: doc.deactivatedAt ?? undefined,
    pendingEmail:
      doc.pendingEmail?.email && doc.pendingEmail.tokenHash && doc.pendingEmail.expiresAt
        ? {
            email: doc.pendingEmail.email,
            tokenHash: doc.pendingEmail.tokenHash,
            expiresAt: doc.pendingEmail.expiresAt,
          }
        : undefined,
    roles: doc.roles,
    ageBracket: doc.ageBracket,
    guardian:
      guardianEmail === undefined || guardianEmail === null
        ? undefined
        : {
            email: guardianEmail,
            consentAt: doc.guardian?.consentAt ?? undefined,
            method: doc.guardian?.method ?? undefined,
          },
    consents: (doc.consents ?? []).map((c) => ({
      type: c.type,
      noticeVersion: c.noticeVersion,
      at: c.at,
      withdrawnAt: c.withdrawnAt ?? undefined,
    })),
    failedLogins: doc.failedLogins ?? 0,
    lockedUntil: doc.lockedUntil ?? undefined,
    deletedAt: doc.deletedAt ?? undefined,
    suspendedAt: doc.suspendedAt ?? undefined,
    suspendedReason: doc.suspendedReason ?? undefined,
    totp: toTotp(doc.totp),
    createdAt: doc.createdAt,
  };
}

function toPrivacy(doc: UserDoc): PrivacySettings {
  const base = defaultPrivacy(doc.ageBracket === "under_16");
  return {
    visibility: doc.privacy?.visibility ?? base.visibility,
    discoverable: doc.privacy?.discoverable ?? base.discoverable,
    showOnlineStatus: doc.privacy?.showOnlineStatus ?? base.showOnlineStatus,
    show: { ...base.show, ...(doc.privacy?.show ?? {}) },
  };
}

function toTotp(raw: UserDoc["totp"]): TotpState | undefined {
  if (raw?.secretEnc === undefined || raw.secretEnc === null) return undefined;
  return {
    secretEnc: raw.secretEnc,
    enabledAt: raw.enabledAt ?? undefined,
    recoveryHashes: raw.recoveryHashes ?? [],
    lastStep: raw.lastStep ?? undefined,
  };
}

function statusFilter(status: string): Record<string, unknown> {
  switch (status) {
    case "deleted":
      return { deletedAt: trusted({ $exists: true }) };
    case "suspended":
      return { deletedAt: trusted({ $exists: false }), suspendedAt: trusted({ $exists: true }) };
    case "unverified":
      return {
        deletedAt: trusted({ $exists: false }),
        suspendedAt: trusted({ $exists: false }),
        emailVerifiedAt: trusted({ $exists: false }),
      };
    default:
      return {
        deletedAt: trusted({ $exists: false }),
        suspendedAt: trusted({ $exists: false }),
        emailVerifiedAt: trusted({ $exists: true }),
      };
  }
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}

/** Which unique index a duplicate-key error came from, so "email taken" and "username taken" stay apart. */
function duplicateOf(err: unknown): "username" | "email" {
  const text = err instanceof Error ? err.message : "";
  return text.includes("username") ? "username" : "email";
}

export function createMongoUserRepository(): UserRepository {
  const withHash = "+passwordHash";
  return {
    async create(user) {
      try {
        const doc = await UserModel.create(withProfileDefaults(user));
        return toUser(doc.toObject() as unknown as UserDoc);
      } catch (err) {
        if (isDuplicateKey(err)) {
          throw duplicateOf(err) === "username"
            ? new DuplicateUsernameError()
            : new DuplicateEmailError();
        }
        throw err;
      }
    },
    async findByUsername(username) {
      const doc = await UserModel.findOne({ username: username.toLowerCase() }).lean();
      return doc === null ? null : toUser(doc as unknown as UserDoc);
    },
    async updateProfile(id, update) {
      const $set: Record<string, unknown> = {};
      const $unset: Record<string, 1> = {};
      for (const [key, value] of Object.entries(update)) {
        if (value === null) $unset[key] = 1;
        else $set[key] = value;
      }
      try {
        const doc = await UserModel.findOneAndUpdate(
          { _id: id },
          {
            ...(Object.keys($set).length > 0 ? { $set } : {}),
            ...(Object.keys($unset).length > 0 ? { $unset } : {}),
          },
          { returnDocument: "after", runValidators: true },
        ).lean();
        if (doc === null) throw new Error("no such user");
        return toUser(doc as unknown as UserDoc);
      } catch (err) {
        if (isDuplicateKey(err)) throw new DuplicateUsernameError();
        throw err;
      }
    },
    async setPrivacy(id, privacy) {
      await UserModel.updateOne({ _id: id }, { $set: { privacy } });
    },
    async setNotifications(id, notifications) {
      await UserModel.updateOne({ _id: id }, { $set: { notifications } });
    },
    async setAvatar(id, avatar) {
      if (avatar === undefined) await UserModel.updateOne({ _id: id }, { $unset: { avatar: 1 } });
      else await UserModel.updateOne({ _id: id }, { $set: { avatar } });
    },
    async setDeactivated(id, at) {
      if (at === undefined)
        await UserModel.updateOne({ _id: id }, { $unset: { deactivatedAt: 1 } });
      else await UserModel.updateOne({ _id: id }, { $set: { deactivatedAt: at } });
    },
    async setPendingEmail(id, pending) {
      if (pending === undefined)
        await UserModel.updateOne({ _id: id }, { $unset: { pendingEmail: 1 } });
      else await UserModel.updateOne({ _id: id }, { $set: { pendingEmail: pending } });
    },
    async applyPendingEmail(tokenHash, now) {
      const current = await UserModel.findOne({
        "pendingEmail.tokenHash": tokenHash,
        "pendingEmail.expiresAt": trusted({ $gt: now }),
        deletedAt: trusted({ $exists: false }),
      }).lean();
      const pending = current?.pendingEmail;
      if (current === null || !pending?.email) return null;
      try {
        // The filter repeats the token hash, so of two concurrent confirmations only one changes the address.
        const updated = await UserModel.findOneAndUpdate(
          { _id: current._id, "pendingEmail.tokenHash": tokenHash },
          { $set: { email: pending.email, emailVerifiedAt: now }, $unset: { pendingEmail: 1 } },
          { returnDocument: "after" },
        ).lean();
        if (updated === null) return null;
        return { user: toUser(updated as unknown as UserDoc), previousEmail: current.email };
      } catch (err) {
        if (isDuplicateKey(err)) throw new DuplicateEmailError();
        throw err;
      }
    },
    async searchProfiles(query, limit) {
      const safe = escapeRegex(query.trim());
      if (safe === "") return [];
      const filter = {
        deletedAt: trusted({ $exists: false }),
        suspendedAt: trusted({ $exists: false }),
        deactivatedAt: trusted({ $exists: false }),
        emailVerifiedAt: trusted({ $exists: true }),
        username: trusted({ $exists: true }),
        "privacy.discoverable": true,
        "privacy.visibility": trusted({ $in: ["public", "members"] }),
        $or: [
          { username: trusted({ $regex: `^${safe}`, $options: "i" }) },
          { displayName: trusted({ $regex: safe, $options: "i" }) },
        ],
      };
      const docs = await UserModel.find(trusted(filter) as never)
        .sort({ username: 1 })
        .limit(limit)
        .lean();
      return docs.map((d) => toUser(d as unknown as UserDoc));
    },
    async findByEmail(email) {
      const doc = await UserModel.findOne({ email: email.toLowerCase() }).select(withHash).lean();
      return doc === null ? null : toUser(doc as unknown as UserDoc);
    },
    async findById(id) {
      const doc = await UserModel.findById(id).select(withHash).lean();
      return doc === null ? null : toUser(doc as unknown as UserDoc);
    },
    async markEmailVerified(id, at) {
      await UserModel.updateOne({ _id: id }, { $set: { emailVerifiedAt: at } });
    },
    async recordGuardianConsent(id, at, method) {
      await UserModel.updateOne(
        { _id: id },
        { $set: { "guardian.consentAt": at, "guardian.method": method } },
      );
    },
    async setPasswordHash(id, passwordHash) {
      await UserModel.updateOne({ _id: id }, { $set: { passwordHash } });
    },
    async incrementFailedLogins(id) {
      const doc = await UserModel.findOneAndUpdate(
        { _id: id },
        { $inc: { failedLogins: 1 } },
        { returnDocument: "after" },
      ).lean();
      return doc?.failedLogins ?? 1;
    },
    async lockUntil(id, until) {
      await UserModel.updateOne({ _id: id }, { $set: { lockedUntil: until } });
    },
    async clearLoginState(id) {
      await UserModel.updateOne(
        { _id: id },
        { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } },
      );
    },
    async setConsent(id, type, noticeVersion, at, granted) {
      if (granted) {
        await UserModel.updateOne(
          { _id: id },
          { $push: { consents: { type, noticeVersion, at } } },
        );
      } else {
        // Withdraw every open consent of this type.
        await UserModel.updateOne(
          { _id: id },
          { $set: { "consents.$[open].withdrawnAt": at } },
          { arrayFilters: [{ "open.type": type, "open.withdrawnAt": { $exists: false } }] },
        );
      }
    },
    async softDelete(id, at) {
      await UserModel.updateOne({ _id: id }, { $set: { deletedAt: at } });
    },
    async list({ q, role, status, page, pageSize }) {
      const filter: Record<string, unknown> = {
        ...(status === undefined ? {} : statusFilter(status)),
      };
      if (role !== undefined) filter["roles"] = role;
      if (q !== undefined && q.trim() !== "") {
        const safe = escapeRegex(q.trim());
        filter["$or"] = [
          { email: trusted({ $regex: `^${safe}`, $options: "i" }) },
          { displayName: trusted({ $regex: safe, $options: "i" }) },
        ];
      }
      const [docs, total] = await Promise.all([
        UserModel.find(trusted(filter) as never)
          .sort({ createdAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        UserModel.countDocuments(trusted(filter) as never),
      ]);
      return { items: docs.map((d) => toUser(d as unknown as UserDoc)), total, page, pageSize };
    },
    async setRoles(id, roles) {
      await UserModel.updateOne({ _id: id }, { $set: { roles } });
    },
    async setSuspended(id, at, reason) {
      if (at === undefined) {
        await UserModel.updateOne({ _id: id }, { $unset: { suspendedAt: 1, suspendedReason: 1 } });
      } else {
        await UserModel.updateOne(
          { _id: id },
          {
            $set: { suspendedAt: at, ...(reason === undefined ? {} : { suspendedReason: reason }) },
          },
        );
      }
    },
    async setTotp(id, totp: TotpState | undefined) {
      if (totp === undefined) await UserModel.updateOne({ _id: id }, { $unset: { totp: 1 } });
      else await UserModel.updateOne({ _id: id }, { $set: { totp } });
    },
    async advanceTotpStep(id, step) {
      const res = await UserModel.updateOne(
        {
          _id: id,
          "totp.enabledAt": trusted({ $exists: true }),
          $or: [
            { "totp.lastStep": trusted({ $exists: false }) },
            { "totp.lastStep": trusted({ $lt: step }) },
          ],
        },
        { $set: { "totp.lastStep": step } },
      );
      return res.modifiedCount === 1;
    },
    async consumeRecoveryHash(id, hash) {
      const res = await UserModel.updateOne(
        { _id: id, "totp.recoveryHashes": hash },
        { $pull: { "totp.recoveryHashes": hash } },
      );
      return res.modifiedCount === 1;
    },
    async countWithRole(role) {
      return UserModel.countDocuments({ roles: role, deletedAt: trusted({ $exists: false }) });
    },
    async signupsByDay(since) {
      const rows = await UserModel.aggregate<{ _id: string; n: number }>([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            n: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]);
      return rows.map((r) => ({ day: r._id, count: r.n }));
    },
    async countAll() {
      const [total, verified, suspended] = await Promise.all([
        UserModel.countDocuments({ deletedAt: trusted({ $exists: false }) }),
        UserModel.countDocuments({
          deletedAt: trusted({ $exists: false }),
          emailVerifiedAt: trusted({ $exists: true }),
        }),
        UserModel.countDocuments({
          deletedAt: trusted({ $exists: false }),
          suspendedAt: trusted({ $exists: true }),
        }),
      ]);
      return { total, verified, suspended };
    },
  };
}
