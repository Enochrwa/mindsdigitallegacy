import express, { Router } from "express";
import type { RequestHandler } from "express";
import { AppError, getRequestId } from "../../core/errors.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditLog } from "../audit/audit.js";
import { authLocals, requireAuth } from "../auth/auth.middleware.js";
import type { AuthService } from "../auth/auth.service.js";
import { AVATAR_MAX_BYTES, AVATAR_TYPES, sniffImage } from "./avatar.js";
import type { AvatarRepository } from "./avatar.js";
import type { UserRepository } from "./users.repository.js";

interface Deps {
  auth: AuthService;
  users: UserRepository;
  avatars: AvatarRepository;
  audit: AuditLog;
  cookie: SessionCookieConfig;
  limiter: RequestHandler;
  now: () => Date;
}

/**
 * Photo upload. Mounted BEFORE the JSON-only parser because the body is the image itself. Authentication and
 * the CSRF header are checked first, so an anonymous or cross-site request never gets its body read.
 */
export function createAvatarRouter({
  auth,
  users,
  avatars,
  audit,
  cookie,
  limiter,
  now,
}: Deps): Router {
  const router = Router();
  router.use(limiter, requireAuth(auth, cookie));

  const log = (
    res: Parameters<typeof getRequestId>[0],
    ip: string | undefined,
    actorId: string,
    action: "user.avatar.update" | "user.avatar.remove",
  ) =>
    audit.append({
      at: now(),
      actorId,
      action,
      requestId: getRequestId(res),
      ipPrefix: ipPrefix(ip),
      outcome: "success",
    });

  router.put(
    "/",
    express.raw({ type: [...AVATAR_TYPES], limit: AVATAR_MAX_BYTES }),
    async (req, res) => {
      const { user } = authLocals(res);
      const raw: unknown = req.body;
      // From here on only a copy of the validated bytes is used, never the request's own object.
      const body = Buffer.isBuffer(raw) ? Buffer.from(raw) : null;
      if (body === null || body.length === 0) {
        throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Send a PNG, JPEG or WebP image.");
      }
      // Trust the bytes, not the header: the file must really be the type it says.
      const real = sniffImage(body);
      if (real === null || real !== req.get("content-type")?.split(";")[0]?.trim()) {
        throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Send a PNG, JPEG or WebP image.");
      }
      const at = now();
      await avatars.put(user.id, { contentType: real, data: body, updatedAt: at });
      await users.setAvatar(user.id, { contentType: real, updatedAt: at });
      await log(res, req.ip, user.id, "user.avatar.update");
      res.json({ avatarVersion: at.getTime() });
    },
  );

  router.delete("/", async (req, res) => {
    const { user } = authLocals(res);
    await avatars.remove(user.id);
    await users.setAvatar(user.id, undefined);
    await log(res, req.ip, user.id, "user.avatar.remove");
    res.status(204).end();
  });

  return router;
}
