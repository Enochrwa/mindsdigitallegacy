import { randomUUID } from "node:crypto";
import { AppError, notFound } from "../../core/errors.js";
import { generateToken, hashToken } from "../../core/security/tokens.js";
import type { ObjectStore } from "../../core/storage/objectStore.js";
import type { AuditLog } from "../audit/audit.js";
import type { Mailer } from "../auth/mailer.js";
import { isStaff } from "../auth/permissions.js";
import type { CaseStudyRepository } from "../casestudies/casestudies.types.js";
import type { LeadAdminRepository } from "../leads/leads.admin.js";
import type { UserRepository } from "../users/users.repository.js";
import {
  DOCUMENT_CONTENT_TYPES,
  STAGE_PROBLEM_TEXT,
  canMoveDocument,
  milestoneProblem,
  reviewReminderCutoff,
  safeFileName,
  sniffDocument,
  stageProblem,
} from "./projects.rules.js";
import type {
  Client,
  ClientRepository,
  ClosedReason,
  DocumentKind,
  DocumentStatus,
  NoteKind,
  Project,
  ProjectDocument,
  ProjectDocumentRepository,
  ProjectEdit,
  ProjectListQuery,
  ProjectRepository,
  ReviewRequestRepository,
  Stage,
} from "./projects.types.js";

export interface ProjectsConfig {
  documentMaxBytes: number;
  reviewReminderDays: number;
  reviewLinkDays: number;
}

export interface ProjectsDeps {
  clients: ClientRepository;
  projects: ProjectRepository;
  documents: ProjectDocumentRepository;
  reviews: ReviewRequestRepository;
  /** Read only here: erasing a client must not leave their work on the public site. */
  caseStudies: CaseStudyRepository;
  leads: LeadAdminRepository;
  users: UserRepository;
  mailer: Mailer;
  audit: AuditLog;
  /** Private bucket for proposals and agreements. Without it the bytes are kept in the database instead. */
  store?: ObjectStore | undefined;
  config: ProjectsConfig;
  now: () => Date;
}

const MAX_DOCUMENTS_PER_PROJECT = 20;
const MAX_NOTES_PER_PROJECT = 200;
const REMINDER_BATCH = 100;

const bad = (message: string, code = "VALIDATION_ERROR"): AppError =>
  new AppError(400, code, message);

export type ProjectService = ReturnType<typeof createProjectService>;

