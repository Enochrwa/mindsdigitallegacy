import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ExportButton } from "@/components/admin/ExportButton";
import { useCan } from "@/components/admin/meta";
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  SearchInput,
  SelectFilter,
  StatusBadge,
} from "@/components/admin/ui";
import { formatDate, useAdminQuery } from "@/lib/admin";
import {
  PROJECT_STATUSES,
  STAGES,
  STAGE_LABEL,
  STATUS_LABEL,
  type ProjectList,
  type Stage,
} from "@/lib/delivery";

export const Route = createFileRoute("/admin/projects/")({ component: ProjectsPage });

const PAGE_SIZE = 25;

function ProjectsPage() {
  const canExport = useCan("export:data");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useAdminQuery<ProjectList>("/projects", {
    stage,
    status,
    q,
    page,
    pageSize: PAGE_SIZE,
  });
  const counts = query.data?.counts;

  return (
    <>
      <PageHeader
        title="Projects"
        description="Client work from first request to review. Projects start from a service request on the Leads page."
        actions={canExport && <ExportButton kind="projects" filters={{ stage, status, q }} />}
      />
      {counts ? (
        <ul className="mb-4 flex flex-wrap gap-2" aria-label="Projects per stage">
          {STAGES.map((s) => (
            <li key={s}>
              <button
                type="button"
                aria-pressed={stage === s}
                onClick={() => {
                  setStage(stage === s ? "" : s);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  stage === s
                    ? "border-accent bg-accent/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {STAGE_LABEL[s]} <span className="ml-1 tabular-nums">{counts[s]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <FilterBar
        active={stage !== "" || status !== "" || q !== ""}
        onReset={() => {
          setStage("");
          setStatus("");
          setQ("");
          setPage(1);
        }}
      >
        <SearchInput
          value={q}
          onSearch={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="Search by project title"
        />
        <SelectFilter
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[...PROJECT_STATUSES]}
        />
      </FilterBar>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Projects"
            loading={query.isPending}
            rows={query.data?.items}
            rowKey={(p) => p.id}
            empty={
              <EmptyState
                title="No projects yet"
                text="Open a service request on the Leads page and choose “Convert to project”."
              />
            }
            columns={[
              {
                key: "t",
                header: "Project",
                cell: (p) => (
                  <Link
                    to="/admin/projects/$id"
                    params={{ id: p.id }}
                    className="font-medium text-primary hover:underline"
                  >
                    {p.title}
                  </Link>
                ),
              },
              { key: "c", header: "Client", cell: (p) => p.client?.name ?? "-" },
              { key: "s", header: "Stage", cell: (p) => STAGE_LABEL[p.stage as Stage] },
              {
                key: "st",
                header: "Status",
                cell: (p) => (
                  <StatusBadge value={p.stage === "closed" ? "closed" : STATUS_LABEL[p.status]} />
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
    </>
  );
}
