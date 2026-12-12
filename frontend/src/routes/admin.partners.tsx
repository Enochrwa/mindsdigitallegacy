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
import {
  AGREEMENT_LABEL,
  AGREEMENT_STATUSES,
  MODELS,
  MODEL_LABEL,
  NOTE_KINDS,
  PARTNER_STATUSES,
  PROFILE_LABEL,
  PROFILE_TYPES,
} from "@/lib/partners";
import type { Model, ProfileType } from "@/lib/partners";

export const Route = createFileRoute("/admin/partners")({ component: PartnersPage });

const PAGE_SIZE = 25;

interface PartnerRow {
  id: string;
  name: string;
  profileType: ProfileType;
  models: Model[];
  status: (typeof PARTNER_STATUSES)[number];
  contactName?: string;
  contactEmail?: string;
  agreement: {
    status: (typeof AGREEMENT_STATUSES)[number];
    signedOn?: string;
    signedByName?: string;
    reference?: string;
  };
  publicBlurb?: string;
  listPublicly: boolean;
  leadIds: string[];
  notes: { id: string; kind: string; text: string; by: string; at: string }[];
  version: number;
  updatedAt: string;
  /** What stops this partner being marked as working right now. Empty when nothing does. */
  workingBlockers: string[];
}

function PartnersPage() {
  const [status, setStatus] = useState("");
  const [profile, setProfile] = useState("");
  const [model, setModel] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const query = useAdminQuery<Page<PartnerRow>>("/partners", {
    status,
    profileType: profile,
    model,
    q,
    page,
    pageSize: PAGE_SIZE,
  });
  const row = query.data?.items.find((p) => p.id === open) ?? null;
  const reset = () => {
    setStatus("");
    setProfile("");
    setModel("");
    setQ("");
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Partners"
        description="Everyone we work with, and whether a written agreement is signed. Nobody can be marked as working, and no work or payment can be recorded, until it is."
        actions={
          <Button size="sm" onClick={() => setOpen("new")}>
            <Plus className="mr-1 h-4 w-4" aria-hidden /> New partner
          </Button>
        }
      />
      <FilterBar active={[status, profile, model, q].some((v) => v !== "")} onReset={reset}>
        <SelectFilter
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[...PARTNER_STATUSES]}
        />
        <SelectFilter
          label="Who"
          value={profile}
          onChange={(v) => {
            setProfile(v);
            setPage(1);
          }}
          options={[...PROFILE_TYPES]}
        />
        <SelectFilter
          label="Model"
          value={model}
          onChange={(v) => {
            setModel(v);
            setPage(1);
          }}
          options={[...MODELS]}
        />
        <input
          className={inputCls}
          placeholder="Search by name"
          aria-label="Search partners by name"
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </FilterBar>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Partners"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(p) => p.id}
            empty={
              <EmptyState
                title="No partners yet"
                text="Add one when a partner enquiry turns into a real conversation."
              />
            }
            columns={[
              {
                key: "n",
                header: "Name",
                cell: (p) => (
                  <button
                    type="button"
                    className="text-left font-medium text-primary hover:underline"
                    onClick={() => setOpen(p.id)}
                  >
                    {p.name}
                  </button>
                ),
              },
              { key: "w", header: "Who", cell: (p) => PROFILE_LABEL[p.profileType] },
              {
                key: "m",
                header: "Model",
                cell: (p) => p.models.map((m) => MODEL_LABEL[m]).join(", "),
              },
              { key: "s", header: "Status", cell: (p) => <StatusBadge value={p.status} /> },
              {
                key: "a",
                header: "Agreement",
                cell: (p) => (
                  <StatusBadge
                    value={AGREEMENT_LABEL[p.agreement.status]}
                    tone={p.agreement.status === "signed" ? "good" : "warn"}
                  />
                ),
              },
              { key: "u", header: "Updated", cell: (p) => formatDate(p.updatedAt) },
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
      {open !== null && (open === "new" || row !== null) ? (
        <PartnerDialog
          key={
            open === "new"
              ? "new"
              : `${open}-${String(row?.version ?? 0)}-${String(row?.notes.length ?? 0)}`
          }
          row={open === "new" ? null : row}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

function PartnerDialog({ row, onClose }: { row: PartnerRow | null; onClose: () => void }) {
  const { run, busy } = useAdminAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refresh = ["/partners"];
  const [f, setF] = useState({
    name: row?.name ?? "",
    profileType: row?.profileType ?? ("employer" as ProfileType),
    models: row?.models ?? ([] as Model[]),
    contactName: row?.contactName ?? "",
    contactEmail: row?.contactEmail ?? "",
    status: row?.status ?? "prospect",
    publicBlurb: row?.publicBlurb ?? "",
    listPublicly: row?.listPublicly ?? false,
  });
  const [a, setA] = useState({
    status: row?.agreement.status ?? "none",
    signedOn: row?.agreement.signedOn ?? "",
    signedByName: row?.agreement.signedByName ?? "",
    reference: row?.agreement.reference ?? "",
  });
  const [note, setNote] = useState({ kind: "note", text: "" });
  const leads = useAdminQuery<
    Page<{ id: string; fullName: string; organization?: string; createdAt: string }>
  >("/leads", { kind: "partner_inquiry", pageSize: 50 }, row !== null);
  const [leadId, setLeadId] = useState("");
  const toggleModel = (m: Model) =>
    setF((x) => ({
      ...x,
      models: x.models.includes(m) ? x.models.filter((y) => y !== m) : [...x.models, m],
    }));
  const signed = a.status === "signed";
  const optional = (v: string): string | null => (v.trim() === "" ? null : v.trim());

  const save = async () => {
    if (row === null) {
      const r = await run(
        () =>
          adminApi.post("/partners", {
            name: f.name.trim(),
            profileType: f.profileType,
            models: f.models,
            ...(f.contactName.trim() ? { contactName: f.contactName.trim() } : {}),
            ...(f.contactEmail.trim() ? { contactEmail: f.contactEmail.trim() } : {}),
          }),
        { success: "Partner added.", refresh },
      );
      if (r.ok) onClose();
      return;
    }
    const r = await run(
      () =>
        adminApi.put(`/partners/${row.id}`, {
          version: row.version,
          name: f.name.trim(),
          profileType: f.profileType,
          models: f.models,
          status: f.status,
          contactName: optional(f.contactName),
          contactEmail: optional(f.contactEmail),
          publicBlurb: optional(f.publicBlurb),
          listPublicly: f.listPublicly,
          agreement: signed
            ? {
                status: a.status,
                signedOn: a.signedOn,
                signedByName: a.signedByName.trim(),
                ...(a.reference.trim() ? { reference: a.reference.trim() } : {}),
              }
            : { status: a.status },
        }),
      { success: "Saved.", refresh },
    );
    if (r.ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{row ? row.name : "New partner"}</DialogTitle>
          <DialogDescription>
            Contact details here are private to staff. Only a name, a short description and the way
            we work together can ever be shown publicly, and only with the partner's written
            permission.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <input
              className={inputCls}
              value={f.name}
              maxLength={120}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Who they are">
            <select
              className={selectCls}
              value={f.profileType}
              onChange={(e) => setF({ ...f, profileType: e.target.value as ProfileType })}
            >
              {PROFILE_TYPES.map((p) => (
                <option key={p} value={p}>
                  {PROFILE_LABEL[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Contact name">
            <input
              className={inputCls}
              value={f.contactName}
              maxLength={120}
              onChange={(e) => setF({ ...f, contactName: e.target.value })}
            />
          </Field>
          <Field label="Contact email">
            <input
              type="email"
              className={inputCls}
              value={f.contactEmail}
              maxLength={200}
              onChange={(e) => setF({ ...f, contactEmail: e.target.value })}
            />
          </Field>
        </div>

        <fieldset className="rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-semibold">How we work together</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {MODELS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={f.models.includes(m)}
                  onChange={() => toggleModel(m)}
                />
                {MODEL_LABEL[m]}
              </label>
            ))}
          </div>
        </fieldset>

        {row ? (
          <>
            <fieldset className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-semibold">Written agreement</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Agreement">
                  <select
                    className={selectCls}
                    value={a.status}
                    onChange={(e) => setA({ ...a, status: e.target.value as typeof a.status })}
                  >
                    {AGREEMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {AGREEMENT_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Status">
                  <select
                    className={selectCls}
                    value={f.status}
                    onChange={(e) => setF({ ...f, status: e.target.value as typeof f.status })}
                  >
                    {PARTNER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </Field>
                {signed ? (
                  <>
                    <Field label="Date on the signed copy">
                      <input
                        type="date"
                        className={inputCls}
                        value={a.signedOn}
                        onChange={(e) => setA({ ...a, signedOn: e.target.value })}
                      />
                    </Field>
                    <Field label="Signed for the partner by">
                      <input
                        className={inputCls}
                        value={a.signedByName}
                        maxLength={120}
                        onChange={(e) => setA({ ...a, signedByName: e.target.value })}
                      />
                    </Field>
                    <Field
                      label="Where the signed copy is kept"
                      hint="A file name, not the file."
                      className="sm:col-span-2"
                    >
                      <input
                        className={inputCls}
                        value={a.reference}
                        maxLength={200}
                        onChange={(e) => setA({ ...a, reference: e.target.value })}
                      />
                    </Field>
                  </>
                ) : null}
              </div>
              {!signed && row.workingBlockers.length > 0 ? (
                <Notice kind="info">{row.workingBlockers[0]}</Notice>
              ) : null}
            </fieldset>

            <fieldset className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-semibold">On the public Partners page</legend>
              <Field
                label="Short public description"
                hint="One or two sentences the partner has seen and agreed to."
              >
                <textarea
                  className={inputCls}
                  rows={2}
                  maxLength={400}
                  value={f.publicBlurb}
                  onChange={(e) => setF({ ...f, publicBlurb: e.target.value })}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={f.listPublicly}
                  onChange={(e) => setF({ ...f, listPublicly: e.target.checked })}
                />
                The partner agreed in writing to be named on our website
              </label>
              <p className="text-xs text-muted-foreground">
                Shown only while the partner is working, the agreement is signed and this box is
                ticked.
              </p>
            </fieldset>
          </>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || f.name.trim().length < 2 || f.models.length === 0}
            onClick={() => void save()}
          >
            {row ? "Save" : "Add partner"}
          </Button>
          {row && row.status !== "working" ? (
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Delete record
            </Button>
          ) : null}
        </div>

        {row ? (
          <section
            aria-label="Linked enquiries and notes"
            className="space-y-4 border-t border-border pt-4"
          >
            <div>
              <p className="text-sm font-semibold">Linked partner enquiries</p>
              <p className="text-xs text-muted-foreground">
                {row.leadIds.length === 0
                  ? "None linked."
                  : `${String(row.leadIds.length)} linked.`}
              </p>
              <div className="mt-2 flex gap-2">
                <select
                  className={selectCls}
                  aria-label="Partner enquiry to link"
                  value={leadId}
                  onChange={(e) => setLeadId(e.target.value)}
                >
                  <option value="">Choose an enquiry</option>
                  {(leads.data?.items ?? [])
                    .filter((l) => !row.leadIds.includes(l.id))
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.organization ?? l.fullName} ({formatDate(l.createdAt)})
                      </option>
                    ))}
                </select>
                <Button
                  variant="outline"
                  disabled={busy || leadId === ""}
                  onClick={async () => {
                    await run(() => adminApi.post(`/partners/${row.id}/leads`, { leadId }), {
                      success: "Enquiry linked.",
                      refresh,
                    });
                    setLeadId("");
                  }}
                >
                  Link
                </Button>
              </div>
            </div>

            <div>
              <p className="text-sm font-semibold">Notes</p>
              <ul className="mt-2 space-y-2">
                {row.notes.length === 0 ? (
                  <li className="text-sm text-muted-foreground">No notes yet.</li>
                ) : null}
                {row.notes.map((n) => (
                  <li key={n.id} className="rounded-md border border-border p-2 text-sm">
                    <span className="mr-2 text-xs uppercase text-muted-foreground">{n.kind}</span>
                    {formatDate(n.at, true)}
                    <p className="mt-1 whitespace-pre-wrap">{n.text}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
                <select
                  className={selectCls}
                  aria-label="Kind of note"
                  value={note.kind}
                  onChange={(e) => setNote({ ...note, kind: e.target.value })}
                >
                  {NOTE_KINDS.map((k) => (
                    <option key={k} value={k} disabled={k !== "note" && !signed}>
                      {k === "note" ? "Note" : k === "work" ? "Work agreed" : "Payment"}
                      {k !== "note" && !signed ? " (needs signed agreement)" : ""}
                    </option>
                  ))}
                </select>
                <input
                  className={inputCls}
                  aria-label="Note text"
                  value={note.text}
                  maxLength={1000}
                  onChange={(e) => setNote({ ...note, text: e.target.value })}
                />
                <Button
                  variant="outline"
                  disabled={busy || note.text.trim() === ""}
                  onClick={async () => {
                    const r = await run(
                      () =>
                        adminApi.post(`/partners/${row.id}/notes`, {
                          kind: note.kind,
                          text: note.text.trim(),
                        }),
                      { success: "Note added.", refresh },
                    );
                    if (r.ok) setNote({ kind: "note", text: "" });
                  }}
                >
                  Add
                </Button>
              </div>
              {row.agreement.status !== "signed" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Work and payment notes unlock when the agreement is saved as signed.
                </p>
              ) : null}
            </div>
          </section>
        ) : null}
      </DialogContent>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this partner record?"
        description="This removes the record, its contact details and its notes permanently."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={async () => {
          await run(() => adminApi.del(`/partners/${row?.id ?? ""}`), {
            success: "Partner deleted.",
            refresh,
          });
          onClose();
        }}
      />
    </Dialog>
  );
}
