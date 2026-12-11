import { randomUUID } from "node:crypto";
import { paginate } from "../core/page.js";
import type {
  Client,
  ClientRepository,
  Project,
  ProjectDocument,
  ProjectDocumentRepository,
  ProjectRepository,
  ReviewRequest,
  ReviewRequestRepository,
  Stage,
} from "../modules/projects/projects.types.js";
import { STAGES } from "../modules/projects/projects.types.js";

export function memoryClients(): ClientRepository & { all: Map<string, Client> } {
  const all = new Map<string, Client>();
  return {
    all,
    create(input, now) {
      const client: Client = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      all.set(client.id, client);
      return Promise.resolve(client);
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    findByEmail(email) {
      const e = email.trim().toLowerCase();
      return Promise.resolve([...all.values()].find((c) => c.email === e) ?? null);
    },
    findMany: (ids) =>
      Promise.resolve(ids.flatMap((id) => (all.has(id) ? [all.get(id) as Client] : []))),
    remove: (id) => Promise.resolve(all.delete(id)),
  };
}

export function memoryProjects(): ProjectRepository & { all: Map<string, Project> } {
  const all = new Map<string, Project>();
  return {
    all,
    createFromLead(input, now) {
      const existing = [...all.values()].find((p) => p.sourceLeadId === input.sourceLeadId);
      if (existing) return Promise.resolve({ project: existing, created: false });
      const project: Project = {
        id: randomUUID(),
        clientId: input.clientId,
        title: input.title,
        stage: "intake",
        status: "active",
        sourceLeadId: input.sourceLeadId,
        intake: input.intake,
        scope: { included: [], excluded: [] },
        estimate: {},
        pricing: {},
        memberIds: [],
        internPlacementIds: [],
        milestones: [],
        notes: [],
        stageHistory: [],
        version: 1,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
      };
      all.set(project.id, project);
      return Promise.resolve({ project, created: true });
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    findBySourceLead: (leadId) =>
      Promise.resolve([...all.values()].find((p) => p.sourceLeadId === leadId) ?? null),
    list(q) {
      const needle = q.q?.trim().toLowerCase();
      const rows = [...all.values()]
        .filter((p) => q.stage === undefined || p.stage === q.stage)
        .filter((p) => q.status === undefined || p.status === q.status)
        .filter((p) => q.clientId === undefined || p.clientId === q.clientId)
        .filter((p) => q.ownerId === undefined || p.ownerId === q.ownerId)
        .filter((p) => !needle || p.title.toLowerCase().includes(needle))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
      return Promise.resolve(paginate(rows, q));
    },
    countByStage() {
      const out = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
      for (const p of all.values()) out[p.stage] += 1;
      return Promise.resolve(out);
    },
    edit(id, version, edit, now) {
      const p = all.get(id);
      if (p?.version !== version) return Promise.resolve(null);
      if (edit.title !== undefined) p.title = edit.title;
      if (edit.status !== undefined) p.status = edit.status;
      if (edit.scope !== undefined) p.scope = edit.scope;
      if (edit.estimate !== undefined) p.estimate = edit.estimate;
      if (edit.pricing !== undefined) p.pricing = edit.pricing;
      if (edit.ownerId !== undefined) p.ownerId = edit.ownerId ?? undefined;
      if (edit.memberIds !== undefined) p.memberIds = edit.memberIds;
      if (edit.internPlacementIds !== undefined) p.internPlacementIds = edit.internPlacementIds;
      if (edit.organisationId !== undefined) p.organisationId = edit.organisationId ?? undefined;
      if (edit.milestones !== undefined) p.milestones = edit.milestones;
      p.version += 1;
      p.updatedAt = now;
      return Promise.resolve(p);
    },
    moveStage(id, from, change, patch) {
      const p = all.get(id);
      if (p?.stage !== from) return Promise.resolve(null);
      p.stage = change.to;
      p.stageHistory.push(change);
      if (patch.closedReason !== undefined) {
        p.closedReason = patch.closedReason;
        p.closedAt = change.at;
      }
      if (patch.handoverAt !== undefined) p.handoverAt = patch.handoverAt;
      p.version += 1;
      p.updatedAt = change.at;
      return Promise.resolve(p);
    },
    addNote(id, note, now) {
      const p = all.get(id);
      if (!p) return Promise.resolve(null);
      p.notes.push(note);
      p.updatedAt = now;
      return Promise.resolve(p);
    },
    setReview(id, review, now) {
      const p = all.get(id);
      if (!p || p.review !== undefined) return Promise.resolve(null);
      p.review = review;
      p.updatedAt = now;
      return Promise.resolve(p);
    },
    claimReviewReminder(id, now) {
      const p = all.get(id);
      if (!p || p.reviewReminderAt !== undefined) return Promise.resolve(false);
      p.reviewReminderAt = now;
      return Promise.resolve(true);
    },
    listByClient: (clientId) =>
      Promise.resolve([...all.values()].filter((p) => p.clientId === clientId)),
    removeByClient(clientId) {
      let n = 0;
      for (const [id, p] of all) if (p.clientId === clientId) n += all.delete(id) ? 1 : 0;
      return Promise.resolve(n);
    },
    dueForReviewReminder(before, limit) {
      return Promise.resolve(
        [...all.values()]
          .filter(
            (p) =>
              (p.stage === "handover" || p.stage === "support") &&
              p.status === "active" &&
              p.handoverAt !== undefined &&
              p.handoverAt <= before &&
              p.review === undefined &&
              p.reviewReminderAt === undefined,
          )
          .slice(0, limit),
      );
    },
  };
}

export function memoryProjectDocuments(): ProjectDocumentRepository & {
  all: Map<string, ProjectDocument>;
} {
  const all = new Map<string, ProjectDocument>();
  const data = new Map<string, Buffer>();
  return {
    all,
    create(input, bytes, now) {
      const doc: ProjectDocument = { ...input, id: randomUUID(), status: "draft", createdAt: now };
      all.set(doc.id, doc);
      if (bytes !== undefined) data.set(doc.id, bytes);
      return Promise.resolve(doc);
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    listForProject: (projectId) =>
      Promise.resolve([...all.values()].filter((d) => d.projectId === projectId)),
    bytes: (id) => Promise.resolve(data.get(id) ?? null),
    setStatus(id, from, to, patch) {
      const d = all.get(id);
      if (d?.status !== from) return Promise.resolve(null);
      d.status = to;
      if (patch.sentAt) d.sentAt = patch.sentAt;
      if (patch.signedAt) d.signedAt = patch.signedAt;
      if (patch.signedByName) d.signedByName = patch.signedByName;
      if (patch.signedOn) d.signedOn = patch.signedOn;
      return Promise.resolve(d);
    },
    remove(id) {
      const d = all.get(id);
      if (!d || d.status === "signed") return Promise.resolve(false);
      data.delete(id);
      return Promise.resolve(all.delete(id));
    },
    removeForProject(projectId) {
      let n = 0;
      for (const [id, d] of all)
        if (d.projectId === projectId) {
          data.delete(id);
          n += all.delete(id) ? 1 : 0;
        }
      return Promise.resolve(n);
    },
    hasSignedAgreement: (projectId) =>
      Promise.resolve(
        [...all.values()].some(
          (d) => d.projectId === projectId && d.kind === "agreement" && d.status === "signed",
        ),
      ),
  };
}

export function memoryReviewRequests(): ReviewRequestRepository & {
  all: Map<string, ReviewRequest>;
} {
  const all = new Map<string, ReviewRequest>();
  return {
    all,
    create(input, now) {
      const r: ReviewRequest = { ...input, id: randomUUID(), createdAt: now };
      all.set(r.id, r);
      return Promise.resolve(r);
    },
    expireOpen(projectId, now) {
      for (const r of all.values())
        if (r.projectId === projectId && r.usedAt === undefined) r.expiresAt = now;
      return Promise.resolve();
    },
    findByHash: (h) => Promise.resolve([...all.values()].find((r) => r.tokenHash === h) ?? null),
    consume(h, now) {
      const r = [...all.values()].find((x) => x.tokenHash === h);
      if (!r || r.usedAt !== undefined || r.expiresAt <= now) return Promise.resolve(null);
      r.usedAt = now;
      return Promise.resolve(r);
    },
    release(id) {
      const r = all.get(id);
      if (r) delete r.usedAt;
      return Promise.resolve();
    },
    removeForProject(projectId) {
      for (const [id, r] of all) if (r.projectId === projectId) all.delete(id);
      return Promise.resolve();
    },
  };
}
