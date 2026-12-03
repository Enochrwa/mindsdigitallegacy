import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHero } from "@/components/site/Layout";
import { MemberAvatar } from "@/components/account/MemberCard";
import { categoryLine, placeLine } from "@/lib/profile";
import { inputClass } from "@/components/auth/helpers";
import { api } from "@/lib/api";

export const Route = createFileRoute("/members/")({
  head: () => ({
    meta: [
      { title: "Members | Minds Digital Legacy" },
      { name: "description", content: "Find MDL members who chose to be found." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Members,
});

function Members() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // Search a moment after the person stops typing.
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text]);

  const found = useQuery({
    queryKey: ["members", q],
    enabled: q.length >= 2,
    queryFn: async () => {
      const r = await api.profiles.search(q);
      if (!r.ok) throw new Error(r.reason);
      return r.data.profiles;
    },
  });

  return (
    <>
      <PageHero
        eyebrow="Community"
        title="Members"
        text="Find people who chose to be found. Members control what their profile shows."
      />
      <section className="container-mdl max-w-2xl py-12">
        <label className="block text-sm font-semibold">
          Search by name or username
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type at least 2 letters"
            className={inputClass}
          />
        </label>
        <div className="mt-6" aria-live="polite">
          {q.length >= 2 && found.isPending && (
            <p className="text-sm text-muted-foreground">Searching…</p>
          )}
          {found.isError && (
            <p className="text-sm text-destructive">
              Search needs you to be signed in or has paused for a moment. Try again shortly.
            </p>
          )}
          {found.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No members found.</p>
          )}
          <ul className="divide-y divide-border">
            {found.data?.map((p) =>
              p.username === null ? null : (
                <li key={p.username}>
                  <Link
                    to="/members/$username"
                    params={{ username: p.username }}
                    className="flex items-center gap-4 py-3 hover:bg-muted/40"
                  >
                    <MemberAvatar profile={p} />
                    <span>
                      <span className="block font-semibold">{p.displayName}</span>
                      <span className="block text-sm text-muted-foreground">@{p.username}</span>
                      <span className="block text-xs text-muted-foreground">
                        {placeLine(p)}
                        {categoryLine(p) !== "" && ` · ${categoryLine(p)}`}
                      </span>
                    </span>
                  </Link>
                </li>
              ),
            )}
          </ul>
        </div>
      </section>
    </>
  );
}
