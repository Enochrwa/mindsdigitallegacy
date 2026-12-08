import { randomUUID } from "node:crypto";
import { paginate } from "../core/page.js";
import { DuplicateSlugError } from "../modules/casestudies/casestudies.types.js";
import type { CaseStudy, CaseStudyRepository } from "../modules/casestudies/casestudies.types.js";
import type { DeliveryRepositories } from "../modules/delivery/delivery.repositories.js";
import type {
  Membership,
  MembershipRepository,
  Organisation,
  OrganisationRepository,
} from "../modules/organisations/organisations.types.js";
import {
  memoryClients,
  memoryProjectDocuments,
  memoryProjects,
  memoryReviewRequests,
} from "./memory.projects.js";

export function memoryCaseStudies(): CaseStudyRepository & { all: Map<string, CaseStudy> } {
  const all = new Map<string, CaseStudy>();
  return {
    all,
    create(input, now) {
      if ([...all.values()].some((c) => c.slug === input.slug))
        return Promise.reject(new DuplicateSlugError());
      const cs: CaseStudy = {
        ...input,
        id: randomUUID(),
        status: "draft",
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      all.set(cs.id, cs);
      return Promise.resolve(cs);
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    findPublishedBySlug: (slug) =>
      Promise.resolve(
        [...all.values()].find((c) => c.slug === slug && c.status === "published") ?? null,
      ),
    listPublished: () =>
      Promise.resolve(
        [...all.values()]
          .filter((c) => c.status === "published")
          .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)),
      ),
    list(q) {
      const needle = q.q?.trim().toLowerCase();
      const rows = [...all.values()]
        .filter((c) => q.status === undefined || c.status === q.status)
        .filter((c) => !needle || c.title.toLowerCase().includes(needle))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
      return Promise.resolve(paginate(rows, q));
    },
    update(id, version, patch, now) {
      const c = all.get(id);
      if (c?.version !== version) return Promise.resolve(null);
      Object.assign(c, patch);
      c.version += 1;
      c.updatedAt = now;
      return Promise.resolve(c);
    },
    setStatus(id, from, to, now) {
      const c = all.get(id);
      if (c?.status !== from) return Promise.resolve(null);
      c.status = to;
      if (to === "published") c.publishedAt = now;
      c.updatedAt = now;
      return Promise.resolve(c);
    },
    withdrawConsent(id, now) {
      const c = all.get(id);
      if (c?.consent === undefined) return Promise.resolve(null);
      c.consent = { ...c.consent, withdrawnAt: now };
      c.status = "draft";
      c.updatedAt = now;
      return Promise.resolve(c);
    },
    remove(id) {
      const c = all.get(id);
      if (!c || c.status === "published") return Promise.resolve(false);
      return Promise.resolve(all.delete(id));
    },
  };
}

export function memoryOrganisations(): OrganisationRepository & {
  all: Map<string, Organisation>;
} {
  const all = new Map<string, Organisation>();
  return {
    all,
    create(input, now) {
      const o: Organisation = {
        ...input,
        id: randomUUID(),
        managerIds: [],
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
      all.set(o.id, o);
      return Promise.resolve(o);
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    list: () =>
      Promise.resolve([...all.values()].sort((a, b) => a.name.localeCompare(b.name))),
    update(id, patch, now) {
      const o = all.get(id);
      if (!o) return Promise.resolve(null);
      Object.assign(o, patch);
      o.updatedAt = now;
      return Promise.resolve(o);
    },
    listManagedBy: (userId) =>
      Promise.resolve([...all.values()].filter((o) => o.managerIds.includes(userId))),
  };
}

export function memoryMemberships(): MembershipRepository & { all: Map<string, Membership> } {
  const all = new Map<string, Membership>();
  const live = (m: Membership): boolean => m.status === "invited" || m.status === "joined";
  return {
    all,
    createMany(rows, now) {
      const created: Membership[] = [];
      for (const r of rows) {
        if (
          [...all.values()].some(
            (m) => m.organisationId === r.organisationId && m.email === r.email && live(m),
          )
        )
          continue;
        const m: Membership = { ...r, id: randomUUID(), status: "invited", invitedAt: now };
        all.set(m.id, m);
        created.push(m);
      }
      return Promise.resolve(created);
    },
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    findByHash: (h) => Promise.resolve([...all.values()].find((m) => m.tokenHash === h) ?? null),
    listForOrganisation: (orgId) =>
      Promise.resolve([...all.values()].filter((m) => m.organisationId === orgId)),
    listForUser: (userId) =>
      Promise.resolve([...all.values()].filter((m) => m.userId === userId)),
    accept(h, userId, share, now) {
      const m = [...all.values()].find((x) => x.tokenHash === h);
      if (m?.status !== "invited" || m.expiresAt <= now) return Promise.resolve(null);
      m.status = "joined";
      m.userId = userId;
      m.shareProgress = share;
      m.joinedAt = now;
      return Promise.resolve(m);
    },
    setSharing(id, userId, share) {
      const m = all.get(id);
      if (m?.userId !== userId || m.status !== "joined") return Promise.resolve(null);
      m.shareProgress = share;
      return Promise.resolve(m);
    },
    leave(id, userId, now) {
      const m = all.get(id);
      if (m?.userId !== userId || m.status !== "joined") return Promise.resolve(null);
      m.status = "left";
      m.leftAt = now;
      return Promise.resolve(m);
    },
    revoke(id, now) {
      const m = all.get(id);
      if (!m || !live(m)) return Promise.resolve(null);
      m.status = "revoked";
      m.leftAt = now;
      return Promise.resolve(m);
    },
    reissue(id, tokenHash, expiresAt) {
      const m = all.get(id);
      if (m?.status !== "invited") return Promise.resolve(null);
      m.tokenHash = tokenHash;
      m.expiresAt = expiresAt;
      return Promise.resolve(m);
    },
    forgetUser(userId) {
      let n = 0;
      for (const [id, m] of all) if (m.userId === userId) n += all.delete(id) ? 1 : 0;
      return Promise.resolve(n);
    },
  };
}

export function memoryDeliveryDeps(): { delivery: DeliveryRepositories } {
  return {
    delivery: {
      clients: memoryClients(),
      projects: memoryProjects(),
      projectDocuments: memoryProjectDocuments(),
      reviewRequests: memoryReviewRequests(),
      caseStudies: memoryCaseStudies(),
      organisations: memoryOrganisations(),
      members: memoryMemberships(),
    },
  };
}
