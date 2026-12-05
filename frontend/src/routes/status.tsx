import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, WifiOff } from "lucide-react";
import { PageHero } from "@/components/site/Layout";
import { referralApi } from "@/lib/referrals";
import { STATE_COPY, statusApi } from "@/lib/support";
import type { ServiceState } from "@/lib/support";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "Service status | Minds Digital Legacy" },
      {
        name: "description",
        content:
          "Is Minds Digital Legacy working right now? Live status of sign-in, courses and accounts.",
      },
    ],
  }),
  component: StatusPage,
});

const LOOK: Record<ServiceState, { icon: typeof CheckCircle2; ring: string; text: string }> = {
  operational: {
    icon: CheckCircle2,
    ring: "border-emerald-500/50 bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  degraded: {
    icon: CircleAlert,
    ring: "border-amber-500/60 bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
  },
  unreachable: {
    icon: WifiOff,
    ring: "border-destructive/50 bg-destructive/10",
    text: "text-destructive",
  },
};

function StatusPage() {
  const status = useQuery({
    queryKey: ["status"],
    enabled: typeof window !== "undefined",
    refetchInterval: 30_000,
    staleTime: 15_000,
    queryFn: statusApi.get,
  });
  const site = useQuery({
    queryKey: ["site"],
    staleTime: 60_000,
    queryFn: async () => {
      const r = await referralApi.site();
      return r.ok ? r.data : null;
    },
  });
  const state = status.data?.state;
  const look = state ? LOOK[state] : null;
  const Icon = look?.icon;

  return (
    <>
      <PageHero
        eyebrow="Status"
        title="Is it working?"
        text="A live check of the service, refreshed every 30 seconds."
      />
      <section className="container-mdl max-w-3xl space-y-6 py-14">
        <div
          role="status"
          aria-live="polite"
          className={cn("rounded-2xl border p-6 shadow-sm", look?.ring ?? "border-border bg-card")}
        >
          {state === undefined || Icon === undefined || look === null ? (
            <p className="text-muted-foreground">Checking…</p>
          ) : (
            <div className="flex items-start gap-4">
              <Icon className={cn("mt-0.5 h-8 w-8 shrink-0", look.text)} aria-hidden />
              <div>
                <h2 className={cn("text-xl font-bold", look.text)}>{STATE_COPY[state].title}</h2>
                <p className="mt-1 text-sm text-foreground/80">{STATE_COPY[state].text}</p>
                {status.data?.checkedAt && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Last checked {new Date(status.data.checkedAt).toLocaleTimeString()}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {site.data?.announcement && (
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
            <p className="font-semibold text-primary">A message from the team</p>
            <p className="mt-1">{site.data.announcement}</p>
          </div>
        )}

        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {[
            { name: "Website", ok: true },
            { name: "Sign-in, courses and your account", ok: state === "operational" },
          ].map((row) => (
            <li key={row.name} className="flex items-center justify-between px-4 py-3 text-sm">
              <span>{row.name}</span>
              <span
                className={cn(
                  "font-medium",
                  row.ok
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-amber-700 dark:text-amber-300",
                )}
              >
                {state === undefined && row.name !== "Website"
                  ? "Checking…"
                  : row.ok
                    ? "Working"
                    : "Not working"}
              </span>
            </li>
          ))}
        </ul>

        <p className="text-sm text-muted-foreground">
          Something wrong that is not shown here? Tell us on the{" "}
          <Link to="/support" className="font-medium text-primary underline">
            support page
          </Link>
          .
        </p>
      </section>
    </>
  );
}
