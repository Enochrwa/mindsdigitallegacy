import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportCsvButton } from "@/components/admin/ExportButton";
import { useCan } from "@/components/admin/meta";
import { ReportView } from "@/components/organisations/ReportView";
import {
  ConfirmDialog,
  DataTable,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  PageSkeleton,
  Panel,
  StatusBadge,
  inputCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import { parseInviteLines } from "@/lib/delivery";
import type { OrganisationReport } from "@/lib/delivery";

export const Route = createFileRoute("/admin/organisations/$id")({ component: OrganisationPage });

interface Detail {
  organisation: {
    id: string;
    name: string;
    contactName: string;
    contactEmail: string;
    courseSlugs: string[];
    status: "active" | "archived";
  };
  managers: { id: string; displayName: string; email: string }[];
  members: {
    id: string;
    email: string;
    name?: string;
    status: "invited" | "joined" | "revoked" | "left";
    shareProgress: boolean | null;
    invitedAt: string;
    expiresAt: string;
    joinedAt?: string;
  }[];
}

function OrganisationPage() {
  const { id } = Route.useParams();
  const canManage = useCan("organisations:manage");
  const { run, busy } = useAdminAction();
  const query = useAdminQuery<Detail>(`/organisations/${id}`);
  const report = useAdminQuery<{ report: OrganisationReport }>(`/organisations/${id}/report`);
  const [list, setList] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [removing, setRemoving] = useState<Detail["members"][number] | null>(null);
  const refresh = ["/organisations"];

  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending) return <PageSkeleton />;
  const { organisation: org, managers, members } = query.data;
  const parsed = parseInviteLines(list);

  return (
    <>
      <Link
        to="/admin/organisations"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All organisations
      </Link>
      <PageHeader
        title={org.name}
        description={`${org.contactName}, ${org.contactEmail}. ${String(org.courseSlugs.length)} course${org.courseSlugs.length === 1 ? "" : "s"}.`}
        actions={
          canManage ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    adminApi.patch(`/organisations/${id}`, {
                      status: org.status === "active" ? "archived" : "active",
                    }),
                  { success: "Updated.", refresh },
                )
              }
            >
              {org.status === "active" ? "Archive" : "Reopen"}
            </Button>
          ) : (
            <StatusBadge value={org.status} />
          )
        }
      />
      <div className="grid gap-5">
        <Panel
          title="Invite people"
          description="One person per line, as an email address or “email, Name”. Each gets a personal link that works for 14 days."
        >
          {canManage && org.status === "active" ? (
            <>
              <Field label="People to invite">
                <textarea
                  className={inputCls}
                  rows={5}
                  value={list}
                  placeholder={"ange@school.rw, Ange Uwase\njean@school.rw"}
                  onChange={(e) => setList(e.target.value)}
                />
              </Field>
              {parsed.bad.length > 0 ? (
                <div className="mt-2">
                  <Notice kind="error">
                    These lines are not email addresses: {parsed.bad.slice(0, 3).join("; ")}
                    {parsed.bad.length > 3 ? " and more" : ""}.
                  </Notice>
                </div>
              ) : null}
              {parsed.entries.length > 200 ? (
                <div className="mt-2">
                  <Notice kind="error">Invite up to 200 people at a time.</Notice>
                </div>
              ) : null}
              <Button
                className="mt-3"
                size="sm"
                disabled={
                  busy ||
                  parsed.entries.length === 0 ||
                  parsed.bad.length > 0 ||
                  parsed.entries.length > 200
                }
                onClick={async () => {
                  const r = await run(
                    () =>
                      adminApi.post<{ invited: number; skipped: number }>(
                        `/organisations/${id}/invitations`,
                        { entries: parsed.entries },
                      ),
                    { refresh },
                  );
                  if (r.ok) {
                    setList("");
                    const { invited, skipped } = r.data;
                    const { toast } = await import("sonner");
                    toast.success(
                      `${String(invited)} invited${skipped > 0 ? `, ${String(skipped)} already on the list` : ""}.`,
                    );
                  }
                }}
              >
                Send {parsed.entries.length || ""} invitation
                {parsed.entries.length === 1 ? "" : "s"}
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {org.status === "archived"
                ? "This organisation is archived."
                : "You can view this organisation but not change it."}
            </p>
          )}
        </Panel>

        <Panel
          title="People"
          description="Whether each person chose to share their progress. Their learning is never shown here, only in the report below and only if they agreed."
        >
          <DataTable
            caption="Members"
            rows={members}
            rowKey={(m) => m.id}
            empty={<p className="text-sm text-muted-foreground">Nobody invited yet.</p>}
            columns={[
              {
                key: "e",
                header: "Person",
                cell: (m) => (
                  <>
                    {m.name ?? m.email}
                    {m.name ? (
                      <span className="block text-xs text-muted-foreground">{m.email}</span>
                    ) : null}
                  </>
                ),
              },
              {
                key: "s",
                header: "Status",
                cell: (m) => (
                  <StatusBadge
                    value={
                      m.status === "invited" && new Date(m.expiresAt) < new Date()
                        ? "expired"
                        : m.status
                    }
                  />
                ),
              },
              {
                key: "p",
                header: "Shares progress",
                cell: (m) => (m.status !== "joined" ? "-" : m.shareProgress ? "Yes" : "No"),
              },
              { key: "d", header: "Invited", cell: (m) => formatDate(m.invitedAt) },
              {
                key: "a",
                header: "",
                cell: (m) =>
                  canManage && (m.status === "invited" || m.status === "joined") ? (
                    <div className="flex gap-2">
                      {m.status === "invited" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => adminApi.post(`/organisations/${id}/members/${m.id}/resend`),
                              { success: "Invitation sent again." },
                            )
                          }
                        >
                          Send again
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setRemoving(m)}
                      >
                        {m.status === "joined" ? "Remove" : "Withdraw"}
                      </Button>
                    </div>
                  ) : null,
              },
            ]}
          />
        </Panel>

        <Panel
          title="Managers"
          description="People who may read this organisation's report when signed in. They must already have a verified account."
        >
          <ul className="space-y-1 text-sm">
            {managers.length === 0 ? (
              <li className="text-muted-foreground">No managers yet.</li>
            ) : null}
            {managers.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <span>
                  {m.displayName} <span className="text-xs text-muted-foreground">{m.email}</span>
                </span>
                {canManage ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(() => adminApi.del(`/organisations/${id}/managers/${m.id}`), {
                        success: "Manager removed.",
                        refresh,
                      })
                    }
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {canManage ? (
            <div className="mt-3 flex gap-2">
              <input
                aria-label="Manager's email"
                className={inputCls}
                type="email"
                placeholder="their account email"
                value={managerEmail}
                onChange={(e) => setManagerEmail(e.target.value)}
              />
              <Button
                size="sm"
                disabled={busy || !/.+@.+\..+/.test(managerEmail)}
                onClick={async () => {
                  const r = await run(
                    () =>
                      adminApi.post(`/organisations/${id}/managers`, {
                        email: managerEmail.trim(),
                      }),
                    { success: "Manager added.", refresh },
                  );
                  if (r.ok) setManagerEmail("");
                }}
              >
                Add
              </Button>
            </div>
          ) : null}
        </Panel>

        <Panel
          title="Report"
          description="Exactly what the organisation's managers see."
          actions={
            <ExportCsvButton
              path={`/organisations/${id}/report.csv`}
              filename={`training-report-${org.name}`}
            />
          }
        >
          {report.isError ? (
            <ErrorState error={report.error} onRetry={() => void report.refetch()} />
          ) : report.isPending ? (
            <PageSkeleton rows={3} />
          ) : (
            <ReportView report={report.data.report} />
          )}
        </Panel>
      </div>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing?.status === "joined" ? "Remove this person?" : "Withdraw this invitation?"}
        description={
          removing?.status === "joined"
            ? "They leave the group and lose the course access the group gave them. Their progress stays on their own account."
            : "The link in their email stops working."
        }
        confirmLabel={removing?.status === "joined" ? "Remove" : "Withdraw"}
        destructive
        busy={busy}
        onConfirm={async () => {
          if (removing)
            await run(() => adminApi.del(`/organisations/${id}/members/${removing.id}`), {
              success: "Done.",
              refresh,
            });
        }}
      />
    </>
  );
}
