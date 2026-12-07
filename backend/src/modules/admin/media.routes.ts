import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { AppError, notFound } from "../../core/errors.js";
import { SlugTakenError } from "../courses/courses.admin.js";
import type { CourseFields, LessonFields } from "../courses/courses.admin.js";
import {
  COURSE_LEVELS,
  LANGUAGES,
  SLUG_PATTERN,
  UPLOAD_VIDEO_MIME,
  UPLOAD_VIDEO_TYPES,
} from "../courses/courses.types.js";
import type { Course, Lesson, LessonVideo } from "../courses/courses.types.js";
import { YoutubeResolveError } from "../media/youtube.resolve.js";
import { actorOf } from "./admin.context.js";
import { createCourseAccess } from "./course.access.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike } from "./admin.shared.js";
import { makeVideoChecker, videoSchema } from "./video.shared.js";

const text = (max: number) => z.string().trim().min(1).max(max);
const UPLOAD_TTL_SEC = 3_600;

/** How each way a lookup can fail is answered. The codes are specific so the console can word each one. */
const YOUTUBE_ANSWERS = {
  NOT_YOUTUBE: [422, "NOT_YOUTUBE"],
  NOT_FOUND: [404, "YOUTUBE_NOT_FOUND"],
  UNAVAILABLE: [424, "YOUTUBE_UNAVAILABLE"],
} as const;

/** "Intro to Git & GitHub!" -> "intro-to-git-github". Always a valid slug (falls back to `fallback`). */
export function slugifyTitle(title: string, fallback: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
  return SLUG_PATTERN.test(slug) && slug.length >= 2 ? slug : fallback;
}

