import { request } from "./api";

/** Shapes returned by /api/v1/courses and /api/v1/learning (see backend courses.dto.ts). */
export type Level = "beginner" | "intermediate" | "advanced";

export type ContentBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "note"; tone?: "tip" | "warning" | "info"; text: string }
  | { type: "code"; language?: string; text: string };

export interface CourseCard {
  slug: string;
  title: string;
  summary: string;
  level: Level;
  language: "en" | "rw" | "fr";
  category: { slug: string; name: string };
  tags: string[];
  instructors: { name: string; role?: string }[];
  stats: { lessonCount: number; totalDurationSec: number };
  unlockPolicy: { type: "open" | "referral" | "code"; threshold?: number };
}

export interface OutlineLesson {
  slug: string;
  title: string;
  summary: string;
  kind: "video" | "reading" | "quiz" | "assignment";
  required: boolean;
  isPreview: boolean;
  durationSec?: number;
}

export interface CourseDetail extends CourseCard {
  description: ContentBlock[];
  outcomes: string[];
  audience: string;
  prerequisites: { slug: string; title: string }[];
  sections: { title: string; summary?: string; lessons: OutlineLesson[] }[];
}

/** A YouTube id for the embed, or a short-lived link to an uploaded file (the storage key is never sent). */
export type LessonVideo =
  | { provider: "youtube"; videoId: string; durationSec: number }
  | {
      provider: "upload";
      url: string;
      contentType: string;
      durationSec: number;
      expiresAt: string;
    };

/** The quiz as a learner sees it: questions and options, never the answers (backend assessments.dto.ts). */
export interface LearnerQuiz {
  passMarkPercent: number;
  maxAttempts: number;
  questions: {
    id: string;
    prompt: string;
    /** More than one option is correct: "select all that apply". */
    multiple: boolean;
    options: { id: string; text: string }[];
  }[];
}

export interface AttemptResult {
  attemptNumber: number;
  scorePercent: number;
  passed: boolean;
  submittedAt: string;
  /** Questions to revisit. Not the answers. */
  incorrectQuestionIds: string[];
}

export interface QuizState {
  attemptsUsed: number;
  attemptsLeft: number;
  passed: boolean;
  bestScorePercent?: number;
  last?: AttemptResult;
  /** Only present after a pass or the final attempt. */
  review?: { questionId: string; correctOptionIds: string[]; explanation?: string }[];
}

export interface Submission {
  status: "submitted" | "accepted" | "needs_revision";
  text?: string;
  link?: string;
  feedback?: string;
  revision: number;
  submittedAt: string;
  reviewedAt?: string;
}

export interface Lesson extends OutlineLesson {
  competencies: string[];
  quiz?: LearnerQuiz;
  quizState?: QuizState;
  assignment?: { instructions: string; submission: "text" | "link" | "either" };
  submission?: Submission;
  body: ContentBlock[];
  transcript?: { language: string; paragraphs: string[] };
  resources: { title: string; url: string }[];
  video?: LessonVideo;
  canTrackProgress: boolean;
  course: { slug: string; title: string };
  position: { index: number; total: number };
  previous?: { slug: string; title: string };
  next?: { slug: string; title: string };
  progress?: { status: "in_progress" | "completed"; positionSec?: number; completedAt?: string };
}

export interface EnrolmentView {
  status: "active" | "completed" | "withdrawn";
  access: { state: "locked" | "unlocked"; via?: string };
  enrolledAt: string;
  completedAt?: string;
  progress: { completedRequired: number; requiredTotal: number; percent: number };
  /** Skills shown so far; the final record once the course is complete. */
  competencies: string[];
  continueLesson?: { slug: string; title: string };
}

