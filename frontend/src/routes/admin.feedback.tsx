import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/admin/meta";
import {
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  PageSkeleton,
  Pagination,
  SelectFilter,
  Stat,
  StatusBadge,
  inputCls,
} from "@/components/admin/ui";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  adminApi,
  formatDate,
  humanize,
  personLabel,
  useAdminAction,
  useAdminQuery,
} from "@/lib/admin";
import type { FeedbackList, FeedbackRow, FeedbackStatus } from "@/lib/admin";

export const Route = createFileRoute("/admin/feedback")({ component: FeedbackPage });

const TONE: Record<FeedbackStatus, "info" | "muted" | "good"> = {
  new: "info",
  seen: "muted",
  resolved: "good",
};

function FeedbackPage() {
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const query = useAdminQuery<FeedbackList>("/feedback", {
    status: status || undefined,
    category: category || undefined,
    page,
    pageSize: 15,
  });

  return (
    <>
      <PageHeader
        title="Feedback"
        description="What learners tell us from inside the product. Read it daily during the pilot, answer by email when it needs an answer, and mark what you have dealt with."
      />
      {query.isPending ? (
        <PageSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="All messages" value={query.data.summary.total} />
            <Stat
              label="Not read yet"
              value={query.data.summary.byStatus.new}
              tone={query.data.summary.byStatus.new > 0 ? "warn" : undefined}
            />
            <Stat label="Resolved" value={query.data.summary.byStatus.resolved} />
            <Stat
              label="Average rating"
              value={query.data.summary.ratingAverage ?? "—"}
              hint={`${String(query.data.summary.ratingCount)} ratings`}
            />
          </div>
          <FilterBar
            active={status !== "" || category !== ""}
            onReset={() => {
              setStatus("");
              setCategory("");
              setPage(1);
            }}
          >
            <SelectFilter
              label="Status"
              value={status}
              options={FEEDBACK_STATUSES}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
            />
            <SelectFilter
              label="Kind"
              value={category}
              options={FEEDBACK_CATEGORIES}
              onChange={(v) => {
                setCategory(v);
                setPage(1);
              }}
            />
          </FilterBar>
          {query.data.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-card">
              <EmptyState
                title="No feedback here"
                text="Learners can send feedback from the button at the bottom of every page once they are signed in."
              />
            </div>
          ) : (
            <ul className="space-y-3">
              {query.data.items.map((f) => (
                <FeedbackCard key={`${f.id}:${f.status}`} item={f} />
              ))}
            </ul>
          )}
          <Pagination page={page} pageSize={15} total={query.data.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}

function FeedbackCard({ item }: { item: FeedbackRow }) {
  const canManage = useCan("feedback:manage");
  const { run, busy } = useAdminAction();
  const [note, setNote] = useState(item.staffNote ?? "");
  const set = (status: FeedbackStatus) =>
    run(
      () =>
        adminApi.patch(`/feedback/${item.id}`, {
          status,
          ...(note.trim() === "" ? {} : { note: note.trim() }),
        }),
      { success: "Saved.", refresh: ["/feedback"] },
    );
  return (
    <li className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <StatusBadge value={item.status} tone={TONE[item.status]} />
        <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
          {humanize(item.category)}
        </span>
        {item.rating !== undefined && (
          <span
            className="inline-flex items-center gap-0.5"
            aria-label={`${String(item.rating)} out of 5`}
          >
            {Array.from({ length: 5 }, (_, i) => (
              <Star
                key={i}
                aria-hidden
                className={`h-3.5 w-3.5 ${i < (item.rating ?? 0) ? "fill-accent text-accent" : "text-border"}`}
              />
            ))}
          </span>
        )}
        <span>{formatDate(item.createdAt, true)}</span>
        <span>
          on <code>{item.path}</code>
        </span>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm">{item.message}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        From {personLabel(item.user)}
        {item.user.email && item.user.displayName ? ` (${item.user.email})` : ""}
      </p>
      {canManage && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-[14rem] flex-1 text-xs font-medium text-muted-foreground">
            Note for the team (never shown to the learner)
            <input
              className={inputCls}
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {FEEDBACK_STATUSES.filter((s) => s !== item.status).map((s) => (
            <Button key={s} size="sm" variant="outline" disabled={busy} onClick={() => void set(s)}>
              Mark {s}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
