import { useEffect, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PageHero } from "@/components/site/Layout";
import { Notice } from "@/components/auth/AuthShell";
import { authHead, failureText } from "@/components/auth/helpers";
import { leaveOrganisation, myMemberships, setSharing } from "@/lib/delivery";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/account_/organisations")({
  head: authHead("My groups"),
  component: MyGroupsPage,
});

const KEY = ["my-organisations"];

function MyGroupsPage() {
  const session = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => {
    if (session.status === "anonymous") void navigate({ to: "/login", replace: true });
  }, [session.status, navigate]);

  const list = useQuery({
    queryKey: KEY,
    enabled: session.status === "authenticated",
    queryFn: async () => {
      const r = await myMemberships();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items.filter((m) => m.status === "joined");
    },
  });
  const change = useMutation({
    mutationFn: async (call: () => Promise<{ ok: boolean; reason?: string }>) => {
      const r = await call();
      if (!r.ok) throw new Error(r.reason ?? "unknown");
    },
    onSuccess: () => {
      setProblem("");
      setConfirming(null);
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: Error) => setProblem(failureText(e.message)),
  });

  return (
    <>
      <PageHero
        eyebrow="Account"
        title="My groups"
        text="Schools and companies that train you through Minds Digital Legacy. You decide what each one may see."
      />
      <div className="container-mdl max-w-3xl space-y-5 py-12">
        {problem !== "" ? <Notice kind="error">{problem}</Notice> : null}
        {list.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading…
          </p>
        ) : null}
        {list.isError ? <Notice kind="error">{failureText(list.error.message)}</Notice> : null}
        {list.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You are not in a group. If your school or company invited you, open the link in your
            invitation email.
          </p>
        ) : null}
        {list.data?.map((m) => (
          <section
            key={m.id}
            aria-labelledby={`g-${m.id}`}
            className="rounded-xl border border-border bg-card p-5"
          >
            <h2 id={`g-${m.id}`} className="text-lg font-semibold">
              {m.organisation.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {m.shareProgress
                ? `${m.organisation.name} can see your name, courses, quiz results and certificates.`
                : `${m.organisation.name} only knows that you joined.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={change.isPending}
                onClick={() => change.mutate(() => setSharing(m.id, !m.shareProgress))}
              >
                {m.shareProgress ? "Stop sharing my progress" : "Share my progress"}
              </Button>
              {confirming === m.id ? (
                <>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={change.isPending}
                    onClick={() => change.mutate(() => leaveOrganisation(m.id))}
                  >
                    Yes, leave the group
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setConfirming(m.id)}>
                  Leave this group
                </Button>
              )}
            </div>
            {confirming === m.id ? (
              <p className="mt-2 text-xs text-muted-foreground">
                You keep your own progress and certificates. You lose any course access this group
                gave you.
              </p>
            ) : null}
          </section>
        ))}
        <p className="text-sm">
          <Link to="/account" className="text-primary hover:underline">
            Back to my account
          </Link>
        </p>
      </div>
    </>
  );
}
