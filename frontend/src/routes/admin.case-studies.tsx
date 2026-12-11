import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  Notice,
  PageHeader,
  Pagination,
  SelectFilter,
  StatusBadge,
  inputCls,
  selectCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Page } from "@/lib/admin";

export const Route = createFileRoute("/admin/case-studies")({ component: CaseStudiesPage });

const PAGE_SIZE = 25;
const METHODS = [
  ["written", "Signed letter or form"],
  ["email", "Email from the client"],
  ["signed_agreement", "Clause in the signed agreement"],
  ["other", "Something else (describe below)"],
] as const;

interface CaseStudyRow {
  id: string;
  slug: string;
  title: string;
  sector: string;
  summary: string;
  challenge?: string;
  approach?: string;
  result?: string;
  evidenceUrl?: string;
  clientName?: string;
  consent?: {
    givenBy: string;
    givenOn: string;
    method: string;
    reference?: string;
    allowsClientName: boolean;
    recordedAt: string;
    withdrawnAt?: string;
  };
  status: "draft" | "published";
  publishedAt?: string;
  version: number;
  updatedAt: string;
  publishProblems: string[];
}

function CaseStudiesPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CaseStudyRow | "new" | null>(null);
  const query = useAdminQuery<Page<CaseStudyRow>>("/case-studies", {
    status,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <PageHeader
        title="Case studies"
        description="Real work we may show on the public portfolio. A case study goes live only with the client's consent on record."
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="mr-1 h-4 w-4" aria-hidden /> New case study
          </Button>
        }
      />
      <FilterBar
        active={status !== ""}
        onReset={() => {
          setStatus("");
          setPage(1);
        }}
      >
        <SelectFilter
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={["draft", "published"]}
        />
      </FilterBar>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Case studies"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(c) => c.id}
            empty={
              <EmptyState
                title="No case studies yet"
                text="Add one after a client agrees to be featured."
              />
            }
            columns={[
              {
                key: "t",
                header: "Title",
                cell: (c) => (
                  <button
                    type="button"
                    className="text-left font-medium text-primary hover:underline"
                    onClick={() => setEditing(c)}
                  >
                    {c.title}
                  </button>
                ),
              },
              { key: "s", header: "Sector", cell: (c) => c.sector },
              {
                key: "st",
                header: "Status",
                cell: (c) => (
                  <>
                    <StatusBadge value={c.status} />
                    {c.consent?.withdrawnAt ? (
                      <span className="ml-1 text-xs text-destructive">consent withdrawn</span>
                    ) : null}
                  </>
                ),
              },
              {
                key: "c",
                header: "Consent",
                cell: (c) => (c.consent ? formatDate(c.consent.givenOn) : "none"),
              },
              { key: "u", header: "Updated", cell: (c) => formatDate(c.updatedAt) },
            ]}
          />
          {query.data ? (
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={query.data.total}
              onPage={setPage}
            />
          ) : null}
        </>
      )}
      {editing !== null ? (
        <CaseStudyDialog
          key={editing === "new" ? "new" : `${editing.id}-${String(editing.version)}`}
          row={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function CaseStudyDialog({ row, onClose }: { row: CaseStudyRow | null; onClose: () => void }) {
  const { run, busy } = useAdminAction();
  const [confirm, setConfirm] = useState<"withdraw" | "delete" | null>(null);
  const [f, setF] = useState({
    title: row?.title ?? "",
    sector: row?.sector ?? "",
    summary: row?.summary ?? "",
    challenge: row?.challenge ?? "",
    approach: row?.approach ?? "",
    result: row?.result ?? "",
    evidenceUrl: row?.evidenceUrl ?? "",
    clientName: row?.clientName ?? "",
  });
  const [c, setC] = useState({
    givenBy: row?.consent?.givenBy ?? "",
    givenOn: row?.consent?.givenOn ?? "",
    method: row?.consent?.method ?? "email",
    reference: row?.consent?.reference ?? "",
    allowsClientName: row?.consent?.allowsClientName ?? false,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const withdrawn = row?.consent?.withdrawnAt !== undefined;
  const published = row?.status === "published";
  const refresh = ["/case-studies"];

  const content = () => {
    const opt = (v: string): string | null => (v.trim() === "" ? null : v.trim());
    return {
      title: f.title.trim(),
      sector: f.sector.trim(),
      summary: f.summary.trim(),
      challenge: opt(f.challenge),
      approach: opt(f.approach),
      result: opt(f.result),
      evidenceUrl: opt(f.evidenceUrl),
      clientName: opt(f.clientName),
    };
  };
  const consentBody = () =>
    c.givenBy.trim() === "" || c.givenOn === ""
      ? undefined
      : {
          givenBy: c.givenBy.trim(),
          givenOn: c.givenOn,
          method: c.method,
          allowsClientName: c.allowsClientName,
          ...(c.reference.trim() === "" ? {} : { reference: c.reference.trim() }),
        };

  const save = async () => {
    if (row === null) {
      const body = content();
      const created = await run(
        () =>
          adminApi.post("/case-studies", {
            title: body.title,
            sector: body.sector,
            summary: body.summary,
            ...Object.fromEntries(
              Object.entries(body).filter(
                ([k, v]) => v !== null && !["title", "sector", "summary"].includes(k),
              ),
            ),
          }),
        { success: "Case study created.", refresh },
      );
      if (created.ok) onClose();
      return;
    }
    const consent = withdrawn ? undefined : consentBody();
    const result = await run(
      () =>
        adminApi.put(`/case-studies/${row.id}`, {
          version: row.version,
          ...content(),
          ...(consent ? { consent } : {}),
        }),
      { success: "Saved.", refresh },
    );
    if (result.ok) onClose();
  };

  const act = (path: string, success: string) =>
    run(() => adminApi.post(`/case-studies/${row?.id ?? ""}/${path}`), { success, refresh });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{row ? row.title : "New case study"}</DialogTitle>
          <DialogDescription>
            Write only what the client has agreed to share. Evidence must be something a visitor can
            check.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title">
            <input className={inputCls} value={f.title} maxLength={100} onChange={set("title")} />
          </Field>
          <Field label="Sector">
            <input className={inputCls} value={f.sector} maxLength={60} onChange={set("sector")} />
          </Field>
          <Field label="Summary (shown on the card)" className="sm:col-span-2">
            <textarea
              className={inputCls}
              rows={2}
              value={f.summary}
              maxLength={300}
              onChange={set("summary")}
            />
          </Field>
          <Field label="The challenge">
            <textarea
              className={inputCls}
              rows={3}
              value={f.challenge}
              maxLength={1500}
              onChange={set("challenge")}
            />
          </Field>
          <Field label="What we did">
            <textarea
              className={inputCls}
              rows={3}
              value={f.approach}
              maxLength={1500}
              onChange={set("approach")}
            />
          </Field>
          <Field label="The result" className="sm:col-span-2">
            <textarea
              className={inputCls}
              rows={2}
              value={f.result}
              maxLength={1000}
              onChange={set("result")}
            />
          </Field>
          <Field
            label="Link to evidence (https)"
            hint="The live product, a report or a testimonial."
          >
            <input
              className={inputCls}
              value={f.evidenceUrl}
              maxLength={300}
              onChange={set("evidenceUrl")}
            />
          </Field>
          <Field label="Client name" hint="Shown only if the consent below allows it.">
            <input
              className={inputCls}
              value={f.clientName}
              maxLength={120}
              onChange={set("clientName")}
            />
          </Field>
        </div>

        <fieldset className="space-y-3 rounded-lg border border-border p-3" disabled={withdrawn}>
          <legend className="px-1 text-sm font-semibold">Client consent</legend>
          {withdrawn ? (
            <Notice kind="error">
              The client withdrew consent on {formatDate(row?.consent?.withdrawnAt)}. This case
              study cannot be published.
            </Notice>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Who agreed">
              <input
                className={inputCls}
                value={c.givenBy}
                maxLength={100}
                onChange={(e) => setC({ ...c, givenBy: e.target.value })}
              />
            </Field>
            <Field label="Date they agreed">
              <input
                type="date"
                className={inputCls}
                value={c.givenOn}
                onChange={(e) => setC({ ...c, givenOn: e.target.value })}
              />
            </Field>
            <Field label="How we know">
              <select
                className={selectCls}
                value={c.method}
                onChange={(e) => setC({ ...c, method: e.target.value })}
              >
                {METHODS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Where the proof is kept"
              hint="A file name or email subject, not the proof itself."
            >
              <input
                className={inputCls}
                value={c.reference}
                maxLength={200}
                onChange={(e) => setC({ ...c, reference: e.target.value })}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={c.allowsClientName}
              onChange={(e) => setC({ ...c, allowsClientName: e.target.checked })}
            />
            The client agreed to be named
          </label>
        </fieldset>

        {row && !published && row.publishProblems.length > 0 ? (
          <Notice kind="info">
            Before publishing: {row.publishProblems.join(" ")} Save your changes first, then
            publish.
          </Notice>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            disabled={
              busy ||
              f.title.trim().length < 5 ||
              f.sector.trim().length < 2 ||
              f.summary.trim().length < 10
            }
            onClick={() => void save()}
          >
            {row ? "Save" : "Create draft"}
          </Button>
          {row && !published ? (
            <Button
              variant="outline"
              disabled={busy || row.publishProblems.length > 0}
              onClick={async () => {
                const r = await act("publish", "Published on the portfolio.");
                if (r.ok) onClose();
              }}
            >
              Publish
            </Button>
          ) : null}
          {row && published ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                const r = await act("unpublish", "Taken off the portfolio.");
                if (r.ok) onClose();
              }}
            >
              Unpublish
            </Button>
          ) : null}
          {row?.consent && !withdrawn ? (
            <Button variant="outline" disabled={busy} onClick={() => setConfirm("withdraw")}>
              The client withdrew consent
            </Button>
          ) : null}
          {row && !published ? (
            <Button variant="ghost" disabled={busy} onClick={() => setConfirm("delete")}>
              Delete draft
            </Button>
          ) : null}
        </div>
      </DialogContent>
      <ConfirmDialog
        open={confirm === "withdraw"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Record that the client withdrew consent?"
        description="It comes off the public site straight away and cannot be published again. If the client agrees later, make a new case study."
        confirmLabel="Withdraw consent"
        destructive
        busy={busy}
        onConfirm={async () => {
          await act("withdraw-consent", "Consent withdrawn and the case study unpublished.");
          onClose();
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this draft?"
        description="This removes the draft permanently."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={async () => {
          await run(() => adminApi.del(`/case-studies/${row?.id ?? ""}`), {
            success: "Draft deleted.",
            refresh,
          });
          onClose();
        }}
      />
    </Dialog>
  );
}
