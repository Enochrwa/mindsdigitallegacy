import { describe, expect, it } from "vitest";
import { memoryObjectStore } from "../../testing/memory.store.js";
import { CSRF, harness } from "../../testing/harness.js";
import type { Resolution, YoutubeResolver } from "../media/youtube.resolve.js";
import { YoutubeResolveError } from "../media/youtube.resolve.js";
import { slugifyTitle, summaryFrom } from "./media.routes.js";

type H = ReturnType<typeof harness>;
type Staff = Awaited<ReturnType<H["staff"]>>;
const body = <T>(res: { body: unknown }): T => res.body as T;

const video = {
  videoId: "dQw4w9WgXcQ",
  title: "Git basics",
  description: "Learn Git. More text.",
  durationSec: 600,
  thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  channel: "MDL",
  embeddable: true,
};
const fakeYoutube: YoutubeResolver = {
  exact: false,
  resolve: (input) => {
    if (input.includes("evil"))
      return Promise.reject(
        new YoutubeResolveError("NOT_YOUTUBE", "That does not look like YouTube."),
      );
    const r: Resolution = { kind: "video", video };
    return Promise.resolve(r);
  },
};

async function categoryId(a: Staff): Promise<string> {
  const items = body<{ items: { id: string }[] }>(await a.get("/categories")).items;
  return items[0]?.id ?? "";
}

const yt = (id: string, durationSec = 300) => ({ provider: "youtube", videoId: id, durationSec });
const IDS = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"];

type View = {
  course: {
    id: string;
    slug: string;
    status: string;
    summary: string;
    stats: { lessonCount: number; totalDurationSec: number };
  };
  lessons: {
    id: string;
    slug: string;
    status: string;
    title: string;
    summary: string;
    video?: { provider: string; objectKey?: string; sizeBytes?: number };
  }[];
  sections: { id: string; title: string }[];
  result?: {
    lessonsPublished: number;
    courseLive: boolean;
    skipped: { title: string }[];
    problems: string[];
  };
};

describe("helpers", () => {
  it("makes safe slugs and short summaries", () => {
    expect(slugifyTitle("Intro to Git & GitHub!", "x")).toBe("intro-to-git-github");
    expect(slugifyTitle("Ikinyarwanda: Ibanze", "x")).toBe("ikinyarwanda-ibanze");
    expect(slugifyTitle("!!!", "fallback")).toBe("fallback");
    expect(slugifyTitle("é", "fallback")).toBe("fallback");
    expect(summaryFrom("Learn Git today. Then more.", "fb", 200)).toBe("Learn Git today.");
    expect(summaryFrom("see https://x.example/y", "Fallback title", 200)).toBe("Fallback title");
    expect(summaryFrom("a".repeat(400) + ".", "fb", 50).length).toBeLessThanOrEqual(50);
  });
});

describe("paste a YouTube link", () => {
  it("returns what the resolver found, for editors only", async () => {
    const t = harness({ youtube: fakeYoutube });
    const a = await t.staff("e@example.rw", ["editor"]);
    const res = await a.post("/youtube/resolve", { url: "https://youtu.be/dQw4w9WgXcQ" });
    expect(res.status).toBe(200);
    expect(body<Resolution>(res)).toMatchObject({ kind: "video", video: { title: "Git basics" } });

    const support = await t.staff("s@example.rw", ["support"]);
    expect(
      (await support.post("/youtube/resolve", { url: "https://youtu.be/dQw4w9WgXcQ" })).status,
    ).toBe(403);
  });

  it("explains a link that is not YouTube, and rejects stray fields", async () => {
    const t = harness({ youtube: fakeYoutube });
    const a = await t.staff("e@example.rw", ["editor"]);
    const res = await a.post("/youtube/resolve", { url: "https://evil.example/x" });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain("NOT_YOUTUBE");
    expect(
      (await a.post("/youtube/resolve", { url: "https://youtu.be/dQw4w9WgXcQ", extra: 1 })).status,
    ).toBe(400);
  });

  it("answers an unreachable or unknown YouTube with a specific, safe message (never a 5xx)", async () => {
    const failing = (code: "UNAVAILABLE" | "NOT_FOUND"): YoutubeResolver => ({
      exact: false,
      resolve: () => Promise.reject(new YoutubeResolveError(code, `Reason for ${code}.`)),
    });
    const a1 = await harness({ youtube: failing("UNAVAILABLE") }).staff("e@example.rw", ["editor"]);
    const busy = await a1.post("/youtube/resolve", { url: "dQw4w9WgXcQ" });
    expect(busy.status).toBe(424);
    expect(body<{ error: { code: string; message: string } }>(busy).error).toMatchObject({
      code: "YOUTUBE_UNAVAILABLE",
      message: "Reason for UNAVAILABLE.",
    });
    const a2 = await harness({ youtube: failing("NOT_FOUND") }).staff("e@example.rw", ["editor"]);
    const gone = await a2.post("/youtube/resolve", { url: "dQw4w9WgXcQ" });
    expect(gone.status).toBe(404);
    expect(JSON.stringify(gone.body)).toContain("YOUTUBE_NOT_FOUND");
  });

  it("reports whether the API key works, and why not", async () => {
    const t = harness({
      youtube: {
        ...fakeYoutube,
        exact: false,
        health: () => ({ mode: "public", apiConfigured: true, apiProblem: "Key is restricted." }),
      },
    });
    const a = await t.staff("e@example.rw", ["editor"]);
    const status = body<{
      youtube: { exact: boolean; mode: string; apiConfigured: boolean; apiProblem?: string };
    }>(await a.get("/media/status")).youtube;
    expect(status).toEqual({
      exact: false,
      mode: "public",
      apiConfigured: true,
      apiProblem: "Key is restricted.",
    });
  });

  it("needs a signed-in editor with two-step verification", async () => {
    const t = harness({ youtube: fakeYoutube });
    const res = await t.api
      .post("/api/v1/admin/youtube/resolve")
      .set(CSRF)
      .send({ url: "dQw4w9WgXcQ" });
    expect(res.status).toBe(401);
  });
});

