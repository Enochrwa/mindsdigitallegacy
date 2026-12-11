import { useState } from "react";
import type { ReactNode } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNavigate } from "@tanstack/react-router";
import {
  ConfirmDialog,
  Field,
  Notice,
  Panel,
  StatusBadge,
  inputCls,
  selectCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction } from "@/lib/admin";
import { useProjectSave } from "./useProjectSave";
import type { ApiResult } from "@/lib/api";
import { BASE_URL, requestFile } from "@/lib/api";
import {
  BUDGET_BAND_LABEL,
  CLOSED_REASONS,
  CLOSED_REASON_LABEL,
  DOCUMENT_KIND_LABEL,
  MILESTONE_STATUSES,
  PROJECT_STATUSES,
  STAGES,
  STAGE_LABEL,
  STATUS_LABEL,
  TIMELINE_LABEL,
  documentProblem,
  formatRwf,
  formatSize,
  fromLines,
  mimeFor,
  newMilestoneId,
  parseAmount,
  toLines,
} from "@/lib/delivery";
import type {
  ClosedReason,
  DocumentKind,
  Milestone,
  ProjectDetail,
  ProjectDocument,
  Stage,
  StaffOption,
} from "@/lib/delivery";

const who = (p: ProjectDetail, id: string | undefined): string =>
  id === undefined ? "-" : (p.staffNames[id] ?? "Former staff member");

/* ----- Stage ----- */

