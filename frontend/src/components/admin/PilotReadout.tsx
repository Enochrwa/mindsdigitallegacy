import { useState } from "react";
import { CheckCircle2, CircleHelp, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BarsChart } from "@/components/admin/Charts";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Notice,
  PageSkeleton,
  Panel,
  Stat,
} from "@/components/admin/ui";
import { formatDate, useAdminQuery } from "@/lib/admin";
import type { HealthMetric, Readout } from "@/lib/admin";
import { cn } from "@/lib/utils";

const RANGES = [7, 14, 30, 90] as const;
const FUNNEL = [
  "visit",
  "attributed",
  "qualified",
  "needs_review",
  "rejected",
  "unlocked",
] as const;

const STATUS = {
  good: { icon: CheckCircle2, label: "On track", cls: "text-emerald-700 dark:text-emerald-300" },
  warn: { icon: TriangleAlert, label: "Needs a look", cls: "text-amber-700 dark:text-amber-300" },
  unknown: { icon: CircleHelp, label: "Not measured yet", cls: "text-muted-foreground" },
} as const;

function Metric({ m }: { m: HealthMetric }) {
  const s = STATUS[m.status];
  const Icon = s.icon;
  return (
    <li className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm font-medium">{m.label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{m.value ?? "—"}</p>
      <p className={cn("mt-1 flex items-center gap-1.5 text-xs font-medium", s.cls)}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {s.label}
        <span className="font-normal text-muted-foreground"> · target: {m.target}</span>
      </p>
      <p className="mt-2 text-xs text-muted-foreground">{m.note}</p>
    </li>
  );
}

const rate = (v: number | null): string => (v === null ? "—" : `${String(v)}%`);

/** What the first cohort did, and whether the data can already choose between "invite 3" and "invite 5". */
export function PilotReadout() {
  const [days, setDays] = useState<number>(30);
  const query = useAdminQuery<Readout>("/pilot/readout", { days });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Plain counts from the platform, with the targets from the sprint backlog. Targets marked
          as placeholders should be reset after the first cohort. Email delivery and API speed are
          measured outside the app.
        </p>
        <div role="group" aria-label="Time range" className="flex gap-1">
          {RANGES.map((r) => (
            <Button
              key={r}
              size="sm"
              variant={days === r ? "default" : "outline"}
              aria-pressed={days === r}
              onClick={() => setDays(r)}
            >
              {r} days
            </Button>
          ))}
        </div>
      </div>

      {query.isPending ? (
        <PageSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Body data={query.data} />
      )}
    </div>
  );
}

function Body({ data }: { data: Readout }) {
  const funnel = FUNNEL.map((k) => ({
    label: k.replace("_", " "),
    value: data.funnel[k] ?? 0,
  }));
  const cmp = data.comparison;
  return (
    <>
      <section aria-labelledby="health-title">
        <h2 id="health-title" className="mb-3 text-base font-semibold">
          Health of the pilot
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.health.map((m) => (
            <Metric key={m.key} m={m} />
          ))}
        </ul>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Registered (all time)" value={data.accounts.registered} />
        <Stat
          label="Verified their email"
          value={data.accounts.verified}
          hint={`${rate(data.accounts.verifiedRate)} of registered`}
        />
        <Stat
          label="Referrers with a sign-up"
          value={data.referral.referrersWithInvites}
          hint={`Median counted sign-ups: ${data.referral.medianQualifiedPerReferrer ?? "—"}`}
        />
        <Stat
          label="Held or rejected"
          value={rate(data.referral.heldOrRejectedShare)}
          hint="Of referrals in this period"
        />
      </div>

      <Panel
        title="Invite 3 or invite 5?"
        description="The unlock-rule experiment. Each new referrer is given one number for good."
      >
        <Notice
          kind={
            cmp.verdict === "clear_difference" || cmp.verdict === "no_clear_difference"
              ? "success"
              : "info"
          }
        >
          {cmp.message}
        </Notice>
        {data.variants.length > 0 && (
          <div className="mt-4">
            <DataTable
              caption="Referral results by unlock number"
              rows={data.variants}
              rowKey={(v) => v.key}
              columns={[
                {
                  key: "v",
                  header: "Group",
                  cell: (v) => <span className="font-medium">{v.label}</span>,
                },
                { key: "r", header: "Referrers", cell: (v) => v.referrers },
                { key: "a", header: "Sign-ups", cell: (v) => v.attributed },
                { key: "q", header: "Counted", cell: (v) => v.qualified },
                {
                  key: "u",
                  header: "Unlocked",
                  cell: (v) => (
                    <>
                      {v.unlockedReferrers}
                      <span className="block text-xs text-muted-foreground">
                        {rate(v.unlockRate)}
                        {v.unlockInterval &&
                          ` (${String(v.unlockInterval[0])}–${String(v.unlockInterval[1])}%)`}
                      </span>
                    </>
                  ),
                },
                {
                  key: "s",
                  header: "Counted per referrer",
                  cell: (v) => v.signupsPerReferrer ?? "—",
                },
              ]}
            />
            <p className="mt-2 text-xs text-muted-foreground">
              Ranges are 95% intervals for the unlock rate: wide ranges mean too few people to tell.
              {cmp.pValue !== null &&
                ` Chance of a gap this big by luck alone: ${String(cmp.pValue)}.`}
            </p>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Referral funnel"
          description={`Events in the last ${String(data.days)} days.`}
        >
          <BarsChart title="Referral funnel" data={funnel} />
        </Panel>
        <Panel title="Learning" description="People with access to each course.">
          <DataTable
            caption="Course use"
            rows={data.courses}
            rowKey={(c) => c.slug}
            empty={<EmptyState title="No courses yet" />}
            columns={[
              { key: "t", header: "Course", cell: (c) => c.title },
              { key: "a", header: "With access", cell: (c) => c.withAccess },
              { key: "s", header: "Started", cell: (c) => rate(c.startRate) },
              { key: "c", header: "Completed", cell: (c) => rate(c.completionRate) },
              { key: "l", header: "Waiting", cell: (c) => c.locked },
            ]}
          />
        </Panel>
      </div>

      <Panel title="Feedback in this period">
        <p className="text-sm">
          {data.feedback.total === 0
            ? "No feedback yet."
            : `${String(data.feedback.total)} messages, ${String(data.feedback.byStatus.new)} not yet read.${
                data.feedback.ratingAverage === null
                  ? ""
                  : ` Average rating ${String(data.feedback.ratingAverage)} of 5 from ${String(data.feedback.ratingCount)} people.`
              }`}
        </p>
      </Panel>
      <p className="text-xs text-muted-foreground">
        Generated {formatDate(data.generatedAt, true)}.
      </p>
    </>
  );
}
