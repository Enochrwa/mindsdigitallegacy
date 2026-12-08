import { Types, trusted } from "mongoose";
import { MembershipModel, OrganisationModel } from "./organisations.model.js";
import type {
  Membership,
  MembershipRepository,
  Organisation,
  OrganisationRepository,
} from "./organisations.types.js";

const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;
const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents are mapped field by field below */
const toOrganisation = (d: any): Organisation => ({
  id: String(d._id),
  name: d.name,
  contactName: d.contactName,
  contactEmail: d.contactEmail,
  courseSlugs: d.courseSlugs ?? [],
  managerIds: (d.managerIds ?? []).map(String),
  status: d.status,
  createdBy: String(d.createdBy),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const toMembership = (d: any): Membership => ({
  id: String(d._id),
  organisationId: String(d.organisationId),
  email: d.email,
  name: opt(d.name),
  tokenHash: d.tokenHash,
  status: d.status,
  invitedAt: d.invitedAt,
  expiresAt: d.expiresAt,
  userId: d.userId ? String(d.userId) : undefined,
  shareProgress: opt(d.shareProgress),
  joinedAt: opt(d.joinedAt),
  leftAt: opt(d.leftAt),
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export function createMongoOrganisationRepository(): OrganisationRepository {
  return {
    async create(input, now) {
      const d = await OrganisationModel.create({
        ...input,
        managerIds: [],
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
      return toOrganisation(d.toObject());
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await OrganisationModel.findById(id).lean();
      return d === null ? null : toOrganisation(d);
    },
    async list() {
      return (await OrganisationModel.find().sort({ name: 1 }).lean()).map(toOrganisation);
    },
    async update(id, patch, now) {
      if (!oid(id)) return null;
      const d = await OrganisationModel.findOneAndUpdate(
        { _id: id },
        { $set: { ...patch, updatedAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toOrganisation(d);
    },
    async listManagedBy(userId) {
      if (!oid(userId)) return [];
      return (
        await OrganisationModel.find({ managerIds: userId, status: "active" }).sort({ name: 1 }).lean()
      ).map(toOrganisation);
    },
  };
}

export function createMongoMembershipRepository(): MembershipRepository {
  return {
    async createMany(rows, now) {
      const created: Membership[] = [];
      for (const r of rows) {
        try {
          const d = await MembershipModel.create({
            ...r,
            status: "invited",
            invitedAt: now,
          });
          created.push(toMembership(d.toObject()));
        } catch (e) {
          if (!isDup(e)) throw e; // already invited or joined: skipped, not an error
        }
      }
      return created;
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await MembershipModel.findById(id).lean();
      return d === null ? null : toMembership(d);
    },
    async findByHash(tokenHash) {
      const d = await MembershipModel.findOne({ tokenHash }).lean();
      return d === null ? null : toMembership(d);
    },
    async listForOrganisation(organisationId) {
      if (!oid(organisationId)) return [];
      return (await MembershipModel.find({ organisationId }).sort({ invitedAt: 1 }).lean()).map(
        toMembership,
      );
    },
    async listForUser(userId) {
      if (!oid(userId)) return [];
      return (await MembershipModel.find({ userId }).lean()).map(toMembership);
    },
    async accept(tokenHash, userId, shareProgress, now) {
      if (!oid(userId)) return null;
      const d = await MembershipModel.findOneAndUpdate(
        { tokenHash, status: "invited", expiresAt: trusted({ $gt: now }) } as never,
        { $set: { status: "joined", userId, shareProgress, joinedAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toMembership(d);
    },
    async setSharing(id, userId, shareProgress) {
      if (!oid(id) || !oid(userId)) return null;
      const d = await MembershipModel.findOneAndUpdate(
        { _id: id, userId, status: "joined" },
        { $set: { shareProgress } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toMembership(d);
    },
    async leave(id, userId, now) {
      if (!oid(id) || !oid(userId)) return null;
      const d = await MembershipModel.findOneAndUpdate(
        { _id: id, userId, status: "joined" },
        { $set: { status: "left", leftAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toMembership(d);
    },
    async revoke(id, now) {
      if (!oid(id)) return null;
      const d = await MembershipModel.findOneAndUpdate(
        { _id: id, status: trusted({ $in: ["invited", "joined"] }) } as never,
        { $set: { status: "revoked", leftAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toMembership(d);
    },
    async reissue(id, tokenHash, expiresAt) {
      if (!oid(id)) return null;
      const d = await MembershipModel.findOneAndUpdate(
        { _id: id, status: "invited" },
        { $set: { tokenHash, expiresAt } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toMembership(d);
    },
    async forgetUser(userId) {
      if (!oid(userId)) return 0;
      return (await MembershipModel.deleteMany({ userId })).deletedCount;
    },
  };
}
