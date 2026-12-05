import { z } from "zod";
import { AppError } from "../../core/errors.js";
import {
  UPLOAD_VIDEO_MIME,
  VIDEO_KEY_PATTERN,
  YOUTUBE_ID_PATTERN,
} from "../courses/courses.types.js";
import type { LessonVideo } from "../courses/courses.types.js";
import type { AdminDeps } from "./admin.context.js";

export const videoSchema = z.discriminatedUnion("provider", [
  z.strictObject({
    provider: z.literal("youtube"),
    videoId: z.string().regex(YOUTUBE_ID_PATTERN, "A YouTube video id is 11 characters"),
    durationSec: z.number().int().min(1).max(14_400),
  }),
  z.strictObject({
    provider: z.literal("upload"),
    objectKey: z.string().regex(VIDEO_KEY_PATTERN, "Not an uploaded lesson video"),
    contentType: z.enum(UPLOAD_VIDEO_MIME),
    sizeBytes: z.number().int().min(1),
    durationSec: z.number().int().min(1).max(14_400),
  }),
]);

export type VideoInput = z.infer<typeof videoSchema>;

/**
 * Turns what the console sent into what may be stored. YouTube videos pass straight through. An uploaded file must
 * really be in the bucket and fit the size limit; its true size replaces whatever the browser claimed.
 */
export function makeVideoChecker(deps: Pick<AdminDeps, "store" | "uploadMaxBytes">) {
  /** Checks an uploaded file really arrived and fits, and records its true size. Passes YouTube videos through. */
  return async function checkVideo(video: VideoInput): Promise<LessonVideo> {
    if (video.provider === "youtube") return video;
    if (deps.store === undefined)
      throw new AppError(503, "UPLOADS_NOT_CONFIGURED", "Video upload is not switched on.");
    const head = await deps.store.head(video.objectKey);
    if (head === null)
      throw new AppError(
        422,
        "UPLOAD_MISSING",
        "That video file did not finish uploading. Upload it again.",
      );
    if (head.size > deps.uploadMaxBytes) {
      await deps.store.delete(video.objectKey).catch(() => undefined);
      throw new AppError(413, "FILE_TOO_LARGE", "That video file is too large.");
    }
    return {
      provider: "upload",
      objectKey: video.objectKey,
      contentType: video.contentType,
      sizeBytes: head.size > 0 ? head.size : video.sizeBytes,
      durationSec: video.durationSec,
    };
  };
}
