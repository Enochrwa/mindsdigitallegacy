import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MemberAvatar } from "@/components/account/MemberCard";
import { categoryLine, placeLine } from "@/lib/profile";
import { PageHero } from "@/components/site/Layout";
import { api } from "@/lib/api";

export const Route = createFileRoute("/members/$username")({
  head: ({ params }) => ({
    meta: [
      { title: `@${params.username} | Minds Digital Legacy` },
      // Profiles are shown only as their owners allow; keep them out of search engines regardless.
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MemberProfile,
});

function MemberProfile() {
  const { username } = Route.useParams();
  const profile = useQuery({
    queryKey: ["profile", username],
    retry: false,
    queryFn: async () => {
      const r = await api.profiles.get(username);
      if (!r.ok) throw new Error(r.reason);
      return r.data.profile;
    },
  });

  if (profile.isPending) {
    return (
      <section className="container-mdl max-w-2xl py-16">
        <p className="text-sm text-muted-foreground" role="status">
          Loading…
        </p>
      </section>
    );
  }
  if (profile.isError) {
    // One message for "does not exist" and "not for you to see".
    return (
      <>
        <PageHero
          eyebrow="Members"
          title="Profile not available"
          text="This profile does not exist, or its owner has chosen not to share it with you."
        />
        <section className="container-mdl max-w-2xl py-10">
          <Link to="/members" className="font-medium text-primary underline">
            Search members
          </Link>
        </section>
      </>
    );
  }

  const p = profile.data;
  const place = placeLine(p);
  return (
    <section className="container-mdl max-w-2xl py-12">
      <div className="flex items-center gap-5">
        <MemberAvatar profile={p} size={88} />
        <div>
          <h1 className="text-3xl">{p.displayName}</h1>
          <p className="text-muted-foreground">@{p.username}</p>
          {p.online !== null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {p.online ? "Active now" : "Not active right now"}
            </p>
          )}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        {[categoryLine(p), place, p.organization].filter((x) => x !== null && x !== "").join(" · ")}
      </p>
      {p.bio !== null && <p className="mt-6 whitespace-pre-line">{p.bio}</p>}
      <Tags title="Skills" items={p.skills} />
      <Tags title="Interests" items={p.interests} />
      {(p.email !== null || p.phone !== null) && (
        <dl className="mt-6 space-y-1 text-sm">
          {p.email !== null && (
            <div>
              <dt className="inline text-muted-foreground">Email: </dt>
              <dd className="inline">{p.email}</dd>
            </div>
          )}
          {p.phone !== null && (
            <div>
              <dt className="inline text-muted-foreground">Phone: </dt>
              <dd className="inline">{p.phone}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

function Tags({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-6">
      <h2 className="text-sm font-semibold text-primary">{title}</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((t) => (
          <li key={t} className="rounded-full border border-border px-3 py-1 text-sm">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
