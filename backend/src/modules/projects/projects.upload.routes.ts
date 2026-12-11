import express, { Router } from "express";
import { z } from "zod";
import type { RequestHandler } from "express";
import { AppError } from "../../core/errors.js";
import type { AuditLog } from "../audit/audit.js";
import { getRequestId } from "../../core/errors.js";
import { ipPrefix } from "../../core/security/tokens.js";
import { createStaffGuards } from "../admin/admin.context.js";
import type { AdminDeps } from "../admin/admin.context.js";
import { authLocals } from "../auth/auth.middleware.js";
import { documentDto } from "./projects.dto.js";
import { DOCUMENT_CONTENT_TYPES } from "./projects.rules.js";
import { documentUploadQuery } from "./projects.schema.js";
import type { ProjectService } from "./projects.service.js";
import { contextOf } from "../auth/auth.middleware.js";

interface Deps {
  admin: Pick<AdminDeps, "auth" | "cookie" | "now">;
  projects: ProjectService;
  audit: AuditLog;
  maxBytes: number;
  limiter: RequestHandler;
}

/**
 * Upload of a proposal or agreement: `PUT /api/v1/admin/project-files/:projectId?kind=...&name=...`, body = the file.
 * Mounted BEFORE the JSON-only parser (the body is the file itself). A signed-in staff member with a fresh second
 * factor and `projects:manage` is required first, so an anonymous or cross-site request never gets its body read.
 */
export function createProjectUploadRouter({
  admin,
  projects,
  audit,
  maxBytes,
  limiter,
}: Deps): Router {
  const router = Router();
  const guards = createStaffGuards(admin);
  router.put(
    "/:projectId",
    limiter,
    ...guards.with("projects:manage"),
    express.raw({ type: Object.values(DOCUMENT_CONTENT_TYPES), limit: maxBytes }),
    async (req, res) => {
      const { user } = authLocals(res);
      const query = documentUploadQuery.parse(req.query);
      const raw: unknown = req.body;
      if (!Buffer.isBuffer(raw))
        throw new AppError(415, "UNSUPPORTED_FILE", "Upload a PDF or a Word (.docx) file.");
      const bytes = Buffer.from(raw); // a copy: from here on, never the request's own object
      const document = await projects.uploadDocument(
        z.string().trim().min(1).max(40).parse(req.params["projectId"]),
        {
          kind: query.kind,
          bytes,
          contentType: req.get("content-type") ?? "",
          fileName: query.name,
        },
        user.id,
      );
      await audit.append({
        at: admin.now(),
        actorId: user.id,
        action: "admin.project.document",
        requestId: getRequestId(res),
        ipPrefix: ipPrefix(contextOf(req, getRequestId(res)).ip),
        outcome: "success",
        meta: {
          targetType: "project",
          targetId: document.projectId,
          detail: `${document.kind} uploaded`,
        },
      });
      res.status(201).json({ document: documentDto(document) });
    },
  );
  return router;
}
