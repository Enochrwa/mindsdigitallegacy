import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Blocks } from "@/components/academy/Blocks";
import { CourseOutline } from "@/components/academy/CourseOutline";
import { AssignmentPanel } from "@/components/academy/AssignmentPanel";
import { LessonPlayer } from "@/components/academy/LessonPlayer";
import { QuizPanel } from "@/components/academy/QuizPanel";
import { academyApi } from "@/lib/academy";
import { failureText } from "@/components/auth/helpers";

export const Route = createFileRoute("/courses/$slug/learn/$lessonSlug")({
  head: () => ({
    meta: [
      { title: "Lesson | Minds Digital Legacy" },
      { name: "robots", content: "noindex" },
      // Not "no-referrer": the embedded player needs an origin (ADR-0005).
      { name: "referrer", content: "strict-origin-when-cross-origin" },
    ],
  }),
  component: LessonPage,
});

function LessonPage() {
  const { slug, lessonSlug } = Route.useParams();
  const client = useQueryClient();
  const lesson = useQuery({
    queryKey: ["lesson", slug, lessonSlug],
    retry: false,
    queryFn: async () => {
      const r = await academyApi.lesson(slug, lessonSlug);
      if (!r.ok) throw new Error(r.reason);
      return r.data.lesson;
    },
  });
  const course = useQuery({
    queryKey: ["course", slug],
    staleTime: 60_000,
    queryFn: async () => {
      const r = await academyApi.course(slug);
      if (!r.ok) throw new Error(r.reason);
      return r.data.course;
    },
  });
  const enrolment = useQuery({
    queryKey: ["enrolment", slug],
    retry: false,
    queryFn: async () => {
      const r = await academyApi.enrolment(slug);
      if (!r.ok) throw new Error(r.reason);
      return r.data.enrolment;
    },
  });
  const navigate = useNavigate();
  const complete = useMutation({
    mutationFn: async (completed: boolean) => {
      const r = await academyApi.saveProgress(slug, lessonSlug, { completed });
      if (!r.ok) throw new Error(r.reason);
      return r.data.enrolment;
    },
    onSuccess: async (e) => {
      client.setQueryData(["enrolment", slug], e);
      await client.invalidateQueries({ queryKey: ["lesson", slug, lessonSlug] });
      await client.invalidateQueries({ queryKey: ["learning"] });
    },
  });

  if (lesson.isPending)
    return (
      <p role="status" className="container-mdl py-16 text-muted-foreground">
        Loading lesson…
      </p>
    );
  if (lesson.isError || !lesson.data) {
    const reason = lesson.error?.message;
    return (
      <div className="container-mdl max-w-xl py-16">
        <h1 className="text-2xl font-bold text-primary">
          {reason === "unauthenticated"
            ? "Sign in to open this lesson"
            : reason === "forbidden"
              ? "Enrol to open this lesson"
              : "Lesson not available"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {reason === "unauthenticated" || reason === "forbidden"
            ? "Free to join. Your progress is saved to your account."
            : failureText(reason ?? "unavailable")}
        </p>
        <div className="mt-6 flex gap-3">
          {reason === "unauthenticated" ? (
            <Button asChild variant="gold">
              <Link to="/login">Sign in</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link to="/courses/$slug" params={{ slug }}>
              Back to course
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const l = lesson.data;
  const done = l.progress?.status === "completed";
  // Quizzes and assignments are finished by their result, so there is no "mark complete" button for them.
  const assessed = l.kind === "quiz" || l.kind === "assignment";
  const canTrack = l.canTrackProgress && !assessed;
  const percent = enrolment.data?.progress.percent;
  const goNext = () =>
    l.next
      ? void navigate({
          to: "/courses/$slug/learn/$lessonSlug",
          params: { slug, lessonSlug: l.next.slug },
        })
      : void navigate({ to: "/courses/$slug", params: { slug } });
  /** Mark done, then move straight on: the two clicks people always make, as one. */
  const completeAndContinue = () => complete.mutate(true, { onSuccess: () => goNext() });
  const finished = enrolment.data?.status === "completed";

  return (
    <div className="container-mdl py-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/courses/$slug" params={{ slug }} className="hover:underline">
          {l.course.title}
        </Link>
        <span aria-hidden> / </span>
        <span>
          Lesson {l.position.index} of {l.position.total}
        </span>
      </nav>
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <article className="min-w-0">
          <h1 className="text-3xl font-bold leading-tight text-primary">{l.title}</h1>
          <p className="mt-2 text-muted-foreground">{l.summary}</p>

          {l.video ? (
            <div className="mt-6">
              <LessonPlayer
                video={l.video}
                title={l.title}
                onEnded={canTrack && !done ? () => complete.mutate(true) : undefined}
              />
            </div>
          ) : null}

          {l.body.length > 0 ? (
            <div className="mt-8">
              <Blocks blocks={l.body} />
            </div>
          ) : null}

          {l.quiz && l.quizState ? (
            <QuizPanel slug={slug} lessonSlug={lessonSlug} quiz={l.quiz} state={l.quizState} />
          ) : null}
          {l.assignment ? (
            <AssignmentPanel
              key={l.submission?.revision ?? 0}
              slug={slug}
              lessonSlug={lessonSlug}
              assignment={l.assignment}
              submission={l.submission}
            />
          ) : null}

          {l.transcript ? (
            <details className="mt-8 rounded-xl border border-border p-4">
              <summary className="cursor-pointer font-semibold">Transcript</summary>
              <div className="mt-3 space-y-3 text-sm">
                {l.transcript.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </details>
          ) : null}

          {l.resources.length > 0 ? (
            <section className="mt-8" aria-labelledby="res">
              <h2 id="res" className="font-semibold">
                Further reading
              </h2>
              <ul className="mt-2 list-disc pl-6 text-sm">
                {l.resources.map((r) => (
                  <li key={r.url}>
                    <a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">
                      {r.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {finished ? (
            <p className="mt-8 flex items-center gap-2 rounded-xl bg-accent/15 p-4 text-sm font-medium">
              <PartyPopper className="h-5 w-5 text-accent" aria-hidden /> You have finished every
              required lesson in this course. Well done!
            </p>
          ) : null}

          <div className="sticky bottom-0 -mx-4 mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/95 px-4 py-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:static sm:mx-0 sm:px-0 sm:backdrop-blur-none">
            {l.previous ? (
              <Button asChild variant="outline">
                <Link
                  to="/courses/$slug/learn/$lessonSlug"
                  params={{ slug, lessonSlug: l.previous.slug }}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                  Previous
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {canTrack ? (
              <div className="flex flex-wrap gap-2">
                {done ? (
                  <Button
                    variant="outline"
                    disabled={complete.isPending}
                    onClick={() => complete.mutate(false)}
                  >
                    <Check className="h-4 w-4" aria-hidden /> Completed (undo)
                  </Button>
                ) : (
                  <Button
                    variant="gold"
                    size="lg"
                    disabled={complete.isPending}
                    onClick={completeAndContinue}
                  >
                    <Check className="h-4 w-4" aria-hidden />
                    {l.next ? "Complete and continue" : "Complete lesson"}
                  </Button>
                )}
                {done && l.next ? (
                  <Button asChild variant="gold">
                    <Link
                      to="/courses/$slug/learn/$lessonSlug"
                      params={{ slug, lessonSlug: l.next.slug }}
                    >
                      Next lesson <ChevronRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : assessed ? (
              l.next && done ? (
                <Button asChild variant="gold">
                  <Link
                    to="/courses/$slug/learn/$lessonSlug"
                    params={{ slug, lessonSlug: l.next.slug }}
                  >
                    Next lesson <ChevronRight className="h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              ) : (
                <span />
              )
            ) : (
              <Button asChild variant="gold">
                <Link to="/courses/$slug" params={{ slug }}>
                  Enrol to track progress
                </Link>
              </Button>
            )}
            {!done && l.next ? (
              <Button asChild variant="ghost">
                <Link
                  to="/courses/$slug/learn/$lessonSlug"
                  params={{ slug, lessonSlug: l.next.slug }}
                >
                  Skip <ChevronRight className="h-4 w-4" aria-hidden />
                </Link>
              </Button>
            ) : (
              <span />
            )}
          </div>
          {complete.isError ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {failureText(complete.error.message)}
            </p>
          ) : null}
        </article>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          {course.data ? (
            <CourseOutline
              slug={slug}
              sections={course.data.sections}
              currentSlug={lessonSlug}
              percent={percent}
            />
          ) : null}
        </aside>
      </div>
    </div>
  );
}
