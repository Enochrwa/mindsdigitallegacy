import type { Page, PageRequest } from "../../core/page.js";

/**
 * In-product feedback (Sprint 7, P2). A signed-in learner tells staff what is broken, confusing or good.
 * Staff see the person's name and email so they can reply; the text is deleted with the account.
 */
export const FEEDBACK_CATEGORIES = ["bug", "idea", "content", "praise", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = ["new", "seen", "resolved"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface Feedback {
  id: string;
  userId: string;
  category: FeedbackCategory;
  /** 1 (very unhappy) to 5 (very happy). Optional. */
  rating?: number | undefined;
  message: string;
  /** Page the person was on, path only (no query string, no address of another site). */
  path: string;
  status: FeedbackStatus;
  createdAt: Date;
  handledBy?: string | undefined;
  handledAt?: Date | undefined;
  /** Staff only. Never shown to the person. */
  staffNote?: string | undefined;
}

export interface FeedbackListQuery extends PageRequest {
  status?: FeedbackStatus | undefined;
  category?: FeedbackCategory | undefined;
}

export interface FeedbackSummary {
  total: number;
  byStatus: Record<FeedbackStatus, number>;
  byCategory: Record<FeedbackCategory, number>;
  ratingCount: number;
  /** Mean of the ratings given, one decimal. Null when nobody rated. */
  ratingAverage: number | null;
}

export interface FeedbackRepository {
  create(input: Omit<Feedback, "id" | "status">): Promise<Feedback>;
  findById(id: string): Promise<Feedback | null>;
  list(query: FeedbackListQuery): Promise<Page<Feedback>>;
  setStatus(
    id: string,
    patch: { status: FeedbackStatus; staffNote?: string | undefined; by: string; at: Date },
  ): Promise<Feedback | null>;
  summary(since?: Date): Promise<FeedbackSummary>;
  /** The person's own, for the data export. */
  listForUser(userId: string): Promise<Feedback[]>;
  /** Account purge. Returns rows deleted. */
  removeForUser(userId: string): Promise<number>;
}
