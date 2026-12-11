export const ORGANISATION_STATUSES = ["active", "archived"] as const;
export type OrganisationStatus = (typeof ORGANISATION_STATUSES)[number];

export const MEMBERSHIP_STATUSES = ["invited", "joined", "revoked", "left"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/** An institution we train as a group (Sprint 9, B7). Not a learner account: people join it by invitation. */
export interface Organisation {
  id: string;
  name: string;
  contactName: string;
  contactEmail: string;
  /** Slugs of the courses the group is enrolled in when a member joins. */
  courseSlugs: string[];
  /** Signed-in users who may read this organisation's report. Only the people listed here, nobody else. */
  managerIds: string[];
  status: OrganisationStatus;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewOrganisation {
  name: string;
  contactName: string;
  contactEmail: string;
  courseSlugs: string[];
  createdBy: string;
}

export interface Membership {
  id: string;
  organisationId: string;
  email: string;
  name?: string | undefined;
  /** SHA-256 of the invitation token. */
  tokenHash: string;
  status: MembershipStatus;
  invitedAt: Date;
  expiresAt: Date;
  userId?: string | undefined;
  /**
   * The member's own choice, made when joining and changeable at any time. Absent until they join. Only a member
   * who set this to true appears by name in the organisation's report.
   */
  shareProgress?: boolean | undefined;
  joinedAt?: Date | undefined;
  leftAt?: Date | undefined;
}

export interface OrganisationRepository {
  create(input: NewOrganisation, now: Date): Promise<Organisation>;
  findById(id: string): Promise<Organisation | null>;
  list(): Promise<Organisation[]>;
  update(
    id: string,
    patch: Partial<
      Pick<
        Organisation,
        "name" | "contactName" | "contactEmail" | "courseSlugs" | "managerIds" | "status"
      >
    >,
    now: Date,
  ): Promise<Organisation | null>;
  /** Organisations where this user is a manager. */
  listManagedBy(userId: string): Promise<Organisation[]>;
}

export interface MembershipRepository {
  /**
   * Adds invitations, skipping addresses that already have a live one (invited or joined) in the organisation.
   * Returns only the rows that were created.
   */
  createMany(
    rows: {
      organisationId: string;
      email: string;
      name?: string | undefined;
      tokenHash: string;
      expiresAt: Date;
    }[],
    now: Date,
  ): Promise<Membership[]>;
  findById(id: string): Promise<Membership | null>;
  findByHash(tokenHash: string): Promise<Membership | null>;
  listForOrganisation(organisationId: string): Promise<Membership[]>;
  listForUser(userId: string): Promise<Membership[]>;
  /** Joins if the invitation is still invited and unexpired. Atomic: one winner. */
  accept(
    tokenHash: string,
    userId: string,
    shareProgress: boolean,
    now: Date,
  ): Promise<Membership | null>;
  setSharing(id: string, userId: string, shareProgress: boolean): Promise<Membership | null>;
  /** The member leaves. Returns null unless this user is joined to it. */
  leave(id: string, userId: string, now: Date): Promise<Membership | null>;
  /** Staff withdraw an invitation or remove a member. */
  revoke(id: string, now: Date): Promise<Membership | null>;
  /** New token for a pending invitation, so it can be sent again. */
  reissue(id: string, tokenHash: string, expiresAt: Date): Promise<Membership | null>;
  /** Removes everything held for this account (account deletion). */
  forgetUser(userId: string): Promise<number>;
}
