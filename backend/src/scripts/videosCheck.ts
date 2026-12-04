/**
 * Lists lesson videos that will not play when embedded.
 *
 *   npm run videos:check          # videos in the database (what visitors see); needs MONGODB_URI
 *   npm run videos:check -- --file   # videos in content/academy.json
 */
/* eslint-disable no-console */
import { loadEnv, ConfigError } from "../config/env.js";
import { closeDb, connectDb } from "../db/connect.js";
import { loadAcademyContentSync } from "../modules/courses/content.load.js";
import { CourseModel, LessonModel } from "../modules/courses/courses.model.js";
import { checkVideos } from "../modules/courses/videos.check.js";
import type { LessonVideo } from "../modules/courses/videos.check.js";

function fromFile(): LessonVideo[] {
  return loadAcademyContentSync().courses.flatMap((course) =>
    course.sections.flatMap((section) =>
      section.lessons.flatMap((lesson) =>
        lesson.video === undefined
          ? []
          : [{ course: course.content.slug, lesson: lesson.slug, videoId: lesson.video.videoId }],
      ),
    ),
  );
}

async function fromDatabase(): Promise<LessonVideo[]> {
  const env = loadEnv();
  if (env.MONGODB_URI === undefined) throw new ConfigError(["MONGODB_URI is required"]);
  await connectDb(env.MONGODB_URI);
  try {
    const courses = await CourseModel.find().select("slug").lean();
    const slugs = new Map(courses.map((c) => [String(c._id), c.slug]));
    const lessons = await LessonModel.find({ status: "published" }).lean();
    return lessons.flatMap((l) =>
      l.video?.videoId
        ? [
            {
              course: slugs.get(String(l.courseId)) ?? "?",
              lesson: l.slug,
              videoId: l.video.videoId,
            },
          ]
        : [],
    );
  } finally {
    await closeDb();
  }
}

async function main(): Promise<void> {
  const videos = process.argv.includes("--file") ? fromFile() : await fromDatabase();
  if (videos.length === 0) {
    console.log(
      "No lesson has a video yet. Add video ids in the admin console, then run this again.",
    );
    process.exitCode = 1;
    return;
  }
  const problems = await checkVideos(videos);
  for (const p of problems) console.log(`${p.course}/${p.lesson} (${p.videoId}): ${p.reason}`);
  console.log(
    `${String(videos.length - problems.length)} of ${String(videos.length)} videos can be embedded.`,
  );
  if (problems.length > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "failed");
  process.exitCode = 1;
});
