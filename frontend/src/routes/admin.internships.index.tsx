import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Copy, Plus, Rocket, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InternshipsTabs } from "@/components/admin/InternshipsTabs";
import { useCan } from "@/components/admin/meta";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  PageHeader,
  Pagination,
  SelectFilter,
  Stat,
  StatusBadge,
  inputCls,
  selectCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Page } from "@/lib/admin";
import {
  COMPENSATION,
  COMPENSATION_LABEL,
  DEPARTMENTS,
  DEPARTMENT_LABEL,
  MODE_LABEL,
  WORK_MODES,
  capacityHint,
  dateText,
  dayInput,
  deadlinePassed,
  endOfDayIso,
  opensLater,
  parseLines,
  parseSkills,
  startOfDayIso,
  toDraft,
  toQuestions,
} from "@/lib/internships";
import { POSTING_TEMPLATES, dayFromNow } from "@/lib/internship-templates";
import { QuestionEditor } from "@/components/internships/QuestionEditor";
import type {
  AdminPosting,
  Compensation,
  Department,
  InternshipStats,
  QuestionDraft,
  SupervisorRow,
  WorkMode,
} from "@/lib/internships";

export const Route = createFileRoute("/admin/internships/")({ component: PostingsPage });

interface FormState {
  title: string;
  department: Department;
  summary: string;
  description: string;
  requirements: string;
  learningGoals: string;
  mode: WorkMode;
  location: string;
  durationWeeks: string;
  hoursPerWeek: string;
  compensation: Compensation;
  compensationNote: string;
  minAge: "16" | "18";
  slots: string;
  supervisorIds: string[];
  opensAt: string;
  closesAt: string;
  skills: string;
  responsibilities: string;
  whoCanApply: string;
  perks: string;
  startsOn: string;
  questions: QuestionDraft[];
}

const EMPTY: FormState = {
  title: "",
  department: "software_web",
  summary: "",
  description: "",
  requirements: "",
  learningGoals: "",
  mode: "hybrid",
  location: "Kigali",
  durationWeeks: "8",
  hoursPerWeek: "20",
  compensation: "unpaid",
  compensationNote: "",
  minAge: "16",
  slots: "1",
  supervisorIds: [],
  opensAt: "",
  closesAt: "",
  skills: "",
  responsibilities: "",
  whoCanApply: "",
  perks: "",
  startsOn: "",
  questions: [],
};

const fromPosting = (p: AdminPosting): FormState => ({
  title: p.title,
  department: p.department,
  summary: p.summary,
  description: p.description,
  requirements: p.requirements.join("\n"),
  learningGoals: p.learningGoals.join("\n"),
  mode: p.mode,
  location: p.location,
  durationWeeks: String(p.durationWeeks),
  hoursPerWeek: String(p.hoursPerWeek),
  compensation: p.compensation,
  compensationNote: p.compensationNote,
  minAge: String(p.minAge) as "16" | "18",
  slots: String(p.slots),
  supervisorIds: p.supervisorIds,
  opensAt: dayInput(p.opensAt),
  closesAt: dayInput(p.closesAt),
  skills: p.skills.join(", "),
  responsibilities: p.responsibilities.join("\n"),
  whoCanApply: p.whoCanApply.join("\n"),
  perks: p.perks.join("\n"),
  startsOn: dayInput(p.startsOn),
  questions: p.screeningQuestions.map(toDraft),
});

/** `editing` sends an emptied date as null so the server removes it; a new posting simply leaves it out. */
function toBody(f: FormState, editing: boolean): Record<string, unknown> {
  const opens = startOfDayIso(f.opensAt);
  const closes = endOfDayIso(f.closesAt);
  const none = editing ? null : undefined;
  return {
    title: f.title.trim(),
    department: f.department,
    summary: f.summary.trim(),
    description: f.description.trim(),
    requirements: parseLines(f.requirements),
    learningGoals: parseLines(f.learningGoals),
    mode: f.mode,
    location: f.location.trim(),
    durationWeeks: Number(f.durationWeeks),
    hoursPerWeek: Number(f.hoursPerWeek),
    compensation: f.compensation,
    compensationNote: f.compensationNote.trim(),
    minAge: Number(f.minAge),
    slots: Number(f.slots),
    supervisorIds: f.supervisorIds,
    opensAt: opens ?? none,
    closesAt: closes ?? none,
    skills: parseSkills(f.skills, 10),
    responsibilities: parseLines(f.responsibilities),
    whoCanApply: parseLines(f.whoCanApply),
    perks: parseLines(f.perks),
    startsOn: startOfDayIso(f.startsOn) ?? none,
    screeningQuestions: toQuestions(f.questions),
  };
}

