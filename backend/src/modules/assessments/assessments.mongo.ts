import { Types, trusted } from "mongoose";
import { QuizAttemptModel, SubmissionModel } from "./assessments.model.js";
import type { QuizAttemptRepository, SubmissionRepository } from "./assessments.repository.js";
import { AttemptConflictError } from "./assessments.types.js";
import type { AssignmentSubmission, QuizAttempt, SubmissionStatus } from "./assessments.types.js";

type Id = { toString(): string };
const s = (id: Id): string => id.toString();
const oid = (id: string): boolean => Types.ObjectId.isValid(id);
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;

interface AttemptDoc {
  _id: Id;
  userId: Id;
  courseId: Id;
  lessonId: Id;
  attemptNumber: number;
  idempotencyKey: string;
  answers: { questionId: string; optionIds: string[] }[];
  scorePercent: number;
  passed: boolean;
  incorrectQuestionIds: string[];
  submittedAt: Date;
}

const toAttempt = (d: AttemptDoc): QuizAttempt => ({
  id: s(d._id),
  userId: s(d.userId),
  courseId: s(d.courseId),
  lessonId: s(d.lessonId),
  attemptNumber: d.attemptNumber,
  idempotencyKey: d.idempotencyKey,
  answers: Object.fromEntries(d.answers.map((a) => [a.questionId, a.optionIds])),
  scorePercent: d.scorePercent,
  passed: d.passed,
  incorrectQuestionIds: d.incorrectQuestionIds,
  submittedAt: d.submittedAt,
});

export function createMongoQuizAttemptRepository(): QuizAttemptRepository {
  const list = async (filter: Record<string, unknown>): Promise<QuizAttempt[]> =>
    (
      (await QuizAttemptModel.find(filter)
        .sort({ attemptNumber: 1 })
        .lean()) as unknown as AttemptDoc[]
    ).map(toAttempt);
  return {
    listForLesson: (userId, lessonId) =>
      oid(userId) && oid(lessonId) ? list({ userId, lessonId }) : Promise.resolve([]),
    listForCourse: (userId, courseId) =>
      oid(userId) && oid(courseId) ? list({ userId, courseId }) : Promise.resolve([]),
    listForUser: (userId) => (oid(userId) ? list({ userId }) : Promise.resolve([])),
    async create(input) {
      try {
        const d = await QuizAttemptModel.create({
          userId: input.userId,
          courseId: input.courseId,
          lessonId: input.lessonId,
          attemptNumber: input.attemptNumber,
          idempotencyKey: input.idempotencyKey,
          answers: Object.entries(input.answers).map(([questionId, optionIds]) => ({
            questionId,
            optionIds,
          })),
          scorePercent: input.scorePercent,
          passed: input.passed,
          incorrectQuestionIds: input.incorrectQuestionIds,
          submittedAt: input.submittedAt,
        });
        return { attempt: toAttempt(d.toObject()), replayed: false };
      } catch (e) {
        if (!isDup(e)) throw e;
        // Same key already stored: a replay. Otherwise another request won this attempt number.
        const existing = await QuizAttemptModel.findOne({
          userId: input.userId,
          lessonId: input.lessonId,
          idempotencyKey: input.idempotencyKey,
        }).lean();
        if (existing !== null) return { attempt: toAttempt(existing), replayed: true };
        throw new AttemptConflictError();
      }
    },
    async removeAllForUser(userId) {
      if (!oid(userId)) return 0;
      return (await QuizAttemptModel.deleteMany({ userId })).deletedCount;
    },
  };
}

interface SubmissionDoc {
  _id: Id;
  userId: Id;
  courseId: Id;
  lessonId: Id;
  text?: string | null;
  link?: string | null;
  status: SubmissionStatus;
  feedback?: string | null;
  reviewedBy?: Id | null;
  reviewedAt?: Date | null;
  revision: number;
  submittedAt: Date;
  updatedAt: Date;
}

