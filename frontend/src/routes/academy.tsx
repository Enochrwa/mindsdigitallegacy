import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/site/Layout";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { CourseCardView } from "@/components/academy/CourseCardView";
import { StatusBadge } from "@/components/site/StatusBadge";
import { courseCategories, plannedCourses } from "@/lib/content";
import { academyApi } from "@/lib/academy";

export const Route = createFileRoute("/academy")({
  head: () => ({
    meta: [
      { title: "MDL Digital Training Academy | Minds Digital Legacy" },
      {
        name: "description",
        content:
          "Free, practical digital skills courses. See which courses are open now and which are coming soon.",
      },
      { property: "og:title", content: "MDL Digital Training Academy | Minds Digital Legacy" },
      {
        property: "og:description",
        content:
          "Free, practical digital skills courses. See which courses are open now and which are coming soon.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AcademyPage,
});

function AcademyPage() {
  // The published courses come from the API, so this page can never list a course that is not really there.
  const published = useQuery({
    queryKey: ["catalogue", "", ""],
    queryFn: async () => {
      const r = await academyApi.catalogue({});
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const courses = published.data?.courses ?? [];
  return (
    <>
      <PageHero
        eyebrow="MDL Digital Academy"
        title="Learn practical digital skills"
        text="Free courses you can take at your own pace, from your first computer lesson. More are on the way."
      />
      <section className="container-mdl py-16">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-bold text-primary">Courses you can take now</h2>
          <StatusBadge status="open" />
        </div>
        {published.isPending ? (
          <p role="status" className="mt-4 text-muted-foreground">
            Loading courses…
          </p>
        ) : courses.length > 0 ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <CourseCardView key={c.slug} course={c} />
            ))}
          </div>
        ) : (
          <p className="mt-4 text-muted-foreground">
            Open the{" "}
            <Link to="/courses" className="font-medium text-primary underline">
              course list
            </Link>{" "}
            to see what is available.
          </p>
        )}
      </section>
      <section className="container-mdl pb-16">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-bold text-primary">Planned courses</h2>
          <StatusBadge status="soon" />
        </div>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          These are not running yet. Tell us which ones you want and we will let you know when one
          opens.
        </p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {courseCategories.map((c) => {
            const planned = c.courses.filter((x) => x.status !== "open");
            if (planned.length === 0) return null;
            return (
              <div
                key={c.title}
                className="rounded-xl border border-border bg-card p-6 shadow-card"
              >
                <BookOpen className="h-7 w-7 text-accent" />
                <h3 className="mt-3 font-bold text-primary">{c.title}</h3>
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {planned.map((x) => (
                    <li key={x.name}>{x.name}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
      <section className="bg-muted py-16">
        <div className="container-mdl max-w-3xl">
          <SectionTitle
            eyebrow="Interest"
            title="Tell us what you want to learn"
            text="This does not reserve a seat. We use it to decide which course to open next, and we will only contact you about it."
          />
          <LeadForm
            form="academy"
            title="Course interest"
            submitLabel="Notify me"
            fields={[
              ...contactBasics,
              {
                name: "course",
                label: "Course you are interested in",
                type: "select",
                options: plannedCourses,
                required: true,
              },
              {
                name: "level",
                label: "Current level",
                type: "select",
                options: ["Beginner", "Intermediate", "Advanced"],
              },
              { name: "notes", label: "Anything we should know?", type: "textarea" },
            ]}
          />
        </div>
      </section>
    </>
  );
}