/** First sentence-ish chunk of a long description, for a one-line summary. */
export function summaryFrom(description: string, fallback: string, max: number): string {
  const clean = description
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 12) return fallback.slice(0, max);
  const sentence = /^(.{12,}?[.!?])(\s|$)/.exec(clean)?.[1] ?? clean;
  if (sentence.length <= max) return sentence;
  return `${sentence.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

const quickLesson = z.strictObject({
  title: text(120),
  summary: z.string().trim().max(240).optional(),
  video: videoSchema,
  required: z.boolean().optional(),
  isPreview: z.boolean().optional(),
});

const unlockPolicy = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("open") }),
  z.strictObject({ type: z.literal("referral"), threshold: z.number().int().min(1).max(50) }),
  z.strictObject({ type: z.literal("code") }),
]);

/** One short form in, a whole course out. Everything not given is filled in sensibly. */
const quickCourse = z.strictObject({
  title: text(100),
  categoryId: objectIdLike,
  summary: z.string().trim().max(200).optional(),
  audience: z.string().trim().max(200).optional(),
  level: z.enum(COURSE_LEVELS).default("beginner"),
  language: z.enum(LANGUAGES).default("en"),
  unlockPolicy: unlockPolicy.default({ type: "open" }),
  instructorName: z.string().trim().max(80).optional(),
  sections: z
    .array(
      z.strictObject({
        title: text(120),
        lessons: z.array(quickLesson).min(1).max(100),
      }),
    )
    .min(1)
    .max(20),
  /** Publish the course and its lessons straight away. */
  publish: z.boolean().default(false),
});

export function createMediaAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const repo = deps.catalogueAdmin;
  const access = createCourseAccess(deps);
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  // ----------------------------------------------------------------- what is switched on
  router.get("/media/status", ...guards.with("courses:read"), (_req, res) => {
    const health = deps.youtube.health?.() ?? {
      mode: deps.youtube.exact ? "api" : "public",
      apiConfigured: deps.youtube.exact,
    };
    res.json({
      youtube: {
        exact: deps.youtube.exact,
        mode: health.mode,
        apiConfigured: health.apiConfigured,
        ...(health.apiProblem === undefined ? {} : { apiProblem: health.apiProblem }),
      },
      uploads: {
        enabled: deps.store !== undefined,
        maxBytes: deps.uploadMaxBytes,
        types: Object.keys(UPLOAD_VIDEO_TYPES),
        // What the technical owner has to set (on the API) when uploads are off.
        ...(deps.store === undefined
          ? { missing: ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] }
          : {}),
      },
    });
  });

  /**
   * "Does storage work?" in one click: writes, reads and removes a tiny test object, and says which step failed.
   * It cannot see the browser-side CORS rule; that is the only thing left to check by trying one real upload.
   */
  router.post("/media/check", ...guards.with("courses:write"), async (req, res) => {
    const store = deps.store;
    if (store === undefined)
      throw new AppError(
        503,
        "UPLOADS_NOT_CONFIGURED",
        "Video upload is not switched on. Set the four R2 settings on the API first.",
      );
    const key = `lesson-videos/${randomBytes(16).toString("hex")}.mp4`;
    const body = Buffer.from("mdl storage check");
    const steps: { step: "write" | "read" | "remove"; ok: boolean }[] = [];
    const attempt = async (step: "write" | "read" | "remove", fn: () => Promise<boolean>) => {
      let ok = false;
      try {
        ok = await fn();
      } catch (e) {
        req.log.warn({ err: e, step }, "storage check failed");
      }
      steps.push({ step, ok });
      return ok;
    };
    const wrote = await attempt("write", async () => {
      await store.put(key, body, "video/mp4");
      return true;
    });
    if (wrote) await attempt("read", async () => (await store.head(key))?.size === body.length);
    // Always try to clean up, even after a failed read.
    if (wrote) await attempt("remove", async () => (await store.delete(key), true));
    res.json({ ok: steps.length === 3 && steps.every((s) => s.ok), steps });
  });

  // ----------------------------------------------------------------- paste a YouTube link
  router.post("/youtube/resolve", ...guards.with("courses:write"), async (req, res) => {
    const { url } = z.strictObject({ url: z.string().trim().min(3).max(400) }).parse(req.body);
    try {
      res.json(await deps.youtube.resolve(url));
    } catch (e) {
      if (e instanceof YoutubeResolveError) {
        // A busy or unreachable YouTube is not a fault of this server: it answers 424 (not 5xx) so the
        // "server errors" alert stays for real failures. The message is safe to show and says what to do.
        const [status, code] = YOUTUBE_ANSWERS[e.code];
        if (e.code === "UNAVAILABLE") req.log.warn({ reason: e.message }, "youtube lookup failed");
        throw new AppError(status, code, e.message);
      }
      throw e;
    }
  });

  // ----------------------------------------------------------------- upload a video file
  /**
   * Hands out a short-lived address for ONE object. The browser sends the file straight to the private bucket, so a
   * large video never passes through this API. The file is checked again (size, type) when it is attached to a lesson.
   */
  router.post("/media/video-upload", ...guards.with("courses:write"), async (req, res) => {
    const body = z
      .strictObject({
        contentType: z.enum(UPLOAD_VIDEO_MIME),
        sizeBytes: z.number().int().min(1),
      })
      .parse(req.body);
    if (deps.store === undefined)
      throw new AppError(
        503,
        "UPLOADS_NOT_CONFIGURED",
        "Video upload is not switched on. Paste a YouTube link instead, or ask the technical owner to set up media storage.",
      );
    if (body.sizeBytes > deps.uploadMaxBytes)
      throw new AppError(
        413,
        "FILE_TOO_LARGE",
        `That video is larger than ${String(Math.floor(deps.uploadMaxBytes / 1_048_576))} MB. Compress it, or upload it to YouTube and paste the link.`,
      );
    const ext = UPLOAD_VIDEO_TYPES[body.contentType];
    const objectKey = `lesson-videos/${randomBytes(16).toString("hex")}.${ext}`;
    const uploadUrl = await deps.store.presign("PUT", objectKey, {
      expiresInSec: UPLOAD_TTL_SEC,
      contentType: body.contentType,
    });
    res.status(201).json({
      objectKey,
      uploadUrl,
      headers: { "Content-Type": body.contentType },
      expiresInSec: UPLOAD_TTL_SEC,
    });
  });

  const checkVideo = makeVideoChecker(deps);

  const conflict = (e: unknown): never => {
    if (e instanceof SlugTakenError)
      throw new AppError(
        409,
        "SLUG_TAKEN",
        "That web address name is already used. Choose another.",
      );
    throw e;
  };

  /** Slug that is free: tries `base`, `base-2`, `base-3`... */
  async function freeCourseSlug(base: string): Promise<string> {
    const existing = new Set<string>();
    for (let page = 1; page <= 20; page += 1) {
      const found = await repo.listCourses({ q: base, page, pageSize: 50 });
      for (const c of found.items) existing.add(c.slug);
      if (found.items.length < 50) break;
    }
    if (!existing.has(base)) return base;
    for (let n = 2; n < 1000; n += 1) {
      const candidate = `${base.slice(0, 74)}-${String(n)}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${base.slice(0, 66)}-${randomBytes(4).toString("hex")}`;
  }

  const lessonFieldsFor = (
    q: z.infer<typeof quickLesson>,
    sectionId: string,
    taken: Set<string>,
    video: LessonVideo,
    courseTitle: string,
  ): LessonFields => {
    const base = slugifyTitle(q.title, "lesson");
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base.slice(0, 74)}-${String(n)}`;
    taken.add(slug);
    return {
      sectionId,
      slug,
      title: q.title,
      summary:
        (q.summary ?? "").trim() === ""
          ? `${q.title} (${courseTitle})`.slice(0, 240)
          : (q.summary as string),
      kind: "video",
      required: q.required ?? true,
      isPreview: q.isPreview ?? false,
      video,
      body: [],
      competencies: [],
      resources: [],
    };
  };

  const courseView = async (course: Course) => {
    const [sections, lessons, categories, enrol] = await Promise.all([
      deps.catalogue.listSections(course.id),
      repo.listAllLessons(course.id),
      repo.listCategories(),
      deps.enrolments.statsByCourse(),
    ]);
    return {
      course,
      category: categories.find((c) => c.id === course.categoryId)?.name,
      sections,
      lessons,
      learners: enrol[course.id] ?? { active: 0, completed: 0, withdrawn: 0, locked: 0 },
    };
  };

  /** A lesson can go live when it has what its type needs (the same rule the console uses everywhere). */
  const lessonProblem = (l: Lesson): string | null =>
    l.kind === "video" && l.video === undefined
      ? "needs a video"
      : l.kind === "reading" && l.body.length === 0
        ? "needs text"
        : l.kind === "quiz" && l.quiz === undefined
          ? "needs questions"
          : l.kind === "assignment" && l.assignment === undefined
            ? "needs instructions"
            : null;

  // ----------------------------------------------------------------- a whole course from a few clicks
  router.post("/courses/quick", ...guards.with("courses:write"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const q = quickCourse.parse(req.body);
    const category = (await repo.listCategories()).find((c) => c.id === q.categoryId);
    if (category === undefined)
      throw new AppError(422, "VALIDATION_ERROR", "Choose a category for the course.");

    // Refuse before anything is created, so a missing agreement does not leave a half-built course.
    if (q.publish) await access.assertOwnerMayPublish(actor.user.id);
    const firstLesson = q.sections[0]?.lessons[0];
    const slug = await freeCourseSlug(slugifyTitle(q.title, "new-course"));
    const fields: CourseFields = {
      slug,
      categoryId: q.categoryId,
      title: q.title,
      summary:
        (q.summary ?? "").trim() !== ""
          ? (q.summary as string)
          : summaryFrom(firstLesson?.summary ?? "", `A video course: ${q.title}`, 200),
      description: [],
      level: q.level,
      language: q.language,
      order: 100,
      tags: [],
      outcomes: [],
      audience:
        (q.audience ?? "").trim() !== ""
          ? (q.audience as string)
          : `Anyone who wants to learn ${q.title}`.slice(0, 200),
      prerequisiteIds: [],
      instructors:
        (q.instructorName ?? "").trim() === ""
          ? []
          : [{ name: q.instructorName as string, title: "Instructor" }],
      unlockPolicy: q.unlockPolicy,
    };

    // Check every uploaded file before creating anything, so a missing file does not leave a half-built course.
    const videos = new Map<string, LessonVideo>();
    for (const [si, section] of q.sections.entries())
      for (const [li, lesson] of section.lessons.entries())
        videos.set(`${String(si)}.${String(li)}`, await checkVideo(lesson.video));

    const course = await repo
      .createCourse({ ...fields, ownerId: actor.user.id }, deps.now())
      .catch(conflict);
    const taken = new Set<string>();
    const lessonIds: string[] = [];
    for (const [si, section] of q.sections.entries()) {
      const created = await repo.createSection(course.id, section.title, undefined, deps.now());
      if (created === null) throw notFound();
      for (const [li, lesson] of section.lessons.entries()) {
        const made = await repo.createLesson(
          course.id,
          lessonFieldsFor(
            lesson,
            created.id,
            taken,
            videos.get(`${String(si)}.${String(li)}`) as LessonVideo,
            q.title,
          ),
          deps.now(),
        );
        if (made !== null) lessonIds.push(made.id);
      }
    }
    if (q.publish) {
      for (const id of lessonIds) await repo.setLessonStatus(id, "published", deps.now());
      await repo.setCourseStatus(course.id, "published", deps.now());
    }
    await actor.record("admin.course.create", {
      targetType: "course",
      targetId: course.id,
      detail: `quick: ${String(lessonIds.length)} lessons${q.publish ? ", published" : ""}`,
    });
    const fresh = (await repo.findCourseById(course.id)) as Course;
    res.status(201).json(await courseView(fresh));
  });

  // ----------------------------------------------------------------- add many lessons at once
  router.post("/courses/:id/lessons/bulk", ...guards.with("courses:write"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const id = idOf(req.params["id"]);
    const body = z
      .strictObject({
        sectionId: objectIdLike,
        lessons: z.array(quickLesson).min(1).max(100),
        publish: z.boolean().default(false),
      })
      .parse(req.body);
    const course = await access.course(actor.user, id);
    const existing = await repo.listAllLessons(id);
    const taken = new Set(existing.map((l) => l.slug));
    const resolved: LessonVideo[] = [];
    for (const l of body.lessons) resolved.push(await checkVideo(l.video));
    const created: Lesson[] = [];
    for (const [i, l] of body.lessons.entries()) {
      const made = await repo
        .createLesson(
          id,
          lessonFieldsFor(l, body.sectionId, taken, resolved[i] as LessonVideo, course.title),
          deps.now(),
        )
        .catch(conflict);
      if (made === null) throw notFound();
      created.push(made);
    }
    if (body.publish)
      for (const l of created) await repo.setLessonStatus(l.id, "published", deps.now());
    await actor.record("admin.lesson.create", {
      targetType: "course",
      targetId: id,
      detail: `bulk: ${String(created.length)} lessons`,
    });
    res.status(201).json(await courseView((await repo.findCourseById(id)) as Course));
  });

  // ----------------------------------------------------------------- one click: publish everything that is ready
  router.post("/courses/:id/publish-all", ...guards.with("courses:write"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const id = idOf(req.params["id"]);
    const course = await access.course(actor.user, id);
    const lessons = await repo.listAllLessons(id);
    const skipped: { title: string; reason: string }[] = [];
    let published = 0;
    for (const l of lessons) {
      const problem = lessonProblem(l);
      if (problem !== null) {
        if (l.status === "draft") skipped.push({ title: l.title, reason: problem });
        continue;
      }
      if (l.status === "draft") {
        await repo.setLessonStatus(l.id, "published", deps.now());
        published += 1;
      }
    }
    const live = (await repo.listAllLessons(id)).filter((l) => l.status === "published");
    const courseProblems = [
      ...(live.length === 0 ? ["Add at least one lesson with a video or text."] : []),
      ...(live.some((l) => l.required) ? [] : ["At least one lesson must be required."]),
      ...(await access.agreementProblems(course)),
    ];
    let courseLive = course.status === "published";
    if (courseProblems.length === 0 && !courseLive) {
      await repo.setCourseStatus(id, "published", deps.now());
      courseLive = true;
    }
    await actor.record("admin.course.update", {
      targetType: "course",
      targetId: id,
      detail: `publish-all: ${String(published)} lessons${courseLive ? ", course live" : ""}`,
    });
    res.json({
      ...(await courseView((await repo.findCourseById(id)) as Course)),
      result: { lessonsPublished: published, courseLive, skipped, problems: courseProblems },
    });
  });

  return router;
}
