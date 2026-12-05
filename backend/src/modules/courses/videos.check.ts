/**
 * Asks YouTube whether each lesson video can be embedded (ADR-0005: unlisted videos, embedded on our site).
 * The oEmbed address needs no key. It answers 200 for public and unlisted videos that allow embedding, and
 * refuses private, removed or embedding-disabled ones. It cannot see age or country restrictions, so a
 * person must still press play once on the real domain.
 */
export interface LessonVideo {
  course: string;
  lesson: string;
  videoId: string;
}

export type VideoProblem = LessonVideo & { reason: string };

const REASONS: Record<number, string> = {
  400: "not a valid video",
  401: "private, or embedding is switched off",
  403: "embedding is not allowed",
  404: "not found (removed or wrong id)",
};

export async function checkVideos(
  videos: readonly LessonVideo[],
  fetchFn: typeof fetch = fetch,
): Promise<VideoProblem[]> {
  const problems: VideoProblem[] = [];
  for (const video of videos) {
    const watch = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`;
    try {
      const response = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) {
        problems.push({
          ...video,
          reason: REASONS[response.status] ?? `YouTube answered ${String(response.status)}`,
        });
      }
    } catch {
      problems.push({ ...video, reason: "could not reach YouTube" });
    }
  }
  return problems;
}