export function createProjectService(deps: ProjectsDeps) {
  const {
    clients,
    projects,
    documents,
    reviews,
    caseStudies,
    leads,
    users,
    mailer,
    audit,
    store,
    config,
  } = deps;

  async function mustFind(id: string): Promise<Project> {
    const project = await projects.findById(id);
    if (project === null) throw notFound();
    return project;
  }

  async function assertStaff(ids: readonly string[]): Promise<void> {
    for (const id of new Set(ids)) {
      const user = await users.findById(id);
      if (user === null || !isStaff(user.roles))
        throw bad("People on a project must be staff members.");
    }
  }

  const system = (
    action: "project.review.submit" | "project.review.reminder",
    detail: string,
    targetId?: string,
  ) =>
    audit.append({
      at: deps.now(),
      action,
      requestId: "system",
      ipPrefix: "system",
      outcome: "success",
      meta: { targetType: "project", ...(targetId === undefined ? {} : { targetId }), detail },
    });

  const documentKey = (projectId: string, documentId: string): string =>
    `projects/${projectId}/${documentId}`;

  return {
    /* ----- B1: lead to client and project ----- */

    /**
     * Turns a service request into a client and a project. Repeating it returns the same project: the project
     * store refuses a second project for one lead, and a client already known by email is reused, not copied.
     */
    async convertLead(
      leadId: string,
      actorId: string,
    ): Promise<{ project: Project; client: Client; created: boolean }> {
      const lead = await leads.findById(leadId);
      if (lead === null) throw notFound();
      const existing = await projects.findBySourceLead(leadId);
      if (existing !== null) {
        const client = await clients.findById(existing.clientId);
        if (client === null) throw notFound();
        return { project: existing, client, created: false };
      }
      if (lead.kind !== "service_request")
        throw bad("Only service requests become projects.", "NOT_A_SERVICE_REQUEST");
      if (lead.status === "spam" || lead.beyondCompetence !== undefined)
        throw new AppError(
          409,
          "LEAD_CLOSED",
          "This request was closed and cannot become a project.",
        );

      const now = deps.now();
      const client =
        (await clients.findByEmail(lead.email)) ??
        (await clients.create(
          {
            name: lead.organization?.trim() || lead.fullName,
            contactName: lead.fullName,
            email: lead.email,
            phone: lead.phone,
            sector: lead.sector,
            sourceLeadId: leadId,
            createdBy: actorId,
          },
          now,
        ));
      const result = await projects.createFromLead(
        {
          clientId: client.id,
          title: lead.service?.trim() || "New project",
          sourceLeadId: leadId,
          intake: {
            service: lead.service ?? "Not stated",
            sector: lead.sector,
            currentProcess: lead.currentProcess,
            budgetBand: lead.budgetBand,
            timeline: lead.timeline,
            message: lead.message ?? "",
          },
          createdBy: actorId,
        },
        now,
      );
      await leads.markConverted(leadId, result.project.id, now);
      const owner =
        result.project.clientId === client.id
          ? client
          : await clients.findById(result.project.clientId);
      return { project: result.project, client: owner ?? client, created: result.created };
    },

    /**
     * Erases a client and everything held about them: their projects, notes, documents (including the files in
     * the bucket), review links and answers. For a person's request to delete their data. Refused while a
     * published case study is linked to one of their projects, so their work is never left on the public site.
     */
    async eraseClient(clientId: string): Promise<{ projects: number; documents: number }> {
      const client = await clients.findById(clientId);
      if (client === null) throw notFound();
      const theirs = await projects.listByClient(clientId);
      const ids = new Set(theirs.map((p) => p.id));
      const live = (await caseStudies.listPublished()).filter(
        (c) => c.projectId !== undefined && ids.has(c.projectId),
      );
      if (live.length > 0)
        throw new AppError(
          409,
          "CASE_STUDY_PUBLISHED",
          "A published case study uses this client's work. Unpublish it first.",
        );
      let removedDocs = 0;
      for (const project of theirs) {
        for (const doc of await documents.listForProject(project.id))
          if (doc.storage === "bucket" && store !== undefined)
            await store.delete(documentKey(project.id, doc.id)).catch(() => undefined);
        removedDocs += await documents.removeForProject(project.id);
        await reviews.removeForProject(project.id);
      }
      await projects.removeByClient(clientId);
      await clients.remove(clientId);
      return { projects: theirs.length, documents: removedDocs };
    },

    /* ----- B2: the project record ----- */

    async list(query: ProjectListQuery) {
      const page = await projects.list(query);
      const found = await clients.findMany([...new Set(page.items.map((p) => p.clientId))]);
      return {
        page,
        clients: new Map(found.map((c) => [c.id, c])),
        counts: await projects.countByStage(),
      };
    },

    async get(id: string) {
      const project = await mustFind(id);
      const client = await clients.findById(project.clientId);
      const docs = await documents.listForProject(id);
      return { project, client, documents: docs };
    },

    /** Staff edit of the record. The caller sends the version it loaded; a stale form is refused. */
    async edit(id: string, version: number, edit: ProjectEdit): Promise<Project> {
      const current = await mustFind(id);
      if (current.stage === "closed" && edit.status !== undefined)
        throw bad("A closed project's status cannot change.", "PROJECT_CLOSED");
      const quoted =
        edit.pricing === undefined ? current.pricing.quotedPriceRwf : edit.pricing.quotedPriceRwf;
      const milestones = edit.milestones ?? current.milestones;
      const problem = milestoneProblem(milestones, quoted);
      if (problem !== null) throw bad(problem, "MILESTONES_EXCEED_PRICE");
      if (edit.ownerId) await assertStaff([edit.ownerId]);
      if (edit.memberIds) await assertStaff(edit.memberIds);
      if (new Set(milestones.map((m) => m.id)).size !== milestones.length)
        throw bad("Milestone ids must be unique.");
      const updated = await projects.edit(id, version, edit, deps.now());
      if (updated === null) {
        const still = await projects.findById(id);
        if (still === null) throw notFound();
        throw new AppError(
          409,
          "STALE_VERSION",
          "Someone else changed this project. Reload it and try again.",
        );
      }
      return updated;
    },

    async moveStage(
      id: string,
      to: Stage,
      actorId: string,
      options: { closedReason?: ClosedReason | undefined; reason?: string | undefined },
    ): Promise<Project> {
      const project = await mustFind(id);
      const ctx = { hasSignedAgreement: await documents.hasSignedAgreement(id) };
      const problem = stageProblem(project, to, options.closedReason, ctx);
      if (problem !== null) throw new AppError(409, problem, STAGE_PROBLEM_TEXT[problem]);
      const now = deps.now();
      const moved = await projects.moveStage(
        id,
        project.stage,
        { from: project.stage, to, by: actorId, at: now, reason: options.reason },
        {
          ...(to === "closed" && options.closedReason
            ? { closedReason: options.closedReason }
            : {}),
          ...(to === "handover" ? { handoverAt: now } : {}),
        },
      );
      if (moved === null)
        throw new AppError(
          409,
          "STALE_STAGE",
          "The project moved while you were working. Reload it.",
        );
      return moved;
    },

    async addNote(id: string, kind: NoteKind, text: string, actorId: string): Promise<Project> {
      const project = await mustFind(id);
      if (project.notes.length >= MAX_NOTES_PER_PROJECT)
        throw bad("This project has too many notes.", "TOO_MANY_NOTES");
      const now = deps.now();
      const updated = await projects.addNote(
        id,
        { id: randomUUID(), kind, text, by: actorId, at: now },
        now,
      );
      if (updated === null) throw notFound();
      return updated;
    },

    /* ----- B3: proposals and agreements ----- */

    async uploadDocument(
      projectId: string,
      input: { kind: DocumentKind; bytes: Buffer; contentType: string; fileName: string },
      actorId: string,
    ): Promise<ProjectDocument> {
      const project = await mustFind(projectId);
      if (project.stage === "closed") throw bad("This project is closed.", "PROJECT_CLOSED");
      if (input.bytes.length === 0) throw bad("The file is empty.", "EMPTY_FILE");
      if (input.bytes.length > config.documentMaxBytes)
        throw new AppError(
          413,
          "FILE_TOO_LARGE",
          `The file is larger than ${String(Math.floor(config.documentMaxBytes / (1024 * 1024)))} MB.`,
        );
      const format = sniffDocument(input.bytes, input.contentType);
      if (format === null) throw bad("Upload a PDF or a Word (.docx) file.", "UNSUPPORTED_FILE");
      if ((await documents.listForProject(projectId)).length >= MAX_DOCUMENTS_PER_PROJECT)
        throw bad("This project has too many documents.", "TOO_MANY_DOCUMENTS");

      const fileName = safeFileName(input.fileName, format);
      const now = deps.now();
      const base = {
        projectId,
        kind: input.kind,
        fileName,
        format,
        size: input.bytes.length,
        uploadedBy: actorId,
      };
      if (store === undefined)
        return documents.create({ ...base, storage: "database" }, input.bytes, now);
      const doc = await documents.create({ ...base, storage: "bucket" }, undefined, now);
      try {
        await store.put(
          documentKey(projectId, doc.id),
          input.bytes,
          DOCUMENT_CONTENT_TYPES[format],
        );
      } catch (err) {
        await documents.remove(doc.id); // no record without a file
        throw err;
      }
      return doc;
    },

    async setDocumentStatus(
      projectId: string,
      documentId: string,
      to: DocumentStatus,
      signed: { signedByName?: string | undefined; signedOn?: string | undefined },
    ): Promise<ProjectDocument> {
      const doc = await documents.findById(documentId);
      if (doc?.projectId !== projectId) throw notFound();
      if (!canMoveDocument(doc.status, to))
        throw new AppError(409, "DOCUMENT_STATUS", `A ${doc.status} document cannot become ${to}.`);
      const now = deps.now();
      if (to === "signed") {
        if (!signed.signedByName || !signed.signedOn)
          throw bad("Say who signed and the date on the signed copy.", "SIGNATURE_DETAILS");
        if (new Date(`${signed.signedOn}T00:00:00Z`).getTime() > now.getTime() + 24 * 3600_000)
          throw bad("The signing date cannot be in the future.", "SIGNATURE_DETAILS");
      }
      const updated = await documents.setStatus(documentId, doc.status, to, {
        ...(to === "sent" ? { sentAt: now } : {}),
        ...(to === "signed"
          ? {
              signedAt: now,
              signedByName: signed.signedByName ?? "",
              signedOn: signed.signedOn ?? "",
            }
          : {}),
      });
      if (updated === null)
        throw new AppError(409, "DOCUMENT_STATUS", "The document changed meanwhile. Reload it.");
      return updated;
    },

    async removeDocument(projectId: string, documentId: string): Promise<void> {
      const doc = await documents.findById(documentId);
      if (doc?.projectId !== projectId) throw notFound();
      if (doc.status === "signed")
        throw new AppError(409, "DOCUMENT_SIGNED", "A signed document is kept as the record.");
      if (!(await documents.remove(documentId))) throw notFound();
      if (doc.storage === "bucket" && store !== undefined)
        await store.delete(documentKey(projectId, documentId)).catch(() => undefined);
    },

    async downloadDocument(
      projectId: string,
      documentId: string,
    ): Promise<{ bytes: Buffer; fileName: string; contentType: string }> {
      const doc = await documents.findById(documentId);
      if (doc?.projectId !== projectId) throw notFound();
      const bytes =
        doc.storage === "bucket"
          ? await (store?.get(documentKey(projectId, documentId)) ?? Promise.resolve(null))
          : await documents.bytes(documentId);
      if (bytes === null) throw notFound();
      return { bytes, fileName: doc.fileName, contentType: DOCUMENT_CONTENT_TYPES[doc.format] };
    },

    /* ----- B6: after delivery ----- */

    /** Emails the client a one-time link. Earlier unused links stop working, so only the newest is valid. */
    async requestReview(projectId: string): Promise<{ sent: true }> {
      const project = await mustFind(projectId);
      if (project.stage !== "handover" && project.stage !== "support" && project.stage !== "closed")
        throw bad("Ask for a review after the project has been handed over.", "NOT_HANDED_OVER");
      if (project.review !== undefined)
        throw new AppError(409, "REVIEW_DONE", "The client already answered.");
      const client = await clients.findById(project.clientId);
      if (client === null) throw notFound();
      const now = deps.now();
      const token = generateToken();
      await reviews.expireOpen(projectId, now);
      await reviews.create(
        {
          projectId,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + config.reviewLinkDays * 24 * 3600_000),
        },
        now,
      );
      await mailer.sendDelivery(client.email, client.contactName, "satisfaction_request", {
        subject: project.title,
        path: `/review/${token}`,
      });
      return { sent: true };
    },

    /** Public: what the client sees before answering. Unknown, used and expired links look the same. */
    async previewReview(token: string): Promise<{ projectTitle: string }> {
      const request = await reviews.findByHash(hashToken(token));
      const now = deps.now();
      if (request === null || request.usedAt !== undefined || request.expiresAt <= now)
        throw notFound();
      const project = await projects.findById(request.projectId);
      if (project === null || project.review !== undefined) throw notFound();
      return { projectTitle: project.title };
    },

    async submitReview(
      token: string,
      input: { rating: number; comment?: string | undefined; wouldRecommend?: boolean | undefined },
    ): Promise<void> {
      const now = deps.now();
      const request = await reviews.consume(hashToken(token), now);
      if (request === null) throw notFound();
      const stored = await projects
        .setReview(
          request.projectId,
          {
            rating: input.rating,
            comment: input.comment,
            wouldRecommend: input.wouldRecommend,
            submittedAt: now,
          },
          now,
        )
        .catch(async (err: unknown) => {
          await reviews.release(request.id);
          throw err;
        });
      if (stored === null) throw notFound(); // already answered through another link
      await system("project.review.submit", `rating ${String(input.rating)}`, request.projectId);
    },

    /**
     * Housekeeping: reminds the project owner once, `reviewReminderDays` after handover, to ask the client how it
     * went. Each project is claimed atomically, so running this twice sends one reminder.
     */
    async runReminders(): Promise<{ reminded: number; skipped: number }> {
      const now = deps.now();
      const due = await projects.dueForReviewReminder(
        reviewReminderCutoff(now, config.reviewReminderDays),
        REMINDER_BATCH,
      );
      let reminded = 0;
      let skipped = 0;
      for (const project of due) {
        if (!(await projects.claimReviewReminder(project.id, now))) continue;
        const owner = project.ownerId === undefined ? null : await users.findById(project.ownerId);
        if (owner === null) {
          skipped += 1; // no owner to remind; the project page still shows the review is open
          continue;
        }
        await mailer
          .sendDelivery(owner.email, owner.displayName, "review_due", {
            subject: project.title,
            path: `/admin/projects/${project.id}`,
          })
          .catch(() => undefined);
        reminded += 1;
      }
      if (reminded > 0 || skipped > 0)
        await system(
          "project.review.reminder",
          `reminded ${String(reminded)}, no owner ${String(skipped)}`,
        );
      return { reminded, skipped };
    },
  };
}
