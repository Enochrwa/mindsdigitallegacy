import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { LessonVideo } from "@/lib/academy";
import { YouTubeFacade } from "./YouTubeFacade";

/**
 * Plays whichever kind of video a lesson has. YouTube stays click-to-load (ADR-0005). An uploaded file uses the
 * browser's own player with a short-lived link; when the learner watches to the end, `onEnded` lets the page mark
 * the lesson complete for them.
 */
export function LessonPlayer({
  video,
  title,
  onEnded,
}: {
  video: LessonVideo;
  title: string;
  onEnded?: (() => void) | undefined;
}) {
  const [failed, setFailed] = useState(false);
  if (video.provider === "youtube") return <YouTubeFacade videoId={video.videoId} title={title} />;
  return (
    <div>
      <div className="overflow-hidden rounded-2xl bg-black shadow-lg ring-1 ring-black/10">
        {/* The link only works for a few hours and for this one file. */}
        <video
          key={video.url}
          className="aspect-video w-full"
          controls
          playsInline
          preload="metadata"
          controlsList="nodownload"
          aria-label={title}
          onEnded={onEnded}
          onError={() => setFailed(true)}
        >
          <source src={video.url} type={video.contentType} />
          Your browser cannot play this video.
        </video>
      </div>
      {failed && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          The video could not load. Refresh the page to get a fresh link.
        </p>
      )}
    </div>
  );
}
