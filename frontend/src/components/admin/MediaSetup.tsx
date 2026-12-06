import { useState } from "react";
import type { ReactNode } from "react";
import {
  CircleAlert,
  CircleCheck,
  CirclePlay,
  CloudUpload,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminApi, failureMessage, useAdminQuery } from "@/lib/admin";
import { formatBytes } from "@/lib/video";
import type { MediaStatus, StorageCheck } from "@/lib/video";

/**
 * What the technical owner has to do to switch on file upload, in the order they do it. Shown wherever a person
 * reaches for "Upload" and cannot have it, so the answer is on the screen instead of in a document.
 */
export function UploadSetup({ missing }: { missing?: string[] | undefined }) {
  const settings = missing ?? [];
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <CloudUpload className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">Video upload is not switched on yet</p>
          <p className="mt-1 text-muted-foreground">
            YouTube links work already. To upload video files from a computer, the technical owner
            connects private file storage (Cloudflare R2). It takes about ten minutes.
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground marker:font-semibold marker:text-foreground">
            <li>
              On the API (Render), set{" "}
              {settings.length > 0
                ? settings.map((name, i) => (
                    <span key={name}>
                      {i > 0 && ", "}
                      <code className="rounded bg-background px-1 py-0.5 text-xs text-foreground">
                        {name}
                      </code>
                    </span>
                  ))
                : "the four R2 settings"}
              .
            </li>
            <li>
              In the bucket, add a CORS rule for this website. On the website build (Vercel), set{" "}
              <code className="rounded bg-background px-1 py-0.5 text-xs text-foreground">
                VITE_MEDIA_ORIGIN
              </code>{" "}
              to the bucket address.
            </li>
            <li>Redeploy both, then press “Test storage” on the Courses page.</li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Full steps with screenshots of each setting:{" "}
            <span className="font-medium">docs/14-media-storage.md</span>
          </p>
        </div>
      </div>
    </div>
  );
}

const STEP_LABEL = { write: "Write", read: "Read", remove: "Remove" } as const;

/** One click: the API writes, reads and removes a tiny test file in the bucket and reports each step. */
export function StorageTest() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<StorageCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await adminApi.post<StorageCheck>("/media/check", {});
    setBusy(false);
    if (res.ok) setResult(res.data);
    else setError(failureMessage(res));
  };

  return (
    <div className="mt-3 space-y-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run()}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
        {busy ? "Testing…" : "Test storage"}
      </Button>
      <div aria-live="polite">
        {error && (
          <p className="flex items-start gap-1.5 text-xs text-destructive">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {error}
          </p>
        )}
        {result && (
          <>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {(["write", "read", "remove"] as const).map((step) => {
                const found = result.steps.find((s) => s.step === step);
                const state = found === undefined ? "skipped" : found.ok ? "ok" : "failed";
                return (
                  <li
                    key={step}
                    className={`flex items-center gap-1 ${
                      state === "ok"
                        ? "text-success"
                        : state === "failed"
                          ? "text-destructive"
                          : "text-muted-foreground"
                    }`}
                  >
                    {state === "ok" ? (
                      <CircleCheck className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                    )}
                    {STEP_LABEL[step]}
                    <span className="sr-only">: {state}</span>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">
              {result.ok
                ? "Storage works. If an upload still fails in the browser, the bucket's CORS rule is the next thing to check."
                : "Storage did not answer correctly. Check the four R2 settings and the token's permissions."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

type Tone = "good" | "limited" | "off";

function SourceCard({
  icon: Icon,
  title,
  tone,
  label,
  children,
}: {
  icon: LucideIcon;
  title: string;
  tone: Tone;
  label: string;
  children?: ReactNode;
}) {
  const dot =
    tone === "good" ? "bg-success" : tone === "limited" ? "bg-amber-500" : "bg-muted-foreground/50";
  return (
    <div className="flex gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-accent">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm">
          <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
          {label}
        </p>
        {children}
      </div>
    </div>
  );
}

/**
 * Two cards above the course list: where lesson videos can come from, whether each works right now and, when it
 * does not, why. This is where "I cannot find how to upload a video" and "pasting a link fails" get answered.
 */
export function MediaStatusStrip({ canWrite }: { canWrite: boolean }) {
  const status = useAdminQuery<MediaStatus>("/media/status");
  const data = status.data;
  if (data === undefined) {
    return (
      <div className="mb-5 grid gap-3 md:grid-cols-2" aria-hidden>
        <div className="h-[84px] animate-pulse rounded-xl bg-muted" />
        <div className="h-[84px] animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }
  const yt = data.youtube;
  const up = data.uploads;
  return (
    <section aria-label="Where lesson videos come from" className="mb-5 grid gap-3 md:grid-cols-2">
      <SourceCard
        icon={CirclePlay}
        title="YouTube links"
        tone={yt.apiProblem === undefined ? "good" : "limited"}
        label={
          yt.apiProblem !== undefined
            ? "Working, reading public pages"
            : yt.exact
              ? "Ready · exact lengths"
              : "Ready"
        }
      >
        <p className="mt-1 text-xs text-muted-foreground">
          {yt.apiProblem !== undefined
            ? `The YouTube API key is not working: ${yt.apiProblem}`
            : yt.exact
              ? "Paste a video or a playlist of up to 100 videos."
              : "Paste a video or a playlist. Lengths come from YouTube's public pages; a YouTube API key makes this more reliable."}
        </p>
      </SourceCard>

      <SourceCard
        icon={CloudUpload}
        title="Upload video files"
        tone={up.enabled ? "good" : "off"}
        label={up.enabled ? `Ready · up to ${formatBytes(up.maxBytes)} each` : "Not switched on"}
      >
        {up.enabled ? (
          <>
            <p className="mt-1 text-xs text-muted-foreground">
              MP4, WebM or MOV, added from “Course from videos” or any lesson.
            </p>
            {canWrite && <StorageTest />}
          </>
        ) : (
          <details className="mt-1 text-xs">
            <summary className="cursor-pointer font-medium text-primary underline-offset-2 hover:underline">
              How to switch it on
            </summary>
            <div className="mt-2">
              <UploadSetup missing={up.missing} />
            </div>
          </details>
        )}
      </SourceCard>
    </section>
  );
}
