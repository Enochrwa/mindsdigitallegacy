import { Types, trusted } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import { PilotInviteModel } from "./pilot.model.js";
import type { InviteStatus, PilotInvite, PilotInviteRepository } from "./pilot.types.js";

const id = (v: unknown): string => String(v);
const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const dup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;

interface InviteDoc {
  _id: unknown;
  code: string;
  label: string;
  email?: string | null;
  status: InviteStatus;
  createdBy: unknown;
  createdAt: Date;
  expiresAt?: Date | null;
  claimedAt?: Date | null;
  usedBy?: unknown;
  usedAt?: Date | null;
  mailedAt?: Date | null;
}

const toInvite = (d: InviteDoc): PilotInvite => ({
  id: id(d._id),
  code: d.code,
  label: d.label,
  email: d.email ?? undefined,
  status: d.status,
  createdBy: id(d.createdBy),
  createdAt: d.createdAt,
  expiresAt: d.expiresAt ?? undefined,
  claimedAt: d.claimedAt ?? undefined,
  usedBy: d.usedBy ? id(d.usedBy) : undefined,
  usedAt: d.usedAt ?? undefined,
  mailedAt: d.mailedAt ?? undefined,
});

export function createMongoPilotInviteRepository(): PilotInviteRepository {
  return {
    async create({ code, label, email, expiresAt, createdBy, now }) {
      try {
        const d = await PilotInviteModel.create({
          code,
          label,
          createdBy,
          ...(email === undefined ? {} : { email }),
          ...(expiresAt === undefined ? {} : { expiresAt }),
          createdAt: now,
        });
        return toInvite(d.toObject());
      } catch (e) {
        if (dup(e)) throw new Error("CODE_TAKEN", { cause: e });
        throw e;
      }
    },
    async findByCode(code) {
      const d = await PilotInviteModel.findOne({ code: code.trim().toUpperCase() }).lean();
      return d === null ? null : toInvite(d);
    },
    async findById(inviteId) {
      if (!oid(inviteId)) return null;
      const d = await PilotInviteModel.findById(inviteId).lean();
      return d === null ? null : toInvite(d);
    },
    async list({ page, pageSize, status, q }, now) {
      const filter: Record<string, unknown> = {};
      if (status === "expired") {
        filter["status"] = "active";
        filter["expiresAt"] = trusted({ $lte: now });
      } else if (status === "active") {
        filter["status"] = "active";
        filter["$or"] = [
          { expiresAt: trusted({ $exists: false }) },
          { expiresAt: trusted({ $gt: now }) },
        ];
      } else if (status !== undefined) {
        filter["status"] = status;
      }
      if (q !== undefined && q !== "") {
        const rx = new RegExp(escapeRegex(q), "i");
        filter["$and"] = [{ $or: [{ label: rx }, { email: rx }, { code: rx }] }];
      }
      const [docs, total] = await Promise.all([
        PilotInviteModel.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        PilotInviteModel.countDocuments(filter),
      ]);
      return {
        items: (docs as unknown as InviteDoc[]).map(toInvite),
        total,
        page,
        pageSize,
      };
    },
    async claim(code, now, staleBefore) {
      const d = await PilotInviteModel.findOneAndUpdate(
        {
          code: code.trim().toUpperCase(),
          $and: [
            {
              $or: [
                { status: "active" },
                { status: "claimed", claimedAt: trusted({ $lt: staleBefore }) },
              ],
            },
            {
              $or: [
                { expiresAt: trusted({ $exists: false }) },
                { expiresAt: trusted({ $gt: now }) },
              ],
            },
          ],
        },
        { $set: { status: "claimed", claimedAt: now } },
        { new: true },
      ).lean();
      return d === null ? null : toInvite(d);
    },
    async release(inviteId) {
      if (!oid(inviteId)) return;
      await PilotInviteModel.updateOne(
        { _id: inviteId, status: "claimed" },
        { $set: { status: "active" }, $unset: { claimedAt: 1 } },
      );
    },
    async markUsed(inviteId, userId, now) {
      if (!oid(inviteId)) return;
      await PilotInviteModel.updateOne(
        { _id: inviteId, status: "claimed" },
        { $set: { status: "used", usedBy: userId, usedAt: now } },
      );
    },
    async revoke(inviteId) {
      if (!oid(inviteId)) return false;
      const res = await PilotInviteModel.updateOne(
        { _id: inviteId, status: trusted({ $in: ["active", "claimed"] }) },
        { $set: { status: "revoked" } },
      );
      return res.modifiedCount === 1;
    },
    async markMailed(inviteId, now) {
      if (!oid(inviteId)) return;
      await PilotInviteModel.updateOne({ _id: inviteId }, { $set: { mailedAt: now } });
    },
    async counts(now) {
      const rows = await PilotInviteModel.aggregate<{
        _id: { s: InviteStatus; expired: boolean };
        n: number;
      }>([
        {
          $group: {
            _id: {
              s: "$status",
              expired: {
                $and: [
                  { $eq: ["$status", "active"] },
                  { $eq: [{ $type: "$expiresAt" }, "date"] },
                  { $lte: ["$expiresAt", now] },
                ],
              },
            },
            n: { $sum: 1 },
          },
        },
      ]);
      const out = { active: 0, claimed: 0, used: 0, revoked: 0, expired: 0 };
      for (const r of rows) {
        if (r._id.expired) out.expired += r.n;
        else out[r._id.s] += r.n;
      }
      return out;
    },
    async admittedCount(staleBefore) {
      return PilotInviteModel.countDocuments({
        $or: [{ status: "used" }, { status: "claimed", claimedAt: trusted({ $gte: staleBefore }) }],
      });
    },
    async forgetUser(userId) {
      if (!oid(userId)) return 0;
      const res = await PilotInviteModel.updateMany({ usedBy: userId }, { $unset: { usedBy: 1 } });
      return res.modifiedCount;
    },
  };
}