export function StagePanel({ project }: { project: ProjectDetail }) {
  const { run, busy } = useAdminAction();
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState<ClosedReason>("completed");
  const [why, setWhy] = useState("");
  const move = (to: Stage, extra: Record<string, unknown> = {}) =>
    run(() => adminApi.post(`/projects/${project.id}/stage`, { to, ...extra }), {
      success: `Moved to ${STAGE_LABEL[to]}.`,
      refresh: ["/projects"],
    });
  const current = STAGES.indexOf(project.stage);
  const forward = project.nextStages.filter((s) => s !== "closed" && STAGES.indexOf(s) > current);
  const back = project.nextStages.filter((s) => s !== "closed" && STAGES.indexOf(s) < current);

  return (
    <Panel
      title="Stage"
      description="One step at a time. A signed agreement is needed before the build."
    >
      <ol className="flex flex-wrap gap-2" aria-label="Pipeline">
        {STAGES.filter((s) => s !== "closed").map((s, i) => (
          <li
            key={s}
            aria-current={s === project.stage ? "step" : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${
              s === project.stage
                ? "border-accent bg-accent/10 font-semibold"
                : i < current || project.stage === "closed"
                  ? "border-border bg-muted text-muted-foreground"
                  : "border-dashed border-border text-muted-foreground"
            }`}
          >
            {STAGE_LABEL[s]}
          </li>
        ))}
      </ol>
      {project.stage === "closed" ? (
        <p className="mt-3 text-sm">
          Closed{project.closedReason ? `: ${CLOSED_REASON_LABEL[project.closedReason]}` : ""}. A
          closed project cannot be reopened; start a new one from a new request.
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {back.map((s) => (
            <Button
              key={s}
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void move(s)}
            >
              Back to {STAGE_LABEL[s]}
            </Button>
          ))}
          {forward.map((s) => (
            <Button key={s} size="sm" disabled={busy} onClick={() => void move(s)}>
              Move to {STAGE_LABEL[s]}
            </Button>
          ))}
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setClosing(true)}>
            Close project
          </Button>
        </div>
      )}
      {project.status !== "active" && project.stage !== "closed" ? (
        <div className="mt-3">
          <Notice kind="info">
            This project is {STATUS_LABEL[project.status].toLowerCase()}, so it cannot move until it
            is active again. It can still be closed.
          </Notice>
        </div>
      ) : null}
      {project.stageHistory.length > 0 ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Stage history</summary>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {[...project.stageHistory].reverse().map((h) => (
              <li key={`${h.at}-${h.to}`}>
                {formatDate(h.at, true)}: {STAGE_LABEL[h.from]} to {STAGE_LABEL[h.to]} by{" "}
                {who(project, h.by)}
                {h.reason ? ` (${h.reason})` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close this project?</DialogTitle>
            <DialogDescription>A closed project cannot be reopened.</DialogDescription>
          </DialogHeader>
          <Field label="Why is it closing?">
            <select
              className={selectCls}
              value={reason}
              onChange={(e) => setReason(e.target.value as ClosedReason)}
            >
              {CLOSED_REASONS.map((r) => (
                <option key={r} value={r}>
                  {CLOSED_REASON_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note (optional)">
            <input
              className={inputCls}
              value={why}
              maxLength={300}
              onChange={(e) => setWhy(e.target.value)}
            />
          </Field>
          <Button
            disabled={busy}
            onClick={async () => {
              const r = await move("closed", {
                closedReason: reason,
                ...(why.trim() ? { reason: why.trim() } : {}),
              });
              if (r.ok) setClosing(false);
            }}
          >
            Close project
          </Button>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ----- Client and intake ----- */

export function ClientPanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { client, intake } = project;
  const { run, busy } = useAdminAction();
  const navigate = useNavigate();
  const [erasing, setErasing] = useState(false);
  const row = (label: string, value: ReactNode) => (
    <div className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap text-sm">{value || "-"}</dd>
    </div>
  );
  return (
    <Panel
      title="Client and request"
      description="What the client told us. Kept with the project after the original request expires."
    >
      <dl className="divide-y divide-border">
        {row("Client", client?.name)}
        {row(
          "Contact",
          client
            ? `${client.contactName} (${client.email}${client.phone ? `, ${client.phone}` : ""})`
            : "",
        )}
        {row("Service", intake.service)}
        {row("Sector", intake.sector)}
        {row("How they work today", intake.currentProcess)}
        {row(
          "Budget",
          intake.budgetBand ? (BUDGET_BAND_LABEL[intake.budgetBand] ?? intake.budgetBand) : "",
        )}
        {row(
          "Wants to start",
          intake.timeline ? (TIMELINE_LABEL[intake.timeline] ?? intake.timeline) : "",
        )}
        {row("Details", intake.message)}
      </dl>
      {canEdit && client ? (
        <div className="mt-4 border-t border-border pt-4">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setErasing(true)}>
            Erase this client&apos;s data
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">
            For a request to delete personal data. Removes the client and all of their projects,
            notes, documents and review data.
          </p>
          <ConfirmDialog
            open={erasing}
            onOpenChange={setErasing}
            title={`Erase everything held about ${client.name}?`}
            description="This permanently deletes the client record and every project, note, proposal, signed agreement and review for them. It cannot be undone. It is refused while a published case study uses their work."
            confirmLabel="Erase permanently"
            destructive
            busy={busy}
            onConfirm={async () => {
              const r = await run(() => adminApi.del(`/clients/${client.id}`), {
                success: "The client's data was erased.",
                refresh: ["/projects"],
              });
              if (r.ok) void navigate({ to: "/admin/projects" });
            }}
          />
        </div>
      ) : null}
    </Panel>
  );
}

/* ----- Scope ----- */

export function ScopePanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { save, busy } = useProjectSave(project);
  const [inc, setInc] = useState(fromLines(project.scope.included));
  const [exc, setExc] = useState(fromLines(project.scope.excluded));
  return (
    <Panel
      title="Scope"
      description="One item per line. Included scope is needed before the agreement stage."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Included">
          <textarea
            className={inputCls}
            rows={6}
            value={inc}
            disabled={!canEdit}
            onChange={(e) => setInc(e.target.value)}
          />
        </Field>
        <Field label="Not included">
          <textarea
            className={inputCls}
            rows={6}
            value={exc}
            disabled={!canEdit}
            onChange={(e) => setExc(e.target.value)}
          />
        </Field>
      </div>
      {canEdit ? (
        <Button
          className="mt-3"
          size="sm"
          disabled={busy}
          onClick={() =>
            void save({ scope: { included: toLines(inc), excluded: toLines(exc) } }, "Scope saved.")
          }
        >
          Save scope
        </Button>
      ) : null}
    </Panel>
  );
}

/* ----- Estimate, price, status ----- */

export function PricingPanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { save, busy } = useProjectSave(project);
  const [hours, setHours] = useState(project.estimate.hours?.toString() ?? "");
  const [cost, setCost] = useState(project.estimate.internalCostRwf?.toString() ?? "");
  const [price, setPrice] = useState(project.pricing.quotedPriceRwf?.toString() ?? "");
  const [status, setStatus] = useState(project.status);
  const profit = project.expectedProfitRwf;
  const submit = () => {
    const h = parseAmount(hours);
    const c = parseAmount(cost);
    const p = parseAmount(price);
    if (h === "invalid" || c === "invalid" || p === "invalid") {
      toast.error("Use whole numbers only, for example 1500000.");
      return;
    }
    void save(
      {
        status,
        estimate: {
          ...(h === undefined ? {} : { hours: h }),
          ...(c === undefined ? {} : { internalCostRwf: c }),
        },
        pricing: p === undefined ? {} : { quotedPriceRwf: p },
      },
      "Estimate and price saved.",
    );
  };
  return (
    <Panel
      title="Estimate and price"
      description="Amounts are in Rwandan francs. Profit is worked out by the server."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Estimated hours">
          <input
            className={inputCls}
            inputMode="numeric"
            value={hours}
            disabled={!canEdit}
            onChange={(e) => setHours(e.target.value)}
          />
        </Field>
        <Field label="Internal cost (RWF)">
          <input
            className={inputCls}
            inputMode="numeric"
            value={cost}
            disabled={!canEdit}
            onChange={(e) => setCost(e.target.value)}
          />
        </Field>
        <Field label="Quoted price (RWF)">
          <input
            className={inputCls}
            inputMode="numeric"
            value={price}
            disabled={!canEdit}
            onChange={(e) => setPrice(e.target.value)}
          />
        </Field>
      </div>
      <p className="mt-3 text-sm" aria-live="polite">
        Expected {profit !== undefined && profit < 0 ? "loss" : "profit"}:{" "}
        <strong className={profit !== undefined && profit < 0 ? "text-destructive" : ""}>
          {profit === undefined ? "needs a cost and a price" : formatRwf(Math.abs(profit))}
        </strong>
      </p>
      <div className="mt-3 max-w-xs">
        <Field label="Project status">
          <select
            className={selectCls}
            value={status}
            disabled={!canEdit || project.stage === "closed"}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {canEdit ? (
        <Button className="mt-3" size="sm" disabled={busy} onClick={submit}>
          Save
        </Button>
      ) : null}
    </Panel>
  );
}

/* ----- People ----- */

export function PeoplePanel({
  project,
  staff,
  canEdit,
}: {
  project: ProjectDetail;
  staff: StaffOption[];
  canEdit: boolean;
}) {
  const { save, busy } = useProjectSave(project);
  const [owner, setOwner] = useState(project.ownerId ?? "");
  const [members, setMembers] = useState<string[]>(project.memberIds);
  const toggle = (id: string) =>
    setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  return (
    <Panel
      title="People"
      description="The owner is reminded to ask the client for a review after handover."
    >
      <Field label="Project owner">
        <select
          className={selectCls}
          value={owner}
          disabled={!canEdit}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="">No owner yet</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.displayName}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">Team</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {staff.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={members.includes(s.id)}
                disabled={!canEdit}
                onChange={() => toggle(s.id)}
              />
              {s.displayName}
            </label>
          ))}
        </div>
      </fieldset>
      {canEdit ? (
        <Button
          className="mt-3"
          size="sm"
          disabled={busy}
          onClick={() =>
            void save({ ownerId: owner === "" ? null : owner, memberIds: members }, "People saved.")
          }
        >
          Save people
        </Button>
      ) : null}
    </Panel>
  );
}

/* ----- Payment milestones ----- */

export function MilestonesPanel({
  project,
  canEdit,
}: {
  project: ProjectDetail;
  canEdit: boolean;
}) {
  const { save, busy } = useProjectSave(project);
  const [rows, setRows] = useState<
    { id: string; title: string; amount: string; dueOn: string; status: Milestone["status"] }[]
  >(
    project.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      amount: String(m.amountRwf),
      dueOn: m.dueOn ?? "",
      status: m.status,
    })),
  );
  const patch = (id: string, change: Partial<(typeof rows)[number]>) =>
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...change } : x)));
  const amounts = rows.map((r) => parseAmount(r.amount));
  const total = amounts.reduce<number>((n, a) => n + (typeof a === "number" ? a : 0), 0);
  const price = project.pricing.quotedPriceRwf;
  const over = price !== undefined && total > price;
  const submit = () => {
    const out: Milestone[] = [];
    for (const [i, r] of rows.entries()) {
      const a = amounts[i];
      if (r.title.trim() === "" || typeof a !== "number") {
        toast.error("Each payment needs a title and an amount in whole numbers.");
        return;
      }
      out.push({
        id: r.id,
        title: r.title.trim(),
        amountRwf: a,
        status: r.status,
        ...(r.dueOn ? { dueOn: r.dueOn } : {}),
      });
    }
    void save({ milestones: out }, "Payments saved.");
  };
  return (
    <Panel title="Payments" description="Milestones may not add up to more than the quoted price.">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payments planned yet.</p>
      ) : null}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem_8rem_auto]">
            <input
              aria-label="Payment title"
              className={inputCls}
              placeholder="Deposit"
              value={r.title}
              disabled={!canEdit}
              maxLength={80}
              onChange={(e) => patch(r.id, { title: e.target.value })}
            />
            <input
              aria-label="Amount in RWF"
              className={inputCls}
              inputMode="numeric"
              placeholder="Amount"
              value={r.amount}
              disabled={!canEdit}
              onChange={(e) => patch(r.id, { amount: e.target.value })}
            />
            <input
              aria-label="Due date"
              type="date"
              className={inputCls}
              value={r.dueOn}
              disabled={!canEdit}
              onChange={(e) => patch(r.id, { dueOn: e.target.value })}
            />
            <select
              aria-label="Payment status"
              className={selectCls}
              value={r.status}
              disabled={!canEdit}
              onChange={(e) => patch(r.id, { status: e.target.value as Milestone["status"] })}
            >
              {MILESTONE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {canEdit ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${r.title || "payment"}`}
                onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <p
        className={`mt-3 text-sm ${over ? "text-destructive" : "text-muted-foreground"}`}
        aria-live="polite"
      >
        Total {formatRwf(total)}
        {price === undefined ? "" : ` of ${formatRwf(price)} quoted`}
        {over ? ": more than the quoted price" : ""}
      </p>
      {canEdit ? (
        <div className="mt-3 flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={rows.length >= 12}
            onClick={() =>
              setRows((r) => [
                ...r,
                { id: newMilestoneId(), title: "", amount: "", dueOn: "", status: "planned" },
              ])
            }
          >
            <Plus className="mr-1 h-4 w-4" /> Add payment
          </Button>
          <Button size="sm" disabled={busy || over} onClick={submit}>
            Save payments
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}

/* ----- Proposals and agreements ----- */

async function downloadDocument(projectId: string, doc: ProjectDocument): Promise<void> {
  const response = await fetch(
    `${BASE_URL}/api/v1/admin/projects/${projectId}/documents/${doc.id}/file`,
    { credentials: "include" },
  );
  if (!response.ok) {
    toast.error("The file could not be downloaded.");
    return;
  }
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function DocumentsPanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { run, busy } = useAdminAction();
  const [kind, setKind] = useState<DocumentKind>("agreement");
  const [file, setFile] = useState<File | null>(null);
  const [signing, setSigning] = useState<ProjectDocument | null>(null);
  const [signer, setSigner] = useState("");
  const [signedOn, setSignedOn] = useState("");
  const problem = file === null ? null : documentProblem(file);

  const upload = async () => {
    const mime = file === null ? null : mimeFor(file.name);
    if (file === null || mime === null || problem !== null) return;
    await run(
      () =>
        requestFile<{ document: ProjectDocument }>(
          "PUT",
          `/admin/project-files/${project.id}?kind=${kind}&name=${encodeURIComponent(file.name)}`,
          new Blob([file], { type: mime }),
        ),
      { success: "Document uploaded.", refresh: ["/projects"] },
    );
    setFile(null);
  };
  const setStatus = (doc: ProjectDocument, status: string, extra: Record<string, unknown> = {}) =>
    run(
      () =>
        adminApi.post(`/projects/${project.id}/documents/${doc.id}/status`, { status, ...extra }),
      {
        success: `Marked ${status}.`,
        refresh: ["/projects"],
      },
    );

  return (
    <Panel
      title="Proposals and agreements"
      description="PDF or Word, up to 5 MB. Only a signed agreement lets the build start."
    >
      <p className="mb-3 text-sm">
        Agreement:{" "}
        <StatusBadge value={project.agreement === "none" ? "none yet" : project.agreement} />
      </p>
      {project.documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing uploaded yet.</p>
      ) : null}
      <ul className="divide-y divide-border">
        {project.documents.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div>
              <p className="font-medium">
                {DOCUMENT_KIND_LABEL[d.kind]}: {d.fileName}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatSize(d.size)}, added {formatDate(d.createdAt)}
                {d.signedAt
                  ? `, signed by ${d.signedByName ?? "the client"} on ${d.signedOn ?? formatDate(d.signedAt)}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={d.status} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => void downloadDocument(project.id, d)}
              >
                <Download className="mr-1 h-4 w-4" /> Download
              </Button>
              {canEdit && d.status === "draft" ? (
                <Button size="sm" disabled={busy} onClick={() => void setStatus(d, "sent")}>
                  Mark sent
                </Button>
              ) : null}
              {canEdit && d.status === "sent" ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void setStatus(d, "draft")}
                  >
                    Back to draft
                  </Button>
                  <Button size="sm" disabled={busy} onClick={() => setSigning(d)}>
                    Mark signed
                  </Button>
                </>
              ) : null}
              {canEdit && d.status !== "signed" ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${d.fileName}`}
                  disabled={busy}
                  onClick={() =>
                    void run(() => adminApi.del(`/projects/${project.id}/documents/${d.id}`), {
                      success: "Document removed.",
                      refresh: ["/projects"],
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {canEdit && project.stage !== "closed" ? (
        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[9rem_1fr_auto] sm:items-end">
          <Field label="Type">
            <select
              className={selectCls}
              value={kind}
              onChange={(e) => setKind(e.target.value as DocumentKind)}
            >
              <option value="agreement">Agreement</option>
              <option value="proposal">Proposal</option>
            </select>
          </Field>
          <Field label="File" error={problem ?? undefined}>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className={inputCls}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <Button
            size="sm"
            disabled={busy || file === null || problem !== null}
            onClick={() => void upload()}
          >
            Upload
          </Button>
        </div>
      ) : null}
      <Dialog open={signing !== null} onOpenChange={(o) => !o && setSigning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record the signature</DialogTitle>
            <DialogDescription>
              Enter these from the signed copy. A signed document cannot be changed or removed.
            </DialogDescription>
          </DialogHeader>
          <Field label="Signed for the client by">
            <input
              className={inputCls}
              value={signer}
              maxLength={120}
              onChange={(e) => setSigner(e.target.value)}
            />
          </Field>
          <Field label="Date on the signed copy">
            <input
              type="date"
              className={inputCls}
              value={signedOn}
              onChange={(e) => setSignedOn(e.target.value)}
            />
          </Field>
          <Button
            disabled={busy || signer.trim().length < 2 || signedOn === ""}
            onClick={async () => {
              if (signing === null) return;
              const r = await setStatus(signing, "signed", {
                signedByName: signer.trim(),
                signedOn,
              });
              if (r.ok) {
                setSigning(null);
                setSigner("");
                setSignedOn("");
              }
            }}
          >
            Mark signed
          </Button>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ----- Notes ----- */

export function NotesPanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { run, busy } = useAdminAction();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"note" | "issue">("note");
  return (
    <Panel
      title="Notes and issues"
      description="Delivery problems recorded as issues feed the impact review."
    >
      {canEdit ? (
        <div className="mb-4 grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
          <select
            aria-label="Kind"
            className={selectCls}
            value={kind}
            onChange={(e) => setKind(e.target.value as "note" | "issue")}
          >
            <option value="note">Note</option>
            <option value="issue">Issue</option>
          </select>
          <input
            aria-label="Note text"
            className={inputCls}
            value={text}
            maxLength={2000}
            placeholder="What happened?"
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || text.trim() === ""}
            onClick={async () => {
              const r = await run(
                () => adminApi.post(`/projects/${project.id}/notes`, { kind, text: text.trim() }),
                { success: "Note added.", refresh: ["/projects"] },
              );
              if (r.ok) setText("");
            }}
          >
            Add
          </Button>
        </div>
      ) : null}
      {project.notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      ) : null}
      <ul className="space-y-3">
        {[...project.notes].reverse().map((n) => (
          <li key={n.id} className="text-sm">
            <p className="whitespace-pre-wrap">
              {n.kind === "issue" ? <StatusBadge value="issue" tone="warn" /> : null} {n.text}
            </p>
            <p className="text-xs text-muted-foreground">
              {who(project, n.by)}, {formatDate(n.at, true)}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ----- After delivery ----- */

export function ReviewPanel({ project, canEdit }: { project: ProjectDetail; canEdit: boolean }) {
  const { run, busy } = useAdminAction();
  const handedOver =
    project.stage === "handover" || project.stage === "support" || project.stage === "closed";
  const r = project.review;
  return (
    <Panel
      title="After delivery"
      description="The client gets a link that works once. The owner is reminded once, some days after handover."
    >
      {!handedOver ? (
        <p className="text-sm text-muted-foreground">
          Available once the project has been handed over.
        </p>
      ) : (
        <div className="space-y-3 text-sm">
          <p>
            Handed over {formatDate(project.handoverAt)}.{" "}
            {project.reviewReminderAt
              ? `Reminder sent ${formatDate(project.reviewReminderAt)}.`
              : "No reminder sent yet."}
          </p>
          {r ? (
            <Notice kind="success">
              The client rated this {r.rating} out of 5 on {formatDate(r.submittedAt)}.
              {r.wouldRecommend === undefined
                ? ""
                : r.wouldRecommend
                  ? " They would recommend us."
                  : " They would not recommend us."}
              {r.comment ? (
                <span className="mt-1 block whitespace-pre-wrap">“{r.comment}”</span>
              ) : null}
            </Notice>
          ) : (
            canEdit && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(() => adminApi.post(`/projects/${project.id}/review-request`), {
                    success: "Satisfaction request sent to the client.",
                    refresh: ["/projects"],
                  })
                }
              >
                Send satisfaction request
              </Button>
            )
          )}
        </div>
      )}
    </Panel>
  );
}
