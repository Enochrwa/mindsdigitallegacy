import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { PageHero } from "@/components/site/Layout";
import { ApplyForm } from "@/components/internships/ApplyForm";
import { PostingCard } from "@/components/internships/PostingCard";
import { SaveButton } from "@/components/internships/SaveButton";
import {
  COMPENSATION_LABEL,
  DEPARTMENT_LABEL,
  MODE_LABEL,
  dateText,
  deadlinePassed,
  deadlineText,
  opensLater,
  usePosting,
  workload,
} from "@/lib/internships";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/internships/$slug")({
  head: () => ({
    meta: [
      { title: "Internship | Minds Digital Legacy" },
      {
        name: "description",
        content: "Details of a supervised internship at Minds Digital Legacy.",
      },
    ],
  }),
  component: PostingPage,
});

function PostingPage() {
  const { slug } = Route.useParams();
  const session = useSession();
  const query = usePosting(
    slug,
    session.status === "authenticated" ? session.user.email : "anonymous",
  );

  if (query.isPending) {
    return (
      <div className="container-mdl py-20">
        <p role="status" className="text-muted-foreground">
          Loading…
        </p>
      </div>
    );
  }
  if (query.isError || query.data === undefined) {
    return (
      <div className="container-mdl py-20 text-center">
        <h1 className="text-2xl font-bold text-primary">This internship is not available</h1>
        <p className="mt-2 text-muted-foreground">
          It may have closed or the link may be wrong. See what is open now.
        </p>
        <Link to="/internships" className="mt-4 inline-block font-medium text-primary underline">
          All internships
        </Link>
      </div>
    );
  }

  const { posting: p, similar, applied } = query.data;
  return (
    <>
      <PageHero eyebrow={DEPARTMENT_LABEL[p.department]} title={p.title} text={p.summary} />
      <div className="container-mdl grid gap-10 py-12 lg:grid-cols-[1fr_28rem]">
        <article>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/internships"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> All internships
            </Link>
            <SaveButton key={p.slug} slug={p.slug} title={p.title} saved={p.saved} />
          </div>

          <dl className="grid gap-4 rounded-xl border border-border bg-muted p-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-primary">Where</dt>
              <dd>
                {MODE_LABEL[p.mode]} · {p.location}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-primary">Time</dt>
              <dd>{workload(p)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-primary">Pay</dt>
              <dd>
                {COMPENSATION_LABEL[p.compensation]}
                {p.compensationNote !== "" && <span className="block">{p.compensationNote}</span>}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-primary">Places and deadline</dt>
              <dd>
                {String(p.slots)} {p.slots === 1 ? "place" : "places"} · {deadlineText(p.closesAt)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-primary">Minimum age</dt>
              <dd>{String(p.minAge)}</dd>
            </div>
            {p.startsOn && (
              <div>
                <dt className="font-semibold text-primary">Planned start</dt>
                <dd>{dateText(p.startsOn)}</dd>
              </div>
            )}
          </dl>

          {p.match && p.skills.length > 0 && (
            <div className="mt-5 rounded-xl border border-accent bg-accent/10 p-5 text-sm">
              <p className="font-semibold text-primary">
                Your skills match: {String(p.match.percent)}%
              </p>
              {p.match.matched.length > 0 && (
                <p className="mt-1">You have: {p.match.matched.join(", ")}</p>
              )}
              {p.match.missing.length > 0 && (
                <p className="mt-1 text-muted-foreground">
                  Worth learning: {p.match.missing.join(", ")}. You can still apply.
                </p>
              )}
            </div>
          )}

          <h2 className="mt-8 text-xl font-bold text-primary">About the role</h2>
          <p className="mt-2 whitespace-pre-line text-muted-foreground">{p.description}</p>

          <h2 className="mt-8 text-xl font-bold text-primary">What we are looking for</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {p.requirements.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>

          <h2 className="mt-8 text-xl font-bold text-primary">What you will learn</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {p.learningGoals.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>

          {p.skills.length > 0 && (
            <>
              <h2 className="mt-8 text-xl font-bold text-primary">Skills</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {p.skills.map((skill) => (
                  <li key={skill} className="rounded-full bg-muted px-3 py-1 text-sm">
                    {skill}
                  </li>
                ))}
              </ul>
            </>
          )}
          {[
            { title: "What you will do", items: p.responsibilities },
            { title: "Who can apply", items: p.whoCanApply },
            { title: "What you get", items: p.perks },
          ].map(
            (section) =>
              section.items.length > 0 && (
                <section key={section.title}>
                  <h2 className="mt-8 text-xl font-bold text-primary">{section.title}</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ),
          )}

          <p className="mt-8 rounded-md border border-border bg-muted p-4 text-sm">{p.notice}</p>
        </article>
        <aside>
          {opensLater(p) || deadlinePassed(p) ? (
            <div className="rounded-xl border border-border bg-card p-6 shadow-card">
              <h2 className="text-xl font-bold text-primary">
                {deadlinePassed(p) ? "Applications have closed" : "Applications open soon"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {deadlinePassed(p)
                  ? "This internship is no longer accepting applications."
                  : `You can apply from ${dateText(p.opensAt)}. Come back then.`}
              </p>
            </div>
          ) : (
            <ApplyForm key={p.slug} posting={p} applied={applied} />
          )}
        </aside>
      </div>
      {similar.length > 0 && (
        <section className="container-mdl pb-16" aria-labelledby="similar-heading">
          <h2 id="similar-heading" className="text-2xl font-bold text-primary">
            Similar internships
          </h2>
          <div className="mt-5 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {similar.map((s) => (
              <PostingCard key={s.id} posting={s} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