function PostingForm({
  initial,
  supervisors,
  perSupervisor,
  busy,
  editing,
  onSubmit,
  onSubmitAndPublish,
}: {
  initial: FormState;
  supervisors: SupervisorRow[];
  perSupervisor: number;
  busy: boolean;
  editing: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
  /** Offered for new postings: save, then publish in one step. */
  onSubmitAndPublish?: (body: Record<string, unknown>) => void;
}) {
  const [f, setF] = useState<FormState>(() =>
    // One supervisor in the whole system? Nobody should have to tick them.
    !editing && initial.supervisorIds.length === 0 && supervisors.length === 1
      ? { ...initial, supervisorIds: [(supervisors[0] as SupervisorRow).id] }
      : initial,
  );
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setF((cur) => ({ ...cur, [key]: value }));
  /** Fills only what is still empty, so nothing a person typed is ever lost. */
  const applyTemplate = () => {
    const t = POSTING_TEMPLATES[f.department];
    const keep = (cur: string, next: string) => (cur.trim() === "" ? next : cur);
    setF((cur) => ({
      ...cur,
      title: keep(cur.title, t.title),
      summary: keep(cur.summary, t.summary),
      description: keep(cur.description, t.description),
      requirements: keep(cur.requirements, t.requirements.join("\n")),
      learningGoals: keep(cur.learningGoals, t.learningGoals.join("\n")),
      responsibilities: keep(cur.responsibilities, t.responsibilities.join("\n")),
      whoCanApply: keep(cur.whoCanApply, t.whoCanApply.join("\n")),
      perks: keep(cur.perks, t.perks.join("\n")),
      skills: keep(cur.skills, t.skills.join(", ")),
      closesAt: keep(cur.closesAt, dayFromNow(28)),
    }));
  };
  const hint = capacityHint(f.supervisorIds.length, Number(f.slots) || 0, perSupervisor);

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(toBody(f, editing));
      }}
    >
      <Field label="Title" className="sm:col-span-2">
        <input
          className={inputCls}
          value={f.title}
          maxLength={100}
          required
          onChange={(e) => set("title", e.target.value)}
        />
      </Field>
      <Field label="Department">
        <select
          className={selectCls}
          value={f.department}
          onChange={(e) => set("department", e.target.value as Department)}
        >
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-accent/50 bg-accent/10 p-3 text-sm sm:col-span-2">
        <WandSparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1">
          Save time: fill the empty fields with a ready-made text for this department, then adjust.
        </span>
        <Button type="button" size="sm" variant="outline" onClick={applyTemplate}>
          Fill from template
        </Button>
      </div>
      <Field label="Where">
        <select
          className={selectCls}
          value={f.mode}
          onChange={(e) => set("mode", e.target.value as WorkMode)}
        >
          {WORK_MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Short summary"
        hint="One or two sentences for the list page (20 to 300 characters)."
        className="sm:col-span-2"
      >
        <input
          className={inputCls}
          value={f.summary}
          maxLength={300}
          required
          onChange={(e) => set("summary", e.target.value)}
        />
      </Field>
      <Field label="Description" className="sm:col-span-2">
        <textarea
          className={`${inputCls} min-h-28`}
          value={f.description}
          maxLength={4000}
          required
          onChange={(e) => set("description", e.target.value)}
        />
      </Field>
      <Field label="Requirements" hint="One per line.">
        <textarea
          className={`${inputCls} min-h-24`}
          value={f.requirements}
          onChange={(e) => set("requirements", e.target.value)}
        />
      </Field>
      <Field label="What the intern will learn" hint="One per line.">
        <textarea
          className={`${inputCls} min-h-24`}
          value={f.learningGoals}
          onChange={(e) => set("learningGoals", e.target.value)}
        />
      </Field>
      <Field label="Location">
        <input
          className={inputCls}
          value={f.location}
          maxLength={100}
          required
          onChange={(e) => set("location", e.target.value)}
        />
      </Field>
      <Field label="Minimum age">
        <select
          className={selectCls}
          value={f.minAge}
          onChange={(e) => set("minAge", e.target.value as "16" | "18")}
        >
          <option value="16">16 (under-18s need a verified guardian)</option>
          <option value="18">18</option>
        </select>
      </Field>
      <Field label="Weeks">
        <input
          type="number"
          min={2}
          max={26}
          className={inputCls}
          value={f.durationWeeks}
          onChange={(e) => set("durationWeeks", e.target.value)}
        />
      </Field>
      <Field label="Hours per week">
        <input
          type="number"
          min={4}
          max={40}
          className={inputCls}
          value={f.hoursPerWeek}
          onChange={(e) => set("hoursPerWeek", e.target.value)}
        />
      </Field>
      <Field label="Pay">
        <select
          className={selectCls}
          value={f.compensation}
          onChange={(e) => set("compensation", e.target.value as Compensation)}
        >
          {COMPENSATION.map((c) => (
            <option key={c} value={c}>
              {COMPENSATION_LABEL[c]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Pay note (optional)">
        <input
          className={inputCls}
          value={f.compensationNote}
          maxLength={300}
          onChange={(e) => set("compensationNote", e.target.value)}
        />
      </Field>
      <Field label="Places">
        <input
          type="number"
          min={1}
          max={20}
          className={inputCls}
          value={f.slots}
          onChange={(e) => set("slots", e.target.value)}
        />
      </Field>
      <div />
      <Field
        label="Opens (optional)"
        hint="Applications start this day. Leave empty to accept them as soon as you publish."
      >
        <input
          type="date"
          className={inputCls}
          value={f.opensAt}
          onChange={(e) => set("opensAt", e.target.value)}
        />
      </Field>
      <Field label="Closes (optional)" hint="Applications are accepted until the end of this day.">
        <input
          type="date"
          className={inputCls}
          value={f.closesAt}
          onChange={(e) => set("closesAt", e.target.value)}
        />
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {[
            ["2 weeks", 14],
            ["1 month", 30],
            ["2 months", 60],
          ].map(([label, days]) => (
            <button
              key={label}
              type="button"
              className="rounded-full border border-border px-2.5 py-0.5 text-xs font-normal hover:bg-muted"
              onClick={() => set("closesAt", dayFromNow(days as number))}
            >
              {label}
            </button>
          ))}
        </span>
      </Field>

      <Field label="Skills" hint="Up to 10, separated by commas. Used for search and matching.">
        <input
          className={inputCls}
          value={f.skills}
          maxLength={420}
          onChange={(e) => set("skills", e.target.value)}
        />
      </Field>
      <Field label="Planned start (optional)">
        <input
          type="date"
          className={inputCls}
          value={f.startsOn}
          onChange={(e) => set("startsOn", e.target.value)}
        />
      </Field>
      <Field label="What the intern will do (optional)" hint="One per line.">
        <textarea
          className={`${inputCls} min-h-20`}
          value={f.responsibilities}
          onChange={(e) => set("responsibilities", e.target.value)}
        />
      </Field>
      <Field label="Who can apply (optional)" hint="One per line.">
        <textarea
          className={`${inputCls} min-h-20`}
          value={f.whoCanApply}
          onChange={(e) => set("whoCanApply", e.target.value)}
        />
      </Field>
      <Field label="What the intern gets (optional)" hint="One per line." className="sm:col-span-2">
        <textarea
          className={`${inputCls} min-h-20`}
          value={f.perks}
          onChange={(e) => set("perks", e.target.value)}
        />
      </Field>

      <QuestionEditor questions={f.questions} onChange={(q) => set("questions", q)} />

      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-medium">Supervisors</legend>
        <p className="text-xs text-muted-foreground">
          No supervisor, no intern. Each supervisor can guide up to {perSupervisor} interns at once.
        </p>
        {supervisors.length === 0 ? (
          <p className="mt-2 text-sm text-destructive">
            No supervisors yet. Give someone the Supervisor role under Users first.
          </p>
        ) : (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {supervisors.map((s) => (
              <label
                key={s.id}
                className="flex items-center gap-2 rounded-md border border-border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={f.supervisorIds.includes(s.id)}
                  onChange={(e) =>
                    set(
                      "supervisorIds",
                      e.target.checked
                        ? [...f.supervisorIds, s.id]
                        : f.supervisorIds.filter((x) => x !== s.id),
                    )
                  }
                />
                <span>
                  {s.displayName}
                  <span className="block text-xs text-muted-foreground">
                    {s.active} of {s.capacity} interns now
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {hint && <p className="mt-2 text-xs text-destructive">{hint}</p>}
      </fieldset>

      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" variant={onSubmitAndPublish ? "outline" : "default"} disabled={busy}>
          {busy ? "Saving…" : onSubmitAndPublish ? "Save as draft" : "Save posting"}
        </Button>
        {onSubmitAndPublish && (
          <Button
            type="button"
            disabled={busy || f.supervisorIds.length === 0}
            title={f.supervisorIds.length === 0 ? "Choose a supervisor first" : undefined}
            onClick={(e) => {
              const form = e.currentTarget.closest("form");
              if (form && !form.reportValidity()) return;
              onSubmitAndPublish(toBody(f, false));
            }}
          >
            <Rocket aria-hidden /> Save and publish
          </Button>
        )}
      </div>
    </form>
  );
}

function PostingsPage() {
  const canWrite = useCan("internships:write");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminPosting | "new" | null>(null);
  const [copyOf, setCopyOf] = useState<AdminPosting | null>(null);
  const [confirm, setConfirm] = useState<{
    posting: AdminPosting;
    action: "publish" | "close";
  } | null>(null);
  const { run, busy } = useAdminAction();

  const stats = useAdminQuery<InternshipStats>("/internships/stats");
  const supervisors = useAdminQuery<{ items: SupervisorRow[] }>("/internships/supervisors");
  const query = useAdminQuery<Page<AdminPosting>>("/internships/postings", {
    status: status || undefined,
    page,
    pageSize: 20,
  });
  const perSupervisor = supervisors.data?.items[0]?.capacity ?? 3;

  const save = async (body: Record<string, unknown>) => {
    const call =
      editing === "new"
        ? () => adminApi.post<{ posting: AdminPosting }>("/internships/postings", body)
        : () =>
            adminApi.patch<{ posting: AdminPosting }>(
              `/internships/postings/${(editing as AdminPosting).id}`,
              body,
            );
    const result = await run(call, { success: "Posting saved.", refresh: ["/internships"] });
    if (result.ok) setEditing(null);
  };

  /** Create and publish in one go, so a new posting is two clicks from idea to live. */
  const saveAndPublish = async (body: Record<string, unknown>) => {
    const made = await run(
      () => adminApi.post<{ posting: AdminPosting }>("/internships/postings", body),
      { refresh: ["/internships"] },
    );
    if (!made.ok) return;
    const live = await run(
      () => adminApi.post(`/internships/postings/${made.data.posting.id}/publish`),
      { success: "Posting is now live.", refresh: ["/internships"] },
    );
    // If publishing is refused (for example capacity), the draft is kept and the reason is shown.
    setEditing(null);
    setCopyOf(null);
    return live;
  };

  const changeState = async () => {
    if (confirm === null) return;
    const { posting, action } = confirm;
    const result = await run(() => adminApi.post(`/internships/postings/${posting.id}/${action}`), {
      success:
        action === "close"
          ? "Posting closed."
          : opensLater(posting)
            ? `Posting is on the website. Applications open on ${dateText(posting.opensAt)}.`
            : "Posting is now live.",
      refresh: ["/internships"],
    });
    if (result.ok) setConfirm(null);
  };

  return (
    <>
      <PageHeader
        title="Internships"
        description="Open a place only when there is a project and a supervisor to guide it."
        actions={
          canWrite && (
            <Button
              size="sm"
              onClick={() => {
                setCopyOf(null);
                setEditing("new");
              }}
            >
              <Plus aria-hidden /> New posting
            </Button>
          )
        }
      />
      <InternshipsTabs />

      {stats.data && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Open postings"
            value={stats.data.postings.published}
            hint={`${String(stats.data.postings.draft)} draft`}
          />
          <Stat
            label="Applications"
            value={stats.data.totalApplications}
            hint={`${String(stats.data.applications.submitted)} to review`}
          />
          <Stat
            label="Offer rate"
            value={`${String(stats.data.offerRate)}%`}
            hint="offered, accepted or placed"
          />
          <Stat label="Interns now" value={stats.data.activePlacements} />
        </div>
      )}

      {stats.data && stats.data.supervisors.length > 0 && (
        <section
          aria-label="Supervisor load"
          className="mb-6 rounded-xl border border-border bg-card p-4"
        >
          <h2 className="text-sm font-semibold">Supervisor capacity</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {stats.data.supervisors.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
              >
                {s.name}
                <StatusBadge
                  value={`${String(s.active)} of ${String(s.capacity)}`}
                  tone={s.active >= s.capacity ? "warn" : "good"}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <FilterBar
        onReset={() => {
          setStatus("");
          setPage(1);
        }}
        active={status !== ""}
      >
        <SelectFilter
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={["draft", "published", "closed"]}
        />
      </FilterBar>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Internship postings"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(p) => p.id}
            empty={
              <EmptyState
                title="No postings yet"
                text="Create one, assign a supervisor, then publish it."
              />
            }
            columns={[
              {
                key: "title",
                header: "Posting",
                cell: (p) => (
                  <>
                    <span className="font-medium">{p.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {DEPARTMENT_LABEL[p.department]}
                    </span>
                  </>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (p) => (
                  <>
                    <StatusBadge value={p.status} />
                    {p.status === "published" && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {deadlinePassed(p)
                          ? "Deadline passed: hidden"
                          : opensLater(p)
                            ? `Listed, opens ${dateText(p.opensAt)}`
                            : "Live on the website"}
                      </span>
                    )}
                  </>
                ),
              },
              { key: "slots", header: "Places", cell: (p) => String(p.slots) },
              {
                key: "sup",
                header: "Supervisors",
                cell: (p) =>
                  p.supervisors.length === 0
                    ? "None yet"
                    : p.supervisors.map((s) => s.name).join(", "),
              },
              { key: "closes", header: "Closes", cell: (p) => formatDate(p.closesAt) },
              {
                key: "actions",
                header: "Actions",
                cell: (p) =>
                  canWrite && (
                    <div className="flex gap-2">
                      {p.status !== "closed" && (
                        <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                          Edit
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Duplicate ${p.title}`}
                        title="Duplicate as a new draft"
                        onClick={() => {
                          setCopyOf(p);
                          setEditing("new");
                        }}
                      >
                        <Copy aria-hidden />
                      </Button>
                      {p.status === "draft" && (
                        <Button
                          size="sm"
                          onClick={() => setConfirm({ posting: p, action: "publish" })}
                        >
                          Publish
                        </Button>
                      )}
                      {p.status === "published" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirm({ posting: p, action: "close" })}
                        >
                          Close
                        </Button>
                      )}
                    </div>
                  ),
              },
            ]}
          />
          {query.data && (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              onPage={setPage}
            />
          )}
        </>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => {
          if (busy || o) return;
          setEditing(null);
          setCopyOf(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new"
                ? copyOf
                  ? "Duplicate posting"
                  : "New internship posting"
                : "Edit posting"}
            </DialogTitle>
            <DialogDescription>It stays hidden until you publish it.</DialogDescription>
          </DialogHeader>
          {editing !== null && (
            <PostingForm
              key={copyOf?.id ?? (editing === "new" ? "new" : editing.id)}
              initial={
                editing === "new"
                  ? copyOf
                    ? {
                        ...fromPosting(copyOf),
                        title: `${copyOf.title} (copy)`.slice(0, 100),
                        opensAt: "",
                        closesAt: dayFromNow(30),
                        startsOn: "",
                      }
                    : EMPTY
                  : fromPosting(editing)
              }
              supervisors={supervisors.data?.items ?? []}
              perSupervisor={perSupervisor}
              busy={busy}
              editing={editing !== "new"}
              onSubmit={(body) => void save(body)}
              {...(editing === "new"
                ? { onSubmitAndPublish: (b: Record<string, unknown>) => void saveAndPublish(b) }
                : {})}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.action === "publish" ? "Publish this internship?" : "Close this internship?"
        }
        description={
          confirm?.action === "publish"
            ? opensLater(confirm.posting)
              ? `It appears on the website now, and applications open on ${dateText(confirm.posting.opensAt)}. Capacity is checked first.`
              : "It becomes visible to everyone and applications open. Capacity is checked first."
            : "No new applications will be accepted. Applications already in progress continue."
        }
        confirmLabel={confirm?.action === "publish" ? "Publish" : "Close posting"}
        busy={busy}
        onConfirm={() => void changeState()}
      />
    </>
  );
}
