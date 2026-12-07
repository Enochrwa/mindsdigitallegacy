import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/admin/meta";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  SelectFilter,
  StatusBadge,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Page, StaffCertificate } from "@/lib/admin";

export const Route = createFileRoute("/admin/certificates")({ component: CertificatesPage });

const PAGE_SIZE = 25;

function CertificatesPage() {
  const canManage = useCan("certificates:manage");
  const { run, busy } = useAdminAction();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<StaffCertificate | null>(null);
  const query = useAdminQuery<Page<StaffCertificate>>("/certificates", {
    status,
    page,
    pageSize: PAGE_SIZE,
  });
  return (
    <>
      <PageHeader
        title="Certificates"
        description="Certificates issued to learners. Revoking one makes its public page answer “not verified”."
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
          options={["valid", "revoked"]}
        />
      </FilterBar>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Certificates"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(c) => c.id}
            empty={
              <EmptyState
                title="No certificates yet"
                text="They appear when learners finish a course."
              />
            }
            columns={[
              { key: "n", header: "Learner", cell: (c) => c.learnerName },
              { key: "c", header: "Course", cell: (c) => c.courseTitle },
              { key: "d", header: "Issued", cell: (c) => formatDate(c.issuedAt) },
              {
                key: "s",
                header: "Status",
                cell: (c) => (
                  <>
                    <StatusBadge value={c.status} />
                    {c.hidden ? (
                      <span className="ml-1 text-xs text-muted-foreground">hidden by learner</span>
                    ) : null}
                  </>
                ),
              },
              {
                key: "a",
                header: "",
                cell: (c) =>
                  canManage && c.status === "valid" ? (
                    <Button size="sm" variant="outline" onClick={() => setTarget(c)}>
                      Revoke
                    </Button>
                  ) : (
                    (c.revokeReason ?? "")
                  ),
              },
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
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Revoke this certificate?"
        description={
          target
            ? `${target.learnerName}, ${target.courseTitle}. The public page will stop verifying it.`
            : ""
        }
        confirmLabel="Revoke"
        destructive
        reasonLabel="Reason (kept in the audit log)"
        busy={busy}
        onConfirm={async (reason) => {
          if (target)
            await run(() => adminApi.post(`/certificates/${target.id}/revoke`, { reason }), {
              success: "Certificate revoked.",
              refresh: ["/certificates"],
            });
        }}
      />
    </>
  );
}
