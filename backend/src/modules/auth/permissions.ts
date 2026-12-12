import type { Role } from "../users/users.types.js";

/**
 * Staff permissions. One table answers "who can do what" for the admin console, and the API checks
 * these, never role names, so adding a role (for example `supervisor` in Sprint 4) is a one-line change.
 * Deny by default: a permission nobody lists is granted to nobody, not even admin, unless admin has `*`.
 */
export const PERMISSIONS = [
  "admin:access",
  "analytics:read",
  "users:read",
  "users:manage",
  "roles:manage",
  "courses:read",
  "courses:write",
  /** Open, edit and publish every course, whoever owns it. Without it a person reaches only courses they own (L6). */
  "courses:manage_all",
  /** Review learners' assignment submissions. Scoped to own courses unless the holder also has `courses:manage_all`. */
  "assignments:review",
  /** Record instructor agreements. */
  "instructors:manage",
  "certificates:read",
  "certificates:manage",
  "leads:read",
  "leads:write",
  "referrals:read",
  "referrals:review",
  "unlock:manage",
  "enrolments:read",
  "enrolments:manage",
  "settings:read",
  "settings:manage",
  "audit:read",
  "export:data",
  "internships:read",
  "internships:write",
  "internships:review",
  "internships:place",
  "internships:supervise",
  "pilot:read",
  "pilot:manage",
  "feedback:read",
  "feedback:manage",
  /** Client records, projects, agreements and reviews (Sprint 9). Staff who handle leads do not get this by default. */
  "projects:read",
  "projects:manage",
  /** Create, edit and publish case studies. Publishing needs the client's consent on record. */
  "casestudies:manage",
  /** See organisations and their consent-limited training reports. */
  "organisations:read",
  "organisations:manage",
  /** Partner records and agreement tracking (Sprint 10). Admin only by default. */
  "partners:read",
  "partners:manage",
  /** The impact dashboard and its export; `impact:manage` enters time or cost saved figures. */
  "impact:read",
  "impact:manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const BY_ROLE: Partial<Record<Role, readonly Permission[]>> = {
  admin: PERMISSIONS,
  editor: [
    "admin:access",
    "analytics:read",
    "courses:read",
    "courses:write",
    "courses:manage_all",
    "assignments:review",
    "certificates:read",
    "casestudies:manage",
  ],
  // Guest instructors: the console, but only their own courses and learners' work on them.
  instructor: ["admin:access", "courses:read", "courses:write", "assignments:review"],
  support: [
    "admin:access",
    "analytics:read",
    "users:read",
    "leads:read",
    "leads:write",
    "referrals:read",
    "referrals:review",
    "enrolments:read",
    "certificates:read",
    "internships:read",
    "internships:review",
    "pilot:read",
    "feedback:read",
    "feedback:manage",
  ],
  // Supervisors are not staff: no admin console, only their own interns (see modules/internships).
  supervisor: ["internships:supervise"],
};

export function permissionsOf(roles: readonly Role[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const role of roles) for (const p of BY_ROLE[role] ?? []) out.add(p);
  return out;
}

export const can = (roles: readonly Role[], permission: Permission): boolean =>
  permissionsOf(roles).has(permission);

/** Roles that reach the admin console and therefore must use a second factor. */
export const isStaff = (roles: readonly Role[]): boolean => can(roles, "admin:access");