describe("a whole course from a few clicks", () => {
  const quick = (categoryId: string, over: Record<string, unknown> = {}) => ({
    title: "Git & GitHub for beginners",
    categoryId,
    sections: [
      {
        title: "Lessons",
        lessons: [
          {
            title: "What is Git?",
            summary: "Version control in plain words.",
            video: yt(IDS[0] as string, 120),
          },
          { title: "What is Git?", video: yt(IDS[1] as string, 180) },
          { title: "Branching", video: yt(IDS[2] as string, 300) },
        ],
      },
    ],
    ...over,
  });

  it("builds the course, fills in the blanks and keeps slugs unique", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const res = await a.post("/courses/quick", quick(await categoryId(a)));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const v = body<View>(res);
    expect(v.course.slug).toBe("git-github-for-beginners");
    expect(v.course.status).toBe("draft");
    expect(v.lessons.map((l) => l.slug)).toEqual(["what-is-git", "what-is-git-2", "branching"]);
    expect(v.lessons.every((l) => l.status === "draft" && l.summary.length > 0)).toBe(true);
    expect(v.course.summary).toBeTruthy();
    expect(v.course.stats.totalDurationSec).toBe(0); // drafts do not count yet

    const again = body<View>(await a.post("/courses/quick", quick(await categoryId(a))));
    expect(again.course.slug).toBe("git-github-for-beginners-2");
  });

  it("can publish everything in the same step", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const v = body<View>(
      await a.post("/courses/quick", quick(await categoryId(a), { publish: true })),
    );
    expect(v.course.status).toBe("published");
    expect(v.lessons.every((l) => l.status === "published")).toBe(true);
    expect(v.course.stats.totalDurationSec).toBe(600);
    const visible = await t.api.get(`/api/v1/courses/${v.course.slug}`);
    expect(visible.status).toBe(200);
  });

  it("refuses bad input and creates nothing", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const before = body<{ total: number }>(await a.get("/courses")).total;
    const cat = await categoryId(a);
    expect((await a.post("/courses/quick", { ...quick(cat), categoryId: "nope" })).status).toBe(
      422,
    );
    expect((await a.post("/courses/quick", { ...quick(cat), sections: [] })).status).toBe(400);
    expect((await a.post("/courses/quick", quick(cat, { role: "admin" }))).status).toBe(400);
    expect(
      (
        await a.post("/courses/quick", {
          ...quick(cat),
          sections: [{ title: "S", lessons: [{ title: "L", video: yt("short") }] }],
        })
      ).status,
    ).toBe(400);
    expect(body<{ total: number }>(await a.get("/courses")).total).toBe(before);
  });

  it("adds many lessons to an existing course and publishes everything that is ready", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const made = body<View>(await a.post("/courses/quick", quick(await categoryId(a))));
    const id = made.course.id;
    const sectionId = made.sections[0]?.id as string;
    const more = await a.post(`/courses/${id}/lessons/bulk`, {
      sectionId,
      lessons: [{ title: "Merging", video: yt("ddddddddddd", 240) }],
    });
    expect(more.status, JSON.stringify(more.body)).toBe(201);
    expect(body<View>(more).lessons).toHaveLength(4);

    // A reading lesson with no text cannot go live, and must be reported rather than block the rest.
    const reading = await a.post(`/courses/${id}/lessons`, {
      sectionId,
      slug: "notes",
      title: "Notes",
      summary: "Written notes.",
      kind: "reading",
      required: false,
      isPreview: false,
      body: [],
      resources: [],
    });
    expect(reading.status).toBe(201);

    const done = body<View>(await a.post(`/courses/${id}/publish-all`));
    expect(done.result?.lessonsPublished).toBe(4);
    expect(done.result?.courseLive).toBe(true);
    expect(done.result?.skipped.map((s) => s.title)).toEqual(["Notes"]);
    expect(done.course.status).toBe("published");

    const repeat = body<View>(await a.post(`/courses/${id}/publish-all`));
    expect(repeat.result?.lessonsPublished).toBe(0);
  });

  it("does not publish an empty course", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const c = await a.post("/courses", {
      slug: "empty-one",
      categoryId: await categoryId(a),
      title: "Empty",
      summary: "Nothing here yet.",
      description: [],
      level: "beginner",
      language: "en",
      order: 1,
      tags: [],
      outcomes: [],
      audience: "Nobody",
      prerequisiteIds: [],
      instructors: [],
      unlockPolicy: { type: "open" },
    });
    const id = body<View>(c).course.id;
    const res = body<View>(await a.post(`/courses/${id}/publish-all`));
    expect(res.result?.courseLive).toBe(false);
    expect(res.result?.problems.length).toBeGreaterThan(0);
  });
});

