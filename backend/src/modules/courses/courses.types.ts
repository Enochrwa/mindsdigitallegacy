/**
 * Academy domain model. Every field is documented here and in docs/07-data-model.md.
 *
 * Conventions that keep the data clean:
 *  - Closed vocabularies are string unions, enforced three times: Zod (API and content import),
 *    Mongoose enums (database writes) and TypeScript (compile time).
 *  - `slug` is the public, stable identifier (lower-case kebab). `id` is internal and never shown in URLs.
 *  - Content blocks are structured data, never HTML, so rendering cannot inject markup.
 *  - Counters that could drift (lesson counts, durations) are derived by one function, `computeCourseStats`,
 *    and checked by the content validator.
 */

export const COURSE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];

export const LANGUAGES = ["en", "rw", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];

/** draft: being written, invisible. published: visible. archived: hidden from the catalogue, kept for learners who started it. */
export const COURSE_STATUSES = ["draft", "published", "archived"] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const LESSON_STATUSES = ["draft", "published"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/**
 * `video` plays a YouTube video or an uploaded file; `reading` is text only.
 * `quiz` is graded on the server (ADR-0012); `assignment` is a written or linked submission that staff review.
 * Quiz and assignment lessons are never marked complete by the browser: only a pass or an accepted review does.
 */
export const LESSON_KINDS = ["video", "reading", "quiz", "assignment"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

/** Lessons whose completion is decided by an assessment result, not by the learner pressing "mark complete". */
export const ASSESSED_KINDS: readonly LessonKind[] = ["quiz", "assignment"];
export const isAssessed = (kind: LessonKind): boolean => ASSESSED_KINDS.includes(kind);

export interface QuizOption {
  /** Unique within the question. Short, stable, not shown to learners as a label. */
  id: string;
  text: string;
}

export interface QuizQuestion {
  /** Unique within the quiz. */
  id: string;
  prompt: string;
  options: QuizOption[];
  /**
   * Ids of the correct options (at least one). NEVER put this on the wire to a learner: see `toLearnerQuiz` in
   * assessments.dto.ts, which builds the learner shape field by field.
   */
  correctOptionIds: string[];
  /** Shown only after the learner passes or has used every attempt. */
  explanation?: string | undefined;
}

export interface QuizSpec {
  /** Percentage of questions that must be answered completely correctly. 1 to 100. */
  passMarkPercent: number;
  /** Attempts allowed per learner. */
  maxAttempts: number;
  questions: QuizQuestion[];
}

export const ASSIGNMENT_SUBMISSION_MODES = ["text", "link", "either"] as const;
export type AssignmentSubmissionMode = (typeof ASSIGNMENT_SUBMISSION_MODES)[number];

export interface AssignmentSpec {
  /** What the learner must do and what a good submission contains. */
  instructions: string;
  submission: AssignmentSubmissionMode;
}

/**
 * How a learner gains access (ADR-0002).
 *  open: anyone with a verified account.
 *  referral: needs `threshold` verified invitations (Sprint 3).
 *  code: needs an ambassador or partner code (later).
 */
export type UnlockPolicy =
  { type: "open" } | { type: "referral"; threshold: number } | { type: "code" };

/** Why an enrolment is unlocked. `admin` covers manual grants by staff. */
export const UNLOCK_VIAS = ["open", "referral", "code", "admin", "organisation"] as const;
export type UnlockVia = (typeof UNLOCK_VIAS)[number];

export type ContentBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "note"; text: string }
  | { type: "code"; language: string; text: string };

export interface LessonResource {
  title: string;
  /** https only. Validated on import. */
  url: string;
  kind: "link" | "download";
}

/** A video that lives on YouTube. The id is the only thing stored; the player is YouTube's own embed. */
export interface YoutubeVideo {
  provider: "youtube";
  /** 11 characters from [A-Za-z0-9_-]. Never returned to someone without access (ADR-0005). */
  videoId: string;
  durationSec: number;
}

/** A video file uploaded by staff into the private media bucket (ADR-0010). */
export interface UploadedVideo {
  provider: "upload";
  /** `lesson-videos/<random>.<ext>` in the private bucket. Never returned: learners get a short-lived link instead. */
  objectKey: string;
  contentType: UploadVideoType;
  sizeBytes: number;
  durationSec: number;
}

export type LessonVideo = YoutubeVideo | UploadedVideo;

export const UPLOAD_VIDEO_TYPES = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
} as const;
export type UploadVideoType = keyof typeof UPLOAD_VIDEO_TYPES;
export const UPLOAD_VIDEO_MIME = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const VIDEO_KEY_PATTERN = /^lesson-videos\/[a-f0-9]{32}\.(mp4|webm|mov)$/;

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  order: number;
  visible: boolean;
}

