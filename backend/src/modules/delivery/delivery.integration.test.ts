import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMongoLeadAdminRepository } from "../leads/leads.admin.js";
import { LeadModel } from "../leads/leads.model.js";
import { CaseStudyModel } from "../casestudies/casestudies.model.js";
import { DuplicateSlugError } from "../casestudies/casestudies.types.js";
import { MembershipModel, OrganisationModel } from "../organisations/organisations.model.js";
import {
  ClientModel,
  ProjectDocumentModel,
  ProjectModel,
  ReviewRequestModel,
} from "../projects/projects.model.js";
import { createMongoDelivery } from "./delivery.mongo.js";

/** Runs against a real MongoDB when MONGODB_TEST_URI is set (CI service container). Skipped otherwise. */
const uri = process.env["MONGODB_TEST_URI"];

describe.skipIf(uri === undefined)("client delivery (integration)", () => {
  const d = createMongoDelivery();
  const leads = createMongoLeadAdminRepository();
  const staff = new mongoose.Types.ObjectId().toString();
  const other = new mongoose.Types.ObjectId().toString();
  const now = new Date("2027-01-12T10:00:00Z");
  const later = new Date("2027-01-13T10:00:00Z");

  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_delivery_${Date.now()}` });
    for (const m of [
      ClientModel,
      ProjectModel,
      ProjectDocumentModel,
      ReviewRequestModel,
      CaseStudyModel,
      OrganisationModel,
      MembershipModel,
      LeadModel,
    ])
      await m.syncIndexes();
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const intake = {
    service: "Booking system",
    sector: "Health",
    budgetBand: "2m_5m",
    timeline: "asap",
    message: "Hello there",
  } as const;
  const newClient = (email = "c@example.rw", sourceLeadId?: string) =>
    d.clients.create(
      {
        name: "Clinics",
        contactName: "Grace",
        email,
        createdBy: staff,
        ...(sourceLeadId ? { sourceLeadId } : {}),
      },
      now,
    );
  const newProject = async (sourceLeadId = new mongoose.Types.ObjectId().toString()) => {
    const client = await newClient(`c${sourceLeadId}@example.rw`);
    return (
      await d.projects.createFromLead(
        { clientId: client.id, title: "Project", sourceLeadId, intake, createdBy: staff },
        now,
      )
    ).project;
  };

  describe("clients and projects", () => {
    it("round-trips a project with every field the service reads", async () => {
      const p = await newProject();
      expect(p).toMatchObject({
        stage: "intake",
        status: "active",
        version: 1,
        memberIds: [],
        milestones: [],
        notes: [],
      });
      expect(p.intake).toMatchObject({
        service: "Booking system",
        budgetBand: "2m_5m",
        timeline: "asap",
      });
      expect((await d.projects.findById(p.id))?.title).toBe("Project");
      expect(await d.projects.findById("not-an-id")).toBeNull();
    });

    it("finds a client by email, case-insensitively, and by id", async () => {
      const c = await newClient("Mixed@Example.RW");
      expect((await d.clients.findByEmail("MIXED@example.rw"))?.id).toBe(c.id);
      expect((await d.clients.findMany([c.id, "bad"])).map((x) => x.id)).toEqual([c.id]);
    });

    it("creates one project when many conversions of the same lead race", async () => {
      const lead = new mongoose.Types.ObjectId().toString();
      const client = await newClient("race@example.rw");
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          d.projects.createFromLead(
            { clientId: client.id, title: "P", sourceLeadId: lead, intake, createdBy: staff },
            now,
          ),
        ),
      );
      expect(results.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(results.map((r) => r.project.id)).size).toBe(1);
      expect(await ProjectModel.countDocuments({ sourceLeadId: lead })).toBe(1);
    });

    it("lets exactly one of two edits with the same version win", async () => {
      const p = await newProject();
      const [a, b] = await Promise.all([
        d.projects.edit(p.id, 1, { title: "A" }, later),
        d.projects.edit(p.id, 1, { title: "B" }, later),
      ]);
      expect([a, b].filter((x) => x !== null)).toHaveLength(1);
      expect((await d.projects.findById(p.id))?.version).toBe(2);
    });

    it("stores and clears scope, estimate, price, people and milestones", async () => {
      const p = await newProject();
      const e1 = await d.projects.edit(
        p.id,
        1,
        {
          scope: { included: ["A"], excluded: ["B"] },
          estimate: { hours: 10, internalCostRwf: 500 },
          pricing: { quotedPriceRwf: 900 },
          ownerId: staff,
          memberIds: [other],
          internPlacementIds: ["x1"],
          milestones: [
            { id: "m1", title: "Deposit", amountRwf: 400, status: "paid", dueOn: "2027-02-01" },
          ],
        },
        later,
      );
      expect(e1).toMatchObject({
        scope: { included: ["A"], excluded: ["B"] },
        estimate: { hours: 10, internalCostRwf: 500 },
        pricing: { quotedPriceRwf: 900 },
        ownerId: staff,
        memberIds: [other],
        milestones: [{ id: "m1", amountRwf: 400, status: "paid", dueOn: "2027-02-01" }],
      });
      const e2 = await d.projects.edit(
        p.id,
        2,
        { estimate: {}, pricing: {}, ownerId: null },
        later,
      );
      expect(e2?.estimate).toEqual({ hours: undefined, internalCostRwf: undefined });
      expect(e2?.pricing.quotedPriceRwf).toBeUndefined();
      expect(e2?.ownerId).toBeUndefined();
      expect(await d.projects.edit(p.id, 2, { title: "stale" }, later)).toBeNull();
    });

    it("moves the stage only from the stage the caller saw, and keeps history", async () => {
      const p = await newProject();
      const change = { from: "intake", to: "assessment", by: staff, at: later } as const;
      const [a, b] = await Promise.all([
        d.projects.moveStage(p.id, "intake", change, {}),
        d.projects.moveStage(p.id, "intake", change, {}),
      ]);
      expect([a, b].filter((x) => x !== null)).toHaveLength(1);
      const got = await d.projects.findById(p.id);
      expect(got?.stage).toBe("assessment");
      expect(got?.stageHistory).toHaveLength(1);
      const closed = await d.projects.moveStage(
        p.id,
        "assessment",
        { from: "assessment", to: "closed", by: staff, at: later },
        { closedReason: "declined" },
      );
      expect(closed).toMatchObject({ stage: "closed", closedReason: "declined" });
    });

    it("adds notes and counts projects by stage", async () => {
      const p = await newProject();
      await d.projects.addNote(
        p.id,
        { id: "n1", kind: "issue", text: "Late delivery", by: staff, at: later },
        later,
      );
      expect((await d.projects.findById(p.id))?.notes[0]).toMatchObject({
        kind: "issue",
        text: "Late delivery",
      });
      const counts = await d.projects.countByStage();
      expect(counts.intake).toBeGreaterThan(0);
      expect(Object.keys(counts)).toHaveLength(8);
      const page = await d.projects.list({ page: 1, pageSize: 2, stage: "intake" });
      expect(page.items.length).toBeLessThanOrEqual(2);
      expect(page.total).toBeGreaterThanOrEqual(page.items.length);
    });

    it("stores one review only, and one reminder claim per project", async () => {
      const p = await newProject();
      const review = { rating: 5, comment: "Great", wouldRecommend: true, submittedAt: later };
      const [a, b] = await Promise.all([
        d.projects.setReview(p.id, review, later),
        d.projects.setReview(p.id, { ...review, rating: 1 }, later),
      ]);
      expect([a, b].filter((x) => x !== null)).toHaveLength(1);
      expect((await d.projects.findById(p.id))?.review).toMatchObject({
        comment: "Great",
        wouldRecommend: true,
      });
      const q = await newProject();
      const claims = await Promise.all(
        Array.from({ length: 6 }, () => d.projects.claimReviewReminder(q.id, later)),
      );
      expect(claims.filter(Boolean)).toHaveLength(1);
    });

    it("finds only handed-over, active, unreviewed, unreminded projects that are old enough", async () => {
      const due = await newProject();
      const young = await newProject();
      const reviewed = await newProject();
      const held = await newProject();
      const handover = (id: string, at: Date) =>
        d.projects.moveStage(
          id,
          "intake",
          { from: "intake", to: "handover", by: staff, at },
          { handoverAt: at },
        );
      const old = new Date("2027-01-01T00:00:00Z");
      await handover(due.id, old);
      await handover(young.id, new Date("2027-01-12T00:00:00Z"));
      await handover(reviewed.id, old);
      await d.projects.setReview(reviewed.id, { rating: 4, submittedAt: later }, later);
      await handover(held.id, old);
      await d.projects.edit(held.id, 2, { status: "on_hold" }, later);
      const ids = (await d.projects.dueForReviewReminder(new Date("2027-01-05T00:00:00Z"), 50)).map(
        (p) => p.id,
      );
      expect(ids).toContain(due.id);
      for (const no of [young.id, reviewed.id, held.id]) expect(ids).not.toContain(no);
      await d.projects.claimReviewReminder(due.id, later);
      expect(
        (await d.projects.dueForReviewReminder(new Date("2027-01-05T00:00:00Z"), 50)).map(
          (p) => p.id,
        ),
      ).not.toContain(due.id);
    });
  });

  describe("erasure", () => {
    it("removes a client's projects, documents and review links and leaves another client alone", async () => {
      const a = await newClient("gone@example.rw");
      const b = await newClient("stays@example.rw");
      const mk = async (clientId: string) =>
        (
          await d.projects.createFromLead(
            {
              clientId,
              title: "P",
              sourceLeadId: new mongoose.Types.ObjectId().toString(),
              intake,
              createdBy: staff,
            },
            now,
          )
        ).project;
      const pa = await mk(a.id);
      const pb = await mk(b.id);
      for (const p of [pa, pb]) {
        await d.projectDocuments.create(
          {
            projectId: p.id,
            kind: "agreement",
            fileName: "A.pdf",
            format: "pdf",
            size: 5,
            storage: "database",
            uploadedBy: staff,
          },
          Buffer.from("%PDF-"),
          now,
        );
        await d.reviewRequests.create(
          {
            projectId: p.id,
            tokenHash: `${p.id}`.padEnd(64, "z"),
            expiresAt: new Date("2027-02-01T00:00:00Z"),
          },
          now,
        );
      }
      const signed = await d.projectDocuments.listForProject(pa.id);
      await d.projectDocuments.setStatus(signed[0]?.id ?? "", "draft", "sent", {});
      await d.projectDocuments.setStatus(signed[0]?.id ?? "", "sent", "signed", {
        signedAt: later,
        signedByName: "G",
        signedOn: "2027-01-13",
      });
      expect((await d.projects.listByClient(a.id)).map((p) => p.id)).toEqual([pa.id]);
      expect(await d.projectDocuments.removeForProject(pa.id)).toBe(1); // signed documents are erased too
      await d.reviewRequests.removeForProject(pa.id);
      expect(await d.projects.removeByClient(a.id)).toBe(1);
      expect(await d.clients.remove(a.id)).toBe(true);
      expect(await d.clients.remove(a.id)).toBe(false);
      expect(await d.clients.findById(a.id)).toBeNull();
      expect(await d.reviewRequests.findByHash(`${pa.id}`.padEnd(64, "z"))).toBeNull();
      expect(await d.projects.findById(pb.id)).not.toBeNull();
      expect(await d.projectDocuments.listForProject(pb.id)).toHaveLength(1);
      expect(await d.reviewRequests.findByHash(`${pb.id}`.padEnd(64, "z"))).not.toBeNull();
    });
  });

  describe("documents", () => {
    it("keeps bytes out of the record, returns them on request, and tracks status", async () => {
      const p = await newProject();
      const bytes = Buffer.from("%PDF-1.7 hello");
      const doc = await d.projectDocuments.create(
        {
          projectId: p.id,
          kind: "agreement",
          fileName: "A.pdf",
          format: "pdf",
          size: bytes.length,
          storage: "database",
          uploadedBy: staff,
        },
        bytes,
        now,
      );
      expect(JSON.stringify(doc)).not.toContain("hello");
      expect((await d.projectDocuments.bytes(doc.id))?.toString()).toBe("%PDF-1.7 hello");
      expect((await d.projectDocuments.listForProject(p.id))[0]).not.toHaveProperty("data");
      expect(await d.projectDocuments.hasSignedAgreement(p.id)).toBe(false);
      expect(await d.projectDocuments.setStatus(doc.id, "sent", "signed", {})).toBeNull(); // wrong `from`
      await d.projectDocuments.setStatus(doc.id, "draft", "sent", { sentAt: later });
      const signed = await d.projectDocuments.setStatus(doc.id, "sent", "signed", {
        signedAt: later,
        signedByName: "Grace M",
        signedOn: "2027-01-13",
      });
      expect(signed).toMatchObject({
        status: "signed",
        signedByName: "Grace M",
        signedOn: "2027-01-13",
      });
      expect(await d.projectDocuments.hasSignedAgreement(p.id)).toBe(true);
      expect(await d.projectDocuments.remove(doc.id)).toBe(false); // signed documents stay
      expect(await d.projectDocuments.findById(doc.id)).not.toBeNull();
    });

    it("removes an unsigned document", async () => {
      const p = await newProject();
      const doc = await d.projectDocuments.create(
        {
          projectId: p.id,
          kind: "proposal",
          fileName: "P.pdf",
          format: "pdf",
          size: 5,
          storage: "bucket",
          uploadedBy: staff,
        },
        undefined,
        now,
      );
      expect(await d.projectDocuments.bytes(doc.id)).toBeNull();
      expect(await d.projectDocuments.remove(doc.id)).toBe(true);
    });
  });

  describe("review links", () => {
    it("is consumed once even when answered at the same time, and not after it expires", async () => {
      const p = await newProject();
      await d.reviewRequests.create(
        { projectId: p.id, tokenHash: "h".repeat(64), expiresAt: new Date("2027-02-01T00:00:00Z") },
        now,
      );
      const results = await Promise.all(
        Array.from({ length: 6 }, () => d.reviewRequests.consume("h".repeat(64), later)),
      );
      expect(results.filter((r) => r !== null)).toHaveLength(1);
      await d.reviewRequests.create(
        { projectId: p.id, tokenHash: "e".repeat(64), expiresAt: new Date("2027-01-01T00:00:00Z") },
        now,
      );
      expect(await d.reviewRequests.consume("e".repeat(64), later)).toBeNull();
    });

    it("can be re-opened, and a newer request retires older unused links", async () => {
      const p = await newProject();
      const r = await d.reviewRequests.create(
        { projectId: p.id, tokenHash: "a".repeat(64), expiresAt: new Date("2027-02-01T00:00:00Z") },
        now,
      );
      const used = await d.reviewRequests.consume("a".repeat(64), later);
      await d.reviewRequests.release(r.id);
      expect((await d.reviewRequests.findByHash("a".repeat(64)))?.usedAt).toBeUndefined();
      expect(used).not.toBeNull();
      await d.reviewRequests.expireOpen(p.id, later);
      expect(await d.reviewRequests.consume("a".repeat(64), later)).toBeNull();
    });

    it("has a unique token index and a time-to-live index", async () => {
      const idx = await ReviewRequestModel.collection.indexes();
      expect(idx.some((i) => i.unique === true && "tokenHash" in i.key)).toBe(true);
      expect(idx.some((i) => i.expireAfterSeconds !== undefined && "expiresAt" in i.key)).toBe(
        true,
      );
    });
  });

  describe("leads", () => {
    const makeLead = async () => {
      const lead = await LeadModel.create({
        kind: "service_request",
        fullName: "Grace",
        email: "lead@example.rw",
        service: "Booking",
        message: "Please help us with this.",
        consent: { acceptedAt: now, privacyNoticeVersion: "2026-11" },
        retainUntil: new Date("2028-01-01T00:00:00Z"),
        createdAt: now,
      } as never);
      return String(lead._id);
    };

    it("records one decline when staff click together, and the reply is claimed once", async () => {
      const id = await makeLead();
      const [a, b] = await Promise.all([
        leads.decline(id, { reason: "Outside our skills", by: staff, at: later }),
        leads.decline(id, { reason: "Other words", by: other, at: later }),
      ]);
      expect([a, b].filter((x) => x !== null)).toHaveLength(1);
      const lead = await leads.findById(id);
      expect(lead?.status).toBe("closed");
      expect(lead?.beyondCompetence?.by).toBe(a?.beyondCompetence?.by ?? b?.beyondCompetence?.by);
      const claims = await Promise.all(
        Array.from({ length: 5 }, () => leads.claimReply(id, later)),
      );
      expect(claims.filter(Boolean)).toHaveLength(1);
    });

    it("will not decline a converted lead, and marks conversion", async () => {
      const id = await makeLead();
      const project = new mongoose.Types.ObjectId().toString();
      const converted = await leads.markConverted(id, project, later);
      expect(converted).toMatchObject({ status: "converted", projectId: project });
      expect(await leads.decline(id, { reason: "too late", by: staff, at: later })).toBeNull();
      expect(await leads.claimReply(id, later)).toBe(false); // nothing was declined
    });
  });

  describe("case studies", () => {
    const content = { title: "Clinic", sector: "Health", summary: "A summary of the work." };
    it("refuses a duplicate slug and a stale edit, and round-trips consent", async () => {
      const a = await d.caseStudies.create({ ...content, slug: "clinic", createdBy: staff }, now);
      await expect(
        d.caseStudies.create({ ...content, slug: "clinic", createdBy: staff }, now),
      ).rejects.toBeInstanceOf(DuplicateSlugError);
      const consent = {
        givenBy: "Grace",
        givenOn: "2027-01-10",
        method: "email",
        reference: "mail",
        allowsClientName: true,
        recordedBy: staff,
        recordedAt: later,
      } as const;
      const first = await d.caseStudies.update(a.id, 1, { result: "Faster", consent }, later);
      expect(first?.version).toBe(2);
      expect(await d.caseStudies.update(a.id, 1, { result: "Slower" }, later)).toBeNull(); // stale
      // Two edits at the same version at once: exactly one is applied.
      const [x, y] = await Promise.all([
        d.caseStudies.update(a.id, 2, { summary: "Summary one here." }, later),
        d.caseStudies.update(a.id, 2, { summary: "Summary two here." }, later),
      ]);
      expect([x, y].filter((r) => r !== null)).toHaveLength(1);
      const got = await d.caseStudies.findById(a.id);
      expect(got?.consent).toMatchObject({
        givenBy: "Grace",
        method: "email",
        allowsClientName: true,
        recordedBy: staff,
      });
      expect(got?.version).toBe(3);
    });

    it("clears an optional field when it is set to undefined", async () => {
      const a = await d.caseStudies.create({ ...content, slug: "clear-me", createdBy: staff }, now);
      const withResult = await d.caseStudies.update(a.id, 1, { result: "Done" }, later);
      const cleared = await d.caseStudies.update(
        a.id,
        withResult?.version ?? 0,
        { result: undefined },
        later,
      );
      expect(cleared?.result).toBeUndefined();
    });

    it("publishes, lists only published, unpublishes, and consent withdrawal unpublishes at once", async () => {
      const a = await d.caseStudies.create({ ...content, slug: "pub-one", createdBy: staff }, now);
      expect(await d.caseStudies.findPublishedBySlug("pub-one")).toBeNull();
      expect(await d.caseStudies.setStatus(a.id, "published", "draft", later)).toBeNull(); // wrong `from`
      const pub = await d.caseStudies.setStatus(a.id, "draft", "published", later);
      expect(pub?.publishedAt).toEqual(later);
      expect((await d.caseStudies.findPublishedBySlug("pub-one"))?.id).toBe(a.id);
      expect((await d.caseStudies.listPublished()).map((c) => c.slug)).toContain("pub-one");
      await d.caseStudies.update(a.id, pub?.version ?? 0, { result: "ok" }, later);
      await d.caseStudies.update(
        a.id,
        (pub?.version ?? 0) + 1,
        {
          consent: {
            givenBy: "G",
            givenOn: "2027-01-10",
            method: "written",
            allowsClientName: false,
            recordedBy: staff,
            recordedAt: later,
          },
        },
        later,
      );
      const w = await d.caseStudies.withdrawConsent(a.id, later);
      expect(w).toMatchObject({ status: "draft" });
      expect(w?.consent?.withdrawnAt).toEqual(later);
      expect(await d.caseStudies.findPublishedBySlug("pub-one")).toBeNull();
    });

    it("deletes drafts only", async () => {
      const a = await d.caseStudies.create({ ...content, slug: "del-me", createdBy: staff }, now);
      await d.caseStudies.setStatus(a.id, "draft", "published", later);
      expect(await d.caseStudies.remove(a.id)).toBe(false);
      await d.caseStudies.setStatus(a.id, "published", "draft", later);
      expect(await d.caseStudies.remove(a.id)).toBe(true);
    });
  });

  describe("organisations and memberships", () => {
    const org = () =>
      d.organisations.create(
        {
          name: "Hope",
          contactName: "Head",
          contactEmail: "h@hope.rw",
          courseSlugs: ["intro"],
          createdBy: staff,
        },
        now,
      );
    const row = (
      organisationId: string,
      email: string,
      hash: string,
      expiresAt = new Date("2027-03-01T00:00:00Z"),
    ) => ({ organisationId, email, tokenHash: hash, expiresAt });

    it("lists the organisations a user manages, active only", async () => {
      const o = await org();
      await d.organisations.update(o.id, { managerIds: [other] }, later);
      expect((await d.organisations.listManagedBy(other)).map((x) => x.id)).toContain(o.id);
      await d.organisations.update(o.id, { status: "archived" }, later);
      expect((await d.organisations.listManagedBy(other)).map((x) => x.id)).not.toContain(o.id);
    });

    it("skips an address that already has a live invitation, even when listed twice at once", async () => {
      const o = await org();
      const made = await d.members.createMany(
        [
          row(o.id, "a@hope.rw", "t1".padEnd(64, "x")),
          row(o.id, "a@hope.rw", "t2".padEnd(64, "x")),
          row(o.id, "b@hope.rw", "t3".padEnd(64, "x")),
        ],
        now,
      );
      expect(made.map((m) => m.email).sort()).toEqual(["a@hope.rw", "b@hope.rw"]);
      expect(
        await d.members.createMany([row(o.id, "a@hope.rw", "t4".padEnd(64, "x"))], now),
      ).toEqual([]);
    });

    it("allows a new invitation after the old one was withdrawn", async () => {
      const o = await org();
      const [m] = await d.members.createMany(
        [row(o.id, "again@hope.rw", "r1".padEnd(64, "x"))],
        now,
      );
      await d.members.revoke(m?.id ?? "", later);
      const again = await d.members.createMany(
        [row(o.id, "again@hope.rw", "r2".padEnd(64, "x"))],
        later,
      );
      expect(again).toHaveLength(1);
    });

    it("lets exactly one account accept an invitation, and not after expiry", async () => {
      const o = await org();
      await d.members.createMany([row(o.id, "race@hope.rw", "acc".padEnd(64, "x"))], now);
      const users = Array.from({ length: 5 }, () => new mongoose.Types.ObjectId().toString());
      const results = await Promise.all(
        users.map((u) => d.members.accept("acc".padEnd(64, "x"), u, true, later)),
      );
      expect(results.filter((r) => r !== null)).toHaveLength(1);
      await d.members.createMany(
        [row(o.id, "late@hope.rw", "old".padEnd(64, "x"), new Date("2027-01-01T00:00:00Z"))],
        now,
      );
      expect(await d.members.accept("old".padEnd(64, "x"), other, true, later)).toBeNull();
    });

    it("changes sharing and leaves only for the owner, and forgets a user", async () => {
      const o = await org();
      const user = new mongoose.Types.ObjectId().toString();
      await d.members.createMany([row(o.id, "own@hope.rw", "own".padEnd(64, "x"))], now);
      const joined = await d.members.accept("own".padEnd(64, "x"), user, true, later);
      expect(joined).toMatchObject({ status: "joined", shareProgress: true, userId: user });
      expect(await d.members.setSharing(joined?.id ?? "", other, false)).toBeNull();
      expect((await d.members.setSharing(joined?.id ?? "", user, false))?.shareProgress).toBe(
        false,
      );
      expect(await d.members.leave(joined?.id ?? "", other, later)).toBeNull();
      expect(await d.members.listForUser(user)).toHaveLength(1);
      expect(await d.members.forgetUser(user)).toBe(1);
      expect(await d.members.listForUser(user)).toEqual([]);
    });

    it("reissues only a pending invitation", async () => {
      const o = await org();
      const [m] = await d.members.createMany([row(o.id, "re@hope.rw", "re1".padEnd(64, "x"))], now);
      expect(
        (
          await d.members.reissue(
            m?.id ?? "",
            "re2".padEnd(64, "x"),
            new Date("2027-04-01T00:00:00Z"),
          )
        )?.tokenHash,
      ).toBe("re2".padEnd(64, "x"));
      expect(await d.members.findByHash("re1".padEnd(64, "x"))).toBeNull();
      await d.members.revoke(m?.id ?? "", later);
      expect(await d.members.reissue(m?.id ?? "", "re3".padEnd(64, "x"), later)).toBeNull();
    });

    it("has the partial unique index and the partial time-to-live index", async () => {
      const idx = await MembershipModel.collection.indexes();
      const unique = idx.find((i) => i.unique === true && "email" in i.key);
      expect(unique?.partialFilterExpression).toBeDefined();
      const ttl = idx.find((i) => i.expireAfterSeconds !== undefined);
      expect(ttl?.partialFilterExpression).toEqual({ status: "invited" });
    });
  });
});
