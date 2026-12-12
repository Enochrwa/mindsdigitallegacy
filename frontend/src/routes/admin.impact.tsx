import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Pagination,
  inputCls,
  selectCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, impactExportUrl, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Page } from "@/lib/admin";
import { formatFigure } from "@/lib/impact";
import type { ImpactEntry, ImpactReport } from "@/lib/impact";

export const Route = createFileRoute("/admin/impact")({ component: ImpactPage });

function ImpactPage() {
  const query = useAdminQuery<{ report: ImpactReport }>("/impact");
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const response = await fetch(impactExportUrl(), { credentials: "include" });
      if (!response.ok) {
        toast.error("The export failed. Please try again.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "mdl-impact.csv";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Impact"
        description="What MDL has delivered, counted from our own records. Each figure says where it comes from. Figures typed in by staff are marked and are not verified by the system."
        actions={
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void download()}>
            <Download className="mr-1 h-4 w-4" aria-hidden /> Export CSV
          </Button>
        }
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Counting...
        </p>
      ) : (
        <div className="space-y-8">
          {query.data.report.sections.map((s) => (
            <section key={s.key} aria-labelledby={`imp-${s.key}`}>
              <h2 id={`imp-${s.key}`} className="mb-3 text-lg font-semibold">
                {s.title}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {s.figures.map((f) => (
                  <div key={f.key} className="rounded-lg border border-border p-4">
                    <p className="text-sm text-muted-foreground">{f.label}</p>
                    <p
                      className={
                        f.value === null
                          ? "mt-1 text-lg font-medium text-muted-foreground"
                          : "mt-1 text-3xl font-bold text-primary"
                      }
                    >
                      {formatFigure(f)}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {f.basis === "staff_entered" ? (
                        <span className="mr-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-800 dark:text-amber-300">
                          Entered by staff
                        </span>
                      ) : null}
                      Source: {f.source}
                    </p>
                    {f.note ? <p className="mt-1 text-xs text-muted-foreground">{f.note}</p> : null}
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">
            As of {formatDate(query.data.report.generatedAt, true)}.
          </p>
          <Entries />
        </div>
      )}
    </>
  );
}

const KIND_LABEL = {
  time_saved_hours: "Hours saved",
  cost_saved_rwf: "Cost saved (RWF)",
} as const;

function Entries() {
  const [page, setPage] = useState(1);
  const [remove, setRemove] = useState<ImpactEntry | null>(null);
  const { run, busy } = useAdminAction();
  const list = useAdminQuery<Page<ImpactEntry>>("/impact/entries", { page, pageSize: 10 });
  const [f, setF] = useState({ kind: "time_saved_hours", amount: "", description: "", basis: "" });
  const amount = Number(f.amount);
  const valid =
    Number.isFinite(amount) &&
    amount > 0 &&
    f.description.trim().length >= 10 &&
    f.basis.trim().length >= 10;

  return (
    <section aria-labelledby="imp-entries" className="space-y-3 border-t border-border pt-6">
      <h2 id="imp-entries" className="text-lg font-semibold">
        Time or cost saved: entries
      </h2>
      <Notice kind="info">
        Nothing in the system can measure these. Enter a figure only when you can show how it was
        worked out, for example from a client's own numbers. The working is kept with the entry.
      </Notice>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="What was saved">
          <select
            className={selectCls}
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value })}
          >
            <option value="time_saved_hours">Hours</option>
            <option value="cost_saved_rwf">Cost in RWF</option>
          </select>
        </Field>
        <Field label="Amount">
          <input
            className={inputCls}
            inputMode="decimal"
            value={f.amount}
            onChange={(e) => setF({ ...f, amount: e.target.value })}
          />
        </Field>
        <Field label="What changed for the client" className="sm:col-span-2">
          <input
            className={inputCls}
            value={f.description}
            maxLength={300}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        <Field label="How the number was worked out" className="sm:col-span-2">
          <input
            className={inputCls}
            value={f.basis}
            maxLength={500}
            onChange={(e) => setF({ ...f, basis: e.target.value })}
          />
        </Field>
      </div>
      <Button
        disabled={busy || !valid}
        onClick={async () => {
          const r = await run(
            () =>
              adminApi.post("/impact/entries", {
                kind: f.kind,
                amount,
                description: f.description.trim(),
                basis: f.basis.trim(),
              }),
            { success: "Entry added.", refresh: ["/impact"] },
          );
          if (r.ok) setF({ kind: f.kind, amount: "", description: "", basis: "" });
        }}
      >
        Add entry
      </Button>

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Impact entries"
            loading={list.isPending}
            rows={list.data?.items}
            rowKey={(e) => e.id}
            empty={
              <EmptyState
                title="No entries yet"
                text="Saved time and cost figures will appear here."
              />
            }
            columns={[
              { key: "k", header: "Kind", cell: (e) => KIND_LABEL[e.kind] },
              { key: "a", header: "Amount", cell: (e) => e.amount.toLocaleString("en-GB") },
              { key: "d", header: "What changed", cell: (e) => e.description },
              { key: "b", header: "Working", cell: (e) => e.basis },
              { key: "r", header: "Entered", cell: (e) => formatDate(e.recordedAt) },
              {
                key: "x",
                header: "",
                cell: (e) => (
                  <Button size="sm" variant="ghost" onClick={() => setRemove(e)}>
                    Delete
                  </Button>
                ),
              },
            ]}
          />
          {list.data ? (
            <Pagination page={page} pageSize={10} total={list.data.total} onPage={setPage} />
          ) : null}
        </>
      )}
      <ConfirmDialog
        open={remove !== null}
        onOpenChange={(o) => !o && setRemove(null)}
        title="Delete this entry?"
        description="The totals above will drop by this amount."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={async () => {
          await run(() => adminApi.del(`/impact/entries/${remove?.id ?? ""}`), {
            success: "Entry deleted.",
            refresh: ["/impact"],
          });
          setRemove(null);
        }}
      />
    </section>
  );
}
