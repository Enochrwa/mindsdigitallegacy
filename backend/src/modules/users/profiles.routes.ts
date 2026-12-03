import { Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { notFound } from "../../core/errors.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { optionalAuth } from "../auth/auth.middleware.js";
import type { AuthService } from "../auth/auth.service.js";
import type { SessionRepository } from "../sessions/sessions.types.js";
import type { AvatarRepository } from "./avatar.js";
import { username as usernameRule } from "./profile.rules.js";
import type { UserRepository } from "./users.repository.js";
import { isActive } from "./users.types.js";
import type { User } from "./users.types.js";

const ONLINE_WITHIN_MS = 5 * 60_000;

/** Whether `viewer` (null when signed out) may see `owner`'s profile at all. Private means only the owner. */
export function canViewProfile(owner: User, viewer: User | null): boolean {
  if (viewer?.id === owner.id) return true;
  if (owner.username === undefined || !isActive(owner) || owner.deactivatedAt !== undefined)
    return false;
  switch (owner.privacy.visibility) {
    case "public":
      return true;
    case "members":
      return viewer !== null && isActive(viewer);
    case "private":
      return false;
  }
}

/**
 * What another person is allowed to see. Name, username and country are the profile's face; everything else is
 * included only when the owner chose to show it. Email and phone default to hidden. Nothing here can carry a
 * role, an age group, consent records or any security detail.
 */
export function publicProfileOf(owner: User, viewer: User | null, online: boolean) {
  const own = viewer?.id === owner.id;
  const show = (field: keyof User["privacy"]["show"]): boolean => own || owner.privacy.show[field];
  return {
    username: owner.username ?? null,
    displayName: owner.displayName,
    country: owner.country ?? null,
    categories: owner.categories,
    bio: show("bio") ? (owner.bio ?? null) : null,
    organization: show("organization") ? (owner.organization ?? null) : null,
    city: show("city") ? (owner.city ?? null) : null,
    skills: show("skills") ? owner.skills : [],
    interests: show("interests") ? owner.interests : [],
    email: show("email") ? owner.email : null,
    phone: show("phone") ? (owner.phone ?? null) : null,
    avatarVersion: owner.avatar === undefined ? null : owner.avatar.updatedAt.getTime(),
    online: owner.privacy.showOnlineStatus ? online : null,
  };
}

interface Deps {
  auth: AuthService;
  users: UserRepository;
  sessions: SessionRepository;
  avatars: AvatarRepository;
  cookie: SessionCookieConfig;
  searchLimiter: RequestHandler;
  now: () => Date;
}

/** Member profiles and member search: `GET /profiles/:username`, `GET /profiles?q=`, and the photo. */
export function createProfilesRouter({
  auth,
  users,
  sessions,
  avatars,
  cookie,
  searchLimiter,
  now,
}: Deps): Router {
  const router = Router();
  router.use(optionalAuth(auth)(cookie));
  const viewerOf = (res: { locals: Record<string, unknown> }): User | null =>
    (res.locals["user"] as User | undefined) ?? null;

  const isOnline = async (owner: User): Promise<boolean> => {
    if (!owner.privacy.showOnlineStatus) return false;
    const rows = await sessions.listActiveForUser(owner.id, now());
    return rows.some((s) => now().getTime() - s.lastUsedAt.getTime() < ONLINE_WITHIN_MS);
  };

  router.get("/", searchLimiter, async (req, res) => {
    const q = z.string().trim().min(2).max(40).safeParse(req.query["q"]);
    if (!q.success) {
      res.json({ profiles: [] });
      return;
    }
    const viewer = viewerOf(res);
    const found = await users.searchProfiles(q.data, 20);
    res.json({
      profiles: found
        .filter((u) => canViewProfile(u, viewer))
        .map((u) => publicProfileOf(u, viewer, false)),
    });
  });

  const lookup = async (raw: unknown, viewer: User | null): Promise<User> => {
    const name = usernameRule.safeParse(raw);
    if (!name.success) throw notFound();
    const owner = await users.findByUsername(name.data);
    // The same answer for "no such person" and "not for you to see".
    if (owner === null || !canViewProfile(owner, viewer)) throw notFound();
    return owner;
  };

  router.get("/:username", async (req, res) => {
    const viewer = viewerOf(res);
    const owner = await lookup(req.params["username"], viewer);
    res.json({ profile: publicProfileOf(owner, viewer, await isOnline(owner)) });
  });

  router.get("/:username/avatar", async (req, res) => {
    const owner = await lookup(req.params["username"], viewerOf(res));
    const photo = owner.avatar === undefined ? null : await avatars.get(owner.id);
    if (photo === null) throw notFound();
    res.setHeader("Content-Type", photo.contentType);
    res.setHeader("Content-Disposition", 'inline; filename="avatar"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    // The address carries a version, so it can be cached; "private" keeps shared caches from holding it.
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(photo.data);
  });

  return router;
}