const toSubmission = (d: SubmissionDoc): AssignmentSubmission => ({
  id: s(d._id),
  userId: s(d.userId),
  courseId: s(d.courseId),
  lessonId: s(d.lessonId),
  text: d.text ?? undefined,
  link: d.link ?? undefined,
  status: d.status,
  feedback: d.feedback ?? undefined,
  reviewedBy: d.reviewedBy ? s(d.reviewedBy) : undefined,
  reviewedAt: d.reviewedAt ?? undefined,
  revision: d.revision,
  submittedAt: d.submittedAt,
  updatedAt: d.updatedAt,
});

export function createMongoSubmissionRepository(): SubmissionRepository {
  const many = async (filter: Record<string, unknown>): Promise<AssignmentSubmission[]> =>
    ((await SubmissionModel.find(filter).lean()) as unknown as SubmissionDoc[]).map(toSubmission);
  return {
    async find(userId, lessonId) {
      if (!oid(userId) || !oid(lessonId)) return null;
      const d = await SubmissionModel.findOne({ userId, lessonId }).lean();
      return d === null ? null : toSubmission(d);
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await SubmissionModel.findById(id).lean();
      return d === null ? null : toSubmission(d);
    },
    listForCourse: (userId, courseId) =>
      oid(userId) && oid(courseId) ? many({ userId, courseId }) : Promise.resolve([]),
    listForUser: (userId) => (oid(userId) ? many({ userId }) : Promise.resolve([])),
    async save({ userId, courseId, lessonId, text, link, now }) {
      const existing = await SubmissionModel.findOne({ userId, lessonId }).lean();
      if (existing?.status === "accepted") return null;
      const content = {
        ...(text === undefined ? {} : { text }),
        ...(link === undefined ? {} : { link }),
      };
      const unset = {
        ...(text === undefined ? { text: 1 } : {}),
        ...(link === undefined ? { link: 1 } : {}),
        feedback: 1,
        reviewedBy: 1,
        reviewedAt: 1,
      };
      if (existing === null) {
        try {
          const d = await SubmissionModel.create({
            userId,
            courseId,
            lessonId,
            ...content,
            status: "submitted",
            revision: 1,
            submittedAt: now,
            updatedAt: now,
          });
          return toSubmission(d.toObject());
        } catch (e) {
          if (!isDup(e)) throw e;
          // Two first submissions raced: the second becomes a normal resubmission below.
        }
      }
      // Guarded on status so a staff acceptance that lands between the read and this write is not overwritten.
      const d = await SubmissionModel.findOneAndUpdate(
        { userId, lessonId, status: trusted({ $ne: "accepted" }) },
        {
          $set: { ...content, status: "submitted", submittedAt: now, updatedAt: now },
          $unset: unset,
          $inc: { revision: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toSubmission(d);
    },
    async review(id, { status, feedback, by, at }) {
      if (!oid(id)) return null;
      const d = await SubmissionModel.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            status,
            reviewedBy: by,
            reviewedAt: at,
            updatedAt: at,
            ...(feedback === undefined ? {} : { feedback }),
          },
          ...(feedback === undefined ? { $unset: { feedback: 1 } } : {}),
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toSubmission(d);
    },
    async listQueue({ courseIds, status, page, pageSize }) {
      const f: Record<string, unknown> = {};
      if (status !== undefined) f["status"] = status;
      if (courseIds !== undefined) f["courseId"] = trusted({ $in: courseIds.filter(oid) });
      const filter = trusted(f) as never;
      const [docs, total] = await Promise.all([
        SubmissionModel.find(filter)
          .sort({ submittedAt: 1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        SubmissionModel.countDocuments(filter),
      ]);
      return {
        items: (docs as unknown as SubmissionDoc[]).map(toSubmission),
        total,
        page,
        pageSize,
      };
    },
    async removeAllForUser(userId) {
      if (!oid(userId)) return 0;
      return (await SubmissionModel.deleteMany({ userId })).deletedCount;
    },
  };
}
