import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Pagination,
  Panel,
  SelectFilter,
  StatusBadge,
  inputCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Page, ReviewItem } from "@/lib/admin";

export const Route = createFileRoute("/admin/assignments")({ component: AssignmentsPage });

const PAGE_SIZE = 10;

function ReviewCard({ item }: { item: ReviewItem }) {
  const { run, busy } = useAdminAction();
  const [feedback, setFeedback] = useState(item.feedback ?? "");
  const [error, setError] = useState<string | null>(null);
  const decide = async (decision: "accepted" | "needs_revision") => {
    setError(null);
    if (decision === "needs_revision" && feedback.trim() === "") {
      setError("Tell the learner what to change before asking for a revision.");
      return;
    }
    await run(
      () =>
        adminApi.post(`/assignments/${item.id}/review`, {
          decision,
          ...(feedback.trim() === "" ? {} : { feedback: feedback.trim() }),
        }),
      {
        success: decision === "accepted" ? "Accepted." : "Sent back with feedback.",
        refresh: ["/assignments"],
      },
    );
  };
  return (
    <Panel
      title={`${item.learnerName}: ${item.lesson.title}`}
      description={`${item.course.title} · sent ${formatDate(item.submittedAt)} · version ${String(item.revision)}`}
      actions={<StatusBadge value={item.status} />}
    >
      <details className="mb-3 text-sm">
        <summary className="cursor-pointer font-medium">What the learner was asked</summary>
        <p className="mt-2 whitespace-pre-line text-muted-foreground">{item.lesson.instructions}</p>
      </details>
      {item.text ? (
        <pre className="mb-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">
          {item.text}
        </pre>
      ) : null}
      {item.link ? (
        <p className="mb-3 text-sm">
          Link:{" "}
          <a
            className="break-all text-primary underline"
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
          >
            {item.link}
          </a>
        </p>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Field label="Feedback to the learner (they will see this)">
        <textarea
          className={`${inputCls} min-h-20`}
          maxLength={1000}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void decide("accepted")}>
          Accept
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void decide("needs_revision")}>
          Ask for changes
        </Button>
      </div>
    </Panel>
  );
}

function AssignmentsPage() {
  const [status, setStatus] = useState("submitted");
  const [page, setPage] = useState(1);
  const query = useAdminQuery<Page<ReviewItem>>("/assignments", {
    status,
    page,
    pageSize: PAGE_SIZE,
  });
  return (
    <>
      <PageHeader
        title="Assignments"
        description="Work learners have sent in, oldest first. Accepting finishes the lesson for the learner."
      />
      <div className="mb-4">
        <SelectFilter
          label="Show"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          allLabel="Everything"
          options={["submitted", "needs_revision", "accepted"]}
        />
      </div>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data && query.data.items.length === 0 ? (
        <EmptyState title="Nothing waiting" text="New submissions appear here." />
      ) : (
        <div className="space-y-4">
          {query.data?.items.map((i) => (
            <ReviewCard key={`${i.id}-${String(i.revision)}-${i.status}`} item={i} />
          ))}
        </div>
      )}
      {query.data ? (
        <Pagination page={page} pageSize={PAGE_SIZE} total={query.data.total} onPage={setPage} />
      ) : null}
    </>
  );
}
