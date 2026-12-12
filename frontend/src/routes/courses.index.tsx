import { useLocale } from "@/lib/locale-context";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHero } from "@/components/site/Layout";
import { CourseCardView } from "@/components/academy/CourseCardView";
import { Link } from "@tanstack/react-router";
import { LEVEL_LABEL, academyApi, suggestStart } from "@/lib/academy";
import { useSession } from "@/lib/session";
import type { Level } from "@/lib/academy";
import { failureText } from "@/components/auth/helpers";

export const Route = createFileRoute("/courses/")({
  head: () => ({
    meta: [
      { title: "Courses | Minds Digital Legacy" },
      {
        name: "description",
        content: "Free, practical digital skills courses you can take at your own pace.",
      },
    ],
  }),
  component: CataloguePage,
});

function CataloguePage() {
  const { t } = useLocale();
  const [category, setCategory] = useState<string>("");
  const [level, setLevel] = useState<Level | "">("");
  const query = useQuery({
    queryKey: ["catalogue", category, level],
    queryFn: async () => {
      const r = await academyApi.catalogue({
        ...(category ? { category } : {}),
        ...(level ? { level } : {}),
      });
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const session = useSession();
  const mine = useQuery({
    queryKey: ["learning"],
    enabled: session.status === "authenticated",
    queryFn: async () => {
      const r = await academyApi.learning();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items;
    },
  });
  const start =
    session.status === "authenticated" && query.data
      ? suggestStart(
          query.data.courses,
          session.user.skillLevel,
          new Set((mine.data ?? []).map((i) => i.course.slug)),
        )
      : undefined;
  const select = "rounded-md border border-input bg-background px-3 py-2 text-sm";
  return (
    <>
      <PageHero
        eyebrow={t("courses.eyebrow")}
        title={t("courses.title")}
        text={t("courses.text")}
      />
      <section className="container-mdl py-12">
        {start ? (
          <aside
            aria-label="Suggested course"
            className="mb-8 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm"
          >
            <p className="font-semibold">Start here</p>
            <p className="mt-1">
              Based on where you said you are starting from:{" "}
              <Link
                to="/courses/$slug"
                params={{ slug: start.slug }}
                className="font-medium underline"
              >
                {start.title}
              </Link>
              .
            </p>
          </aside>
        ) : null}
        <div className="mb-8 flex flex-wrap gap-4">
          <label className="text-sm">
            <span className="mr-2 font-medium">{t("courses.topic")}</span>
            <select
              className={select}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">{t("courses.allTopics")}</option>
              {query.data?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mr-2 font-medium">{t("courses.level")}</span>
            <select
              className={select}
              value={level}
              onChange={(e) => setLevel(e.target.value as Level | "")}
            >
              <option value="">{t("courses.allLevels")}</option>
              {(Object.keys(LEVEL_LABEL) as Level[]).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {query.isPending ? (
          <p role="status" className="text-muted-foreground">
            {t("courses.loading")}
          </p>
        ) : null}
        {query.isError ? (
          <p role="alert" className="text-destructive">
            {failureText(query.error.message)}
          </p>
        ) : null}
        {query.data && query.data.courses.length === 0 ? (
          <p className="text-muted-foreground">{t("courses.empty")}</p>
        ) : null}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {query.data?.courses.map((c) => (
            <CourseCardView key={c.slug} course={c} />
          ))}
        </div>
      </section>
    </>
  );
}
