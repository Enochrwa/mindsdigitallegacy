import { Types, trusted } from "mongoose";
import { FeedbackModel } from "./feedback.model.js";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "./feedback.types.js";
import type {
  Feedback,
  FeedbackCategory,
  FeedbackRepository,
  FeedbackStatus,
  FeedbackSummary,
} from "./feedback.types.js";

const id = (v: unknown): string => String(v);
const oid = (v: string): boolean => Types.ObjectId.isValid(v);

interface Doc {
  _id: unknown;
  userId: unknown;
  category: FeedbackCategory;
  rating?: number | null;
  message: string;
  path: string;
  status: FeedbackStatus;
  createdAt: Date;
  handledBy?: unknown;
  handledAt?: Date | null;
  staffNote?: string | null;
}

const toFeedback = (d: Doc): Feedback => ({
  id: id(d._id),
  userId: id(d.userId),
  category: d.category,
  rating: d.rating ?? undefined,
  message: d.message,
  path: d.path,
  status: d.status,
  createdAt: d.createdAt,
  handledBy: d.handledBy ? id(d.handledBy) : undefined,
  handledAt: d.handledAt ?? undefined,
  staffNote: d.staffNote ?? undefined,
});

export function createMongoFeedbackRepository(): FeedbackRepository {
  return {
    async create(input) {
      const d = await FeedbackModel.create({
        userId: input.userId,
        category: input.category,
        message: input.message,
        path: input.path,
        createdAt: input.createdAt,
        ...(input.rating === undefined ? {} : { rating: input.rating }),
      });
      return toFeedback(d.toObject());
    },
    async findById(feedbackId) {
      if (!oid(feedbackId)) return null;
      const d = await FeedbackModel.findById(feedbackId).lean();
      return d === null ? null : toFeedback(d);
    },
    async list({ page, pageSize, status, category }) {
      const filter: Record<string, unknown> = {};
      if (status !== undefined) filter["status"] = status;
      if (category !== undefined) filter["category"] = category;
      const [docs, total] = await Promise.all([
        FeedbackModel.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        FeedbackModel.countDocuments(filter),
      ]);
      return { items: (docs as unknown as Doc[]).map(toFeedback), total, page, pageSize };
    },
    async setStatus(feedbackId, { status, staffNote, by, at }) {
      if (!oid(feedbackId)) return null;
      const d = await FeedbackModel.findOneAndUpdate(
        { _id: feedbackId },
        {
          $set: {
            status,
            handledBy: by,
            handledAt: at,
            ...(staffNote === undefined ? {} : { staffNote }),
          },
        },
        { new: true },
      ).lean();
      return d === null ? null : toFeedback(d);
    },
    async summary(since) {
      const match = since === undefined ? {} : { createdAt: trusted({ $gte: since }) };
      const rows = await FeedbackModel.aggregate<{
        _id: { s: FeedbackStatus; c: FeedbackCategory };
        n: number;
        rated: number;
        sum: number;
      }>([
        { $match: match },
        {
          $group: {
            _id: { s: "$status", c: "$category" },
            n: { $sum: 1 },
            rated: { $sum: { $cond: [{ $ifNull: ["$rating", false] }, 1, 0] } },
            sum: { $sum: { $ifNull: ["$rating", 0] } },
          },
        },
      ]);
      const out: FeedbackSummary = {
        total: 0,
        byStatus: Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, 0])) as Record<
          FeedbackStatus,
          number
        >,
        byCategory: Object.fromEntries(FEEDBACK_CATEGORIES.map((c) => [c, 0])) as Record<
          FeedbackCategory,
          number
        >,
        ratingCount: 0,
        ratingAverage: null,
      };
      let sum = 0;
      for (const r of rows) {
        out.total += r.n;
        out.byStatus[r._id.s] += r.n;
        out.byCategory[r._id.c] += r.n;
        out.ratingCount += r.rated;
        sum += r.sum;
      }
      out.ratingAverage =
        out.ratingCount === 0 ? null : Math.round((sum / out.ratingCount) * 10) / 10;
      return out;
    },
    async listForUser(userId) {
      if (!oid(userId)) return [];
      const docs = await FeedbackModel.find({ userId }).sort({ createdAt: -1 }).lean();
      return (docs as unknown as Doc[]).map(toFeedback);
    },
    async removeForUser(userId) {
      if (!oid(userId)) return 0;
      return (await FeedbackModel.deleteMany({ userId })).deletedCount;
    },
  };
}