export const academyApi = {
  catalogue: (query: { category?: string; level?: Level } = {}) => {
    const params = new URLSearchParams();
    if (query.category) params.set("category", query.category);
    if (query.level) params.set("level", query.level);
    const qs = params.toString();
    return request<{
      categories: { slug: string; name: string; description: string }[];
      courses: CourseCard[];
    }>("GET", `/courses${qs ? `?${qs}` : ""}`);
  },
  course: (slug: string) => request<{ course: CourseDetail }>("GET", `/courses/${slug}`),
  enrolment: (slug: string) =>
    request<{ enrolment: EnrolmentView | null }>("GET", `/courses/${slug}/enrolment`),
  enrol: (slug: string) =>
    request<{ enrolment: EnrolmentView }>("POST", `/courses/${slug}/enrol`, {}),
  withdraw: (slug: string) => request<undefined>("DELETE", `/courses/${slug}/enrol`),
  lesson: (slug: string, lessonSlug: string) =>
    request<{ lesson: Lesson }>("GET", `/courses/${slug}/lessons/${lessonSlug}`),
  saveProgress: (slug: string, lessonSlug: string, body: { completed: boolean }) =>
    request<{ enrolment: EnrolmentView }>(
      "PUT",
      `/courses/${slug}/lessons/${lessonSlug}/progress`,
      body,
    ),
  submitQuiz: (
    slug: string,
    lessonSlug: string,
    body: { idempotencyKey: string; answers: Record<string, string[]> },
  ) =>
    request<{ result: AttemptResult; quizState: QuizState; replayed: boolean }>(
      "POST",
      `/courses/${slug}/lessons/${lessonSlug}/quiz-attempts`,
      body,
    ),
  submitAssignment: (slug: string, lessonSlug: string, body: { text?: string; link?: string }) =>
    request<{ submission: Submission }>(
      "PUT",
      `/courses/${slug}/lessons/${lessonSlug}/submission`,
      body,
    ),
  learning: () =>
    request<{ items: { course: CourseCard; enrolment: EnrolmentView }[] }>("GET", "/learning"),
};

export function formatDuration(totalSec: number): string {
  if (totalSec <= 0) return "Self-paced reading";
  const minutes = Math.max(1, Math.round(totalSec / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

/** Certificates of completion (backend certificates.service.ts). */
export interface OwnCertificate {
  id: string;
  publicId: string;
  course: { slug: string; title: string };
  name: string;
  issuedAt: string;
  competencies: string[];
  hidden: boolean;
  revoked: boolean;
}

export interface PublicCertificate {
  valid: true;
  name: string;
  course: string;
  issuedOn: string;
  competencies: string[];
}

export const certificatesApi = {
  mine: () => request<{ items: OwnCertificate[] }>("GET", "/certificates"),
  claim: (slug: string) =>
    request<{ certificate: OwnCertificate }>("POST", `/courses/${slug}/certificate`, {}),
  setHidden: (id: string, hidden: boolean) =>
    request<{ certificate: OwnCertificate }>("PUT", `/certificates/${id}/visibility`, { hidden }),
  verify: (publicId: string) =>
    request<{ certificate: PublicCertificate }>(
      "GET",
      `/certificates/${encodeURIComponent(publicId)}`,
    ),
};

/** A random value made once per quiz submit, so a retry after a dropped connection is not a second attempt. */
export const newAttemptKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

const LEVEL_ORDER = ["beginner", "intermediate", "advanced"] as const;

/**
 * The course to point someone at first (L5): the first one at their own level that they have not started, else the
 * nearest level below, else the nearest above. Pure, so the rule is tested without a browser.
 */
export function suggestStart<T extends { slug: string; level: Level }>(
  courses: readonly T[],
  level: Level | null,
  started: ReadonlySet<string>,
): T | undefined {
  if (level === null) return undefined;
  const at = LEVEL_ORDER.indexOf(level);
  const order = [level, ...LEVEL_ORDER.slice(0, at).reverse(), ...LEVEL_ORDER.slice(at + 1)];
  for (const l of order) {
    const found = courses.find((c) => c.level === l && !started.has(c.slug));
    if (found !== undefined) return found;
  }
  return undefined;
}