export interface CourseInstructor {
  name: string;
  title: string;
}

export interface CourseStats {
  /** Published lessons. */
  lessonCount: number;
  /** Published lessons that must be completed to finish the course (`required: true`). */
  requiredLessonCount: number;
  /** Sum of published video durations, in seconds. */
  totalDurationSec: number;
}

export interface Course {
  id: string;
  slug: string;
  /** The instructor or staff member responsible for this course (L6). Unset for courses MDL staff manage together. */
  ownerId?: string | undefined;
  categoryId: string;
  title: string;
  /** One or two sentences for cards and search results (max 200 characters). */
  summary: string;
  /** Longer description shown on the course page. */
  description: ContentBlock[];
  level: CourseLevel;
  language: Language;
  status: CourseStatus;
  order: number;
  tags: string[];
  /** "What you will learn" bullets. */
  outcomes: string[];
  /** Who the course is for, in one sentence. */
  audience: string;
  /** Courses recommended first. Informational, not enforced. */
  prerequisiteIds: string[];
  instructors: CourseInstructor[];
  unlockPolicy: UnlockPolicy;
  stats: CourseStats;
  /** Incremented on each content import that changes the course, so history is explainable. */
  contentVersion: number;
  /** Where edits happen. See the course schema. */
  source: "file" | "admin";
  publishedAt?: Date | undefined;
  archivedAt?: Date | undefined;
  createdAt: Date;
  updatedAt: Date;
}

export interface Section {
  id: string;
  courseId: string;
  order: number;
  title: string;
  summary?: string | undefined;
}

export interface Lesson {
  id: string;
  courseId: string;
  sectionId: string;
  /** Position within the course across sections (1-based, in reading order; drafts keep their slot and are skipped in navigation). */
  order: number;
  /** Unique within the course. */
  slug: string;
  title: string;
  summary: string;
  kind: LessonKind;
  status: LessonStatus;
  /** Counts toward course completion. Optional extras set this to false. */
  required: boolean;
  /** Free sample: playable and readable without enrolment. Off by default. */
  isPreview: boolean;
  video?: LessonVideo | undefined;
  /** Notes or the whole lesson for reading lessons. */
  body: ContentBlock[];
  /** Set on `quiz` lessons only. Holds the answer key: staff and the grader see it, learners never do. */
  quiz?: QuizSpec | undefined;
  /** Set on `assignment` lessons only. */
  assignment?: AssignmentSpec | undefined;
  /** Short skill statements ("Can write a formal email") shown on the learner's record once the lesson is done. */
  competencies: string[];
  transcript?: { language: Language; paragraphs: string[] } | undefined;
  resources: LessonResource[];
  createdAt: Date;
  updatedAt: Date;
}

export const ENROLMENT_STATUSES = ["active", "completed", "withdrawn"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export interface Enrolment {
  id: string;
  userId: string;
  courseId: string;
  status: EnrolmentStatus;
  access: {
    state: "locked" | "unlocked";
    unlockedAt?: Date | undefined;
    via?: UnlockVia | undefined;
  };
  enrolledAt: Date;
  completedAt?: Date | undefined;
  /** Competencies shown to have been demonstrated when the course completed (L3). Empty before completion. */
  competencies?: string[] | undefined;
  withdrawnAt?: Date | undefined;
  /** For "continue where you left off". */
  lastLessonId?: string | undefined;
  lastActivityAt: Date;
}

export interface LessonProgress {
  id: string;
  userId: string;
  /** Copied from the lesson so a learner's course progress is one indexed query. */
  courseId: string;
  lessonId: string;
  status: "in_progress" | "completed";
  /** Playback position. Reserved: stored when the client reports it, not yet reported by the web app. */
  positionSec?: number | undefined;
  firstStartedAt: Date;
  lastActivityAt: Date;
  completedAt?: Date | undefined;
}

/** The single place counters are derived. Only published lessons count. */
export function computeCourseStats(
  lessons: Pick<Lesson, "status" | "required" | "video">[],
): CourseStats {
  const published = lessons.filter((l) => l.status === "published");
  return {
    lessonCount: published.length,
    requiredLessonCount: published.filter((l) => l.required).length,
    totalDurationSec: published.reduce((sum, l) => sum + (l.video?.durationSec ?? 0), 0),
  };
}

/** Short ids used inside a quiz (questions and options). */
export const QUIZ_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,23}$/;
export const QUIZ_LIMITS = { questions: 40, options: 8, attempts: 10 } as const;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