describe("uploaded video files", () => {
  const upload = (a: Staff, over: Record<string, unknown> = {}) =>
    a.post("/media/video-upload", { contentType: "video/mp4", sizeBytes: 5_000_000, ...over });

  it("is off, with a helpful message, until media storage is set up", async () => {
    const t = harness();
    const a = await t.staff("e@example.rw", ["editor"]);
    const uploads = body<{ uploads: { enabled: boolean; missing?: string[] } }>(
      await a.get("/media/status"),
    ).uploads;
    expect(uploads.enabled).toBe(false);
    expect(uploads.missing).toContain("R2_BUCKET");
    const res = await upload(a);
    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).toContain("YouTube");
    expect((await a.post("/media/check", {})).status).toBe(503);
  });

  it("tests the bucket in one click: write, read, remove, and no leftovers", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    expect(
      body<{ uploads: { enabled: boolean; missing?: string[] } }>(await a.get("/media/status"))
        .uploads,
    ).toMatchObject({ enabled: true });
    const res = await a.post("/media/check", {});
    expect(res.status).toBe(200);
    expect(body<{ ok: boolean; steps: { step: string; ok: boolean }[] }>(res)).toEqual({
      ok: true,
      steps: [
        { step: "write", ok: true },
        { step: "read", ok: true },
        { step: "remove", ok: true },
      ],
    });
    expect(store.objects.size).toBe(0);
  });

  it("says which step of the bucket test failed", async () => {
    const store = memoryObjectStore();
    store.put = () => Promise.reject(new Error("denied"));
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    const res = await a.post("/media/check", {});
    expect(body<{ ok: boolean; steps: unknown[] }>(res)).toEqual({
      ok: false,
      steps: [{ step: "write", ok: false }],
    });
  });

  it("hands out a one-object upload address and checks type and size", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store, env: { VIDEO_UPLOAD_MAX_MB: "10" } });
    const a = await t.staff("e@example.rw", ["editor"]);
    const res = await upload(a);
    expect(res.status).toBe(201);
    const { objectKey, uploadUrl, headers } = body<{
      objectKey: string;
      uploadUrl: string;
      headers: Record<string, string>;
    }>(res);
    expect(objectKey).toMatch(/^lesson-videos\/[a-f0-9]{32}\.mp4$/);
    expect(uploadUrl).toContain(objectKey);
    expect(headers["Content-Type"]).toBe("video/mp4");

    expect((await upload(a, { contentType: "application/pdf" })).status).toBe(400);
    expect((await upload(a, { contentType: "video/x-msvideo" })).status).toBe(400);
    expect((await upload(a, { sizeBytes: 11 * 1_048_576 })).status).toBe(413);
    expect((await upload(a, { sizeBytes: 0 })).status).toBe(400);
  });

  async function lessonWithUpload(t: H, a: Staff, store: ReturnType<typeof memoryObjectStore>) {
    const made = body<View>(
      await a.post("/courses/quick", {
        title: "Uploads",
        categoryId: await categoryId(a),
        sections: [{ title: "S", lessons: [{ title: "Seed", video: yt("aaaaaaaaaaa") }] }],
      }),
    );
    const id = made.course.id;
    const { objectKey } = body<{ objectKey: string }>(await upload(a));
    return { made, id, sectionId: made.sections[0]?.id as string, objectKey, store, t };
  }

  it("refuses a lesson whose file never arrived, and accepts it once it did", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    const { id, sectionId, objectKey } = await lessonWithUpload(t, a, store);
    const lesson = {
      sectionId,
      slug: "recorded",
      title: "Recorded",
      summary: "A recorded lecture.",
      kind: "video",
      required: true,
      isPreview: false,
      video: {
        provider: "upload",
        objectKey,
        contentType: "video/mp4",
        sizeBytes: 1000,
        durationSec: 90,
      },
      body: [],
      resources: [],
    };
    const missing = await a.post(`/courses/${id}/lessons`, lesson);
    expect(missing.status).toBe(422);
    expect(JSON.stringify(missing.body)).toContain("UPLOAD_MISSING");

    store.upload(objectKey, 4_321_000, "video/mp4");
    const ok = await a.post(`/courses/${id}/lessons`, lesson);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const saved = body<{ lesson: { video: { sizeBytes: number } } }>(ok).lesson;
    expect(saved.video.sizeBytes).toBe(4_321_000); // the real size, not the browser's claim
  });

  it("rejects keys it did not issue", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    const { id, sectionId } = await lessonWithUpload(t, a, store);
    for (const objectKey of [
      "avatars/someone/photo.png",
      "../lesson-videos/x.mp4",
      "lesson-videos/short.mp4",
    ]) {
      const res = await a.post(`/courses/${id}/lessons`, {
        sectionId,
        slug: "x",
        title: "X",
        summary: "Summary here.",
        kind: "video",
        required: true,
        isPreview: false,
        video: {
          provider: "upload",
          objectKey,
          contentType: "video/mp4",
          sizeBytes: 5,
          durationSec: 5,
        },
        body: [],
        resources: [],
      });
      expect(res.status).toBe(400);
    }
  });

  it("plays only for learners with access, with a short-lived link and never the storage key", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    const { id, sectionId, objectKey } = await lessonWithUpload(t, a, store);
    store.upload(objectKey, 2_000_000, "video/mp4");
    const lesson = body<{ lesson: { id: string } }>(
      await a.post(`/courses/${id}/lessons`, {
        sectionId,
        slug: "recorded",
        title: "Recorded",
        summary: "A recorded lecture.",
        kind: "video",
        required: true,
        isPreview: false,
        video: {
          provider: "upload",
          objectKey,
          contentType: "video/mp4",
          sizeBytes: 1,
          durationSec: 90,
        },
        body: [],
        resources: [],
      }),
    ).lesson;
    await a.post(`/lessons/${lesson.id}/status`, { status: "published" });
    const course = body<View>(await a.get(`/courses/${id}`));
    await a.post(`/courses/${id}/status`, { status: "published" });

    const url = `/api/v1/courses/${course.course.slug}/lessons/recorded`;
    expect((await t.api.get(url)).status).toBe(401);

    const learner = await t.learner("l@example.rw");
    await t.api
      .post(`/api/v1/courses/${course.course.slug}/enrol`)
      .set(CSRF)
      .set("Cookie", learner.cookie);
    const res = await t.api.get(url).set("Cookie", learner.cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const v = body<{ lesson: { video: { provider: string; url: string; expiresAt: string } } }>(res)
      .lesson.video;
    expect(v.provider).toBe("upload");
    expect(v.url).toContain("method=GET");
    expect(v.url).toContain(objectKey); // the signed link names the one file
    expect(JSON.stringify(res.body)).not.toMatch(/objectKey|lesson-videos\/[a-f0-9]{32}\.mp4"/);
    expect(new Date(v.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("removes the file from the bucket when the video is replaced", async () => {
    const store = memoryObjectStore();
    const t = harness({ objectStore: store });
    const a = await t.staff("e@example.rw", ["editor"]);
    const { id, sectionId, objectKey } = await lessonWithUpload(t, a, store);
    store.upload(objectKey, 2_000_000, "video/mp4");
    const lesson = body<{ lesson: { id: string } }>(
      await a.post(`/courses/${id}/lessons`, {
        sectionId,
        slug: "recorded",
        title: "Recorded",
        summary: "A recorded lecture.",
        kind: "video",
        required: true,
        isPreview: false,
        video: {
          provider: "upload",
          objectKey,
          contentType: "video/mp4",
          sizeBytes: 1,
          durationSec: 90,
        },
        body: [],
        resources: [],
      }),
    ).lesson;
    expect(store.objects.has(objectKey)).toBe(true);
    const swap = await a.put(`/lessons/${lesson.id}`, { video: yt("eeeeeeeeeee", 60) });
    expect(swap.status, JSON.stringify(swap.body)).toBe(200);
    expect(store.objects.has(objectKey)).toBe(false);
  });
});
