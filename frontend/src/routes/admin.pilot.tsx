import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Copy, Mail, Plus, Ban } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PilotReadout } from "@/components/admin/PilotReadout";
import { useCan } from "@/components/admin/meta";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  Notice,
  PageHeader,
  PageSkeleton,
  Pagination,
  Panel,
  SearchInput,
  SelectFilter,
  Stat,
  StatusBadge,
  inputCls,
  selectCls,
} from "@/components/admin/ui";
import { Progress } from "@/components/ui/progress";
import {
  INVITE_STATUS_FILTERS,
  adminApi,
  formatDate,
  useAdminAction,
  useAdminQuery,
} from "@/lib/admin";
import type { CreatedInvite, InviteRow, Page, PilotSummary } from "@/lib/admin";
import { inviteLink, parseInviteLines } from "@/lib/pilot";

export const Route = createFileRoute("/admin/pilot")({ component: PilotPage });

async function copy(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied.`);
  } catch {
    toast.error("Could not copy. Select the text and copy it by hand.");
  }
}

function PilotPage() {
  const summary = useAdminQuery<PilotSummary>("/pilot/summary");
  return (
    <>
      <PageHeader
        title="Pilot"
        description="Invite the first small group, watch how they use the platform, and decide the unlock rule from what they do."
      />
      {summary.isPending ? (
        <PageSkeleton rows={3} />
      ) : summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <Cohort summary={summary.data} />
      )}
    </>
  );
}

function Cohort({ summary }: { summary: PilotSummary }) {
  const percent = Math.min(100, Math.round((summary.admitted / summary.capacity) * 100));
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm sm:col-span-2">
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Places taken
            </p>
            <p className="text-sm tabular-nums text-muted-foreground">{summary.placesLeft} left</p>
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {summary.admitted}{" "}
            <span className="text-base font-medium text-muted-foreground">
              of {summary.capacity}
            </span>
          </p>
          <Progress
            value={percent}
            className="mt-3"
            aria-label={`${String(summary.admitted)} of ${String(summary.capacity)} places taken`}
          />
        </div>
        <Stat
          label="Sign-up"
          value={summary.inviteOnly ? "By invitation" : "Open"}
          tone={summary.inviteOnly ? undefined : "warn"}
          hint={
            <Link to="/admin/settings" className="underline">
              {summary.inviteOnly ? "Change in Settings" : "Switch on invitations in Settings"}
            </Link>
          }
        />
      </div>

      {!summary.inviteOnly && (
        <Notice kind="info">
          Sign-up is open to everyone. Invitations below only matter once you switch on “Sign-up by
          invitation only” in Settings. Do that before sending the first invitation.
        </Notice>
      )}

      <Tabs defaultValue="invitations">
        <TabsList>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="readout">Readout</TabsTrigger>
        </TabsList>
        <TabsContent value="invitations" className="mt-4 space-y-6">
          <Invite />
          <Invitations counts={summary.counts} />
        </TabsContent>
        <TabsContent value="readout" className="mt-4">
          <PilotReadout />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Invite() {
  const canManage = useCan("pilot:manage");
  const { run, busy } = useAdminAction();
  const [text, setText] = useState("");
  const [days, setDays] = useState("");
  const [made, setMade] = useState<CreatedInvite[]>([]);
  const parsed = parseInviteLines(text);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  if (!canManage)
    return <Notice kind="info">You can see invitations but only admins can create them.</Notice>;

  const create = async () => {
    const result = await run(
      () =>
        adminApi.post<{ items: CreatedInvite[] }>("/pilot/invites", {
          entries: parsed.entries.map((e) => ({
            ...e,
            ...(days === "" ? {} : { expiresInDays: Number(days) }),
          })),
        }),
      { success: "Invitations created.", refresh: ["/pilot"] },
    );
    if (result.ok) {
      setMade(result.data.items);
      setText("");
    }
  };

  return (
    <Panel
      title="Invite people"
      description="One person per line: a name, an email, or both. Each invitation works once."
    >
      <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
        <Field label="People" hint="Example: Aline Uwase, aline@example.rw">
          <textarea
            className={`${inputCls} min-h-32 font-mono`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Aline Uwase, aline@example.rw\nJean Paul Habimana\nchantal@example.rw"}
            spellCheck={false}
          />
        </Field>
        <div className="space-y-3">
          <Field label="Expires">
            <select className={selectCls} value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="">Never</option>
              <option value="7">After 7 days</option>
              <option value="14">After 14 days</option>
              <option value="30">After 30 days</option>
            </select>
          </Field>
          <Button
            className="w-full"
            disabled={busy || parsed.entries.length === 0 || parsed.problems.length > 0}
            onClick={() => void create()}
          >
            <Plus aria-hidden />
            Create {parsed.entries.length > 0 ? parsed.entries.length : ""} invitation
            {parsed.entries.length === 1 ? "" : "s"}
          </Button>
        </div>
      </div>
      {parsed.problems.length > 0 && (
        <ul className="mt-3 list-disc pl-5 text-sm text-destructive" role="alert">
          {parsed.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {made.length > 0 && (
        <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {made.length} created. Hand each link to its person.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void copy(
                  made.map((m) => `${m.label}: ${inviteLink(origin, m.code)}`).join("\n"),
                  "All links",
                )
              }
            >
              <Copy aria-hidden /> Copy all
            </Button>
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {made.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{m.label}</span>
                <code className="rounded bg-background px-1.5 py-0.5 text-xs">{m.code}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function Invitations({ counts }: { counts: PilotSummary["counts"] }) {
  const canManage = useCan("pilot:manage");
  const { run, busy } = useAdminAction();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [revoking, setRevoking] = useState<InviteRow | null>(null);
  const query = useAdminQuery<Page<InviteRow>>("/pilot/invites", {
    status: status || undefined,
    q: q || undefined,
    page,
    pageSize: 15,
  });
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <Panel
      title="Invitations"
      description={`${String(counts.active)} waiting, ${String(counts.used)} used, ${String(counts.revoked)} revoked${counts.expired > 0 ? `, ${String(counts.expired)} expired` : ""}.`}
    >
      <FilterBar
        active={status !== "" || q !== ""}
        onReset={() => {
          setStatus("");
          setQ("");
          setPage(1);
        }}
      >
        <SearchInput
          value={q}
          label="Search name, email or code"
          onSearch={(v) => {
            setQ(v);
            setPage(1);
          }}
        />
        <SelectFilter
          label="Status"
          value={status}
          options={INVITE_STATUS_FILTERS}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
      </FilterBar>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Pilot invitations"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(i) => i.id}
            empty={
              <EmptyState
                title="No invitations yet"
                text="Create the first ones above, then send each person their link."
              />
            }
            columns={[
              {
                key: "p",
                header: "Person",
                cell: (i) => (
                  <>
                    <span className="font-medium">{i.label}</span>
                    {i.email && (
                      <span className="block text-xs text-muted-foreground">{i.email}</span>
                    )}
                  </>
                ),
              },
              { key: "c", header: "Code", cell: (i) => <code className="text-xs">{i.code}</code> },
              {
                key: "s",
                header: "Status",
                cell: (i) => (
                  <>
                    <StatusBadge
                      value={i.status === "used" ? "completed" : i.status}
                      tone={i.status === "used" ? "good" : undefined}
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {i.usedAt
                        ? `Joined ${formatDate(i.usedAt)}`
                        : i.mailedAt
                          ? `Emailed ${formatDate(i.mailedAt)}`
                          : i.expiresAt
                            ? `Expires ${formatDate(i.expiresAt)}`
                            : ""}
                    </span>
                  </>
                ),
              },
              {
                key: "a",
                header: "Actions",
                cell: (i) =>
                  i.status === "active" || i.status === "claimed" ? (
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void copy(inviteLink(origin, i.code), "Link")}
                      >
                        <Copy aria-hidden /> Link
                      </Button>
                      {canManage && i.email && i.status === "active" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(() => adminApi.post(`/pilot/invites/${i.id}/send`), {
                              success: `Invitation emailed to ${i.email ?? "the person"}.`,
                              refresh: ["/pilot"],
                            })
                          }
                        >
                          <Mail aria-hidden /> {i.mailedAt ? "Resend" : "Email"}
                        </Button>
                      )}
                      {canManage && (
                        <Button size="sm" variant="ghost" onClick={() => setRevoking(i)}>
                          <Ban aria-hidden /> Revoke
                        </Button>
                      )}
                    </div>
                  ) : null,
              },
            ]}
          />
          <Pagination page={page} pageSize={15} total={query.data?.total ?? 0} onPage={setPage} />
        </>
      )}
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title="Revoke this invitation?"
        description={`The link for ${revoking?.label ?? "this person"} stops working. This cannot be undone, but you can create a new invitation.`}
        confirmLabel="Revoke"
        destructive
        busy={busy}
        onConfirm={async () => {
          if (revoking)
            await run(() => adminApi.post(`/pilot/invites/${revoking.id}/revoke`), {
              success: "Invitation revoked.",
              refresh: ["/pilot"],
            });
        }}
      />
    </Panel>
  );
}
