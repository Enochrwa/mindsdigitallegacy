import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  ClientPanel,
  DocumentsPanel,
  MilestonesPanel,
  NotesPanel,
  PeoplePanel,
  PricingPanel,
  ReviewPanel,
  ScopePanel,
  StagePanel,
} from "@/components/admin/projects/ProjectPanels";
import { useCan } from "@/components/admin/meta";
import { ErrorState, PageHeader, PageSkeleton, StatusBadge } from "@/components/admin/ui";
import { useAdminQuery } from "@/lib/admin";
import { STAGE_LABEL } from "@/lib/delivery";
import type { ProjectDetail, StaffOption } from "@/lib/delivery";

export const Route = createFileRoute("/admin/projects/$id")({ component: ProjectPage });

function ProjectPage() {
  const { id } = Route.useParams();
  const canEdit = useCan("projects:manage");
  const query = useAdminQuery<{ project: ProjectDetail }>(`/projects/${id}`);
  const staff = useAdminQuery<{ items: StaffOption[] }>("/projects/staff");

  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending) return <PageSkeleton />;
  const project = query.data.project;
  // Keyed by version, so every panel starts from the saved values after each save instead of keeping stale drafts.
  const key = `${project.id}-${String(project.version)}`;

  return (
    <>
      <Link
        to="/admin/projects"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All projects
      </Link>
      <PageHeader
        title={project.title}
        description={`${project.client?.name ?? "Unknown client"}. Stage: ${STAGE_LABEL[project.stage]}.`}
        actions={<StatusBadge value={project.stage === "closed" ? "closed" : project.status} />}
      />
      <div className="grid gap-5">
        <StagePanel key={key} project={project} />
        <ClientPanel project={project} canEdit={canEdit} />
        <ScopePanel key={`scope-${key}`} project={project} canEdit={canEdit} />
        <PricingPanel key={`price-${key}`} project={project} canEdit={canEdit} />
        <MilestonesPanel key={`ms-${key}`} project={project} canEdit={canEdit} />
        <PeoplePanel
          key={`people-${key}`}
          project={project}
          staff={staff.data?.items ?? []}
          canEdit={canEdit}
        />
        <DocumentsPanel project={project} canEdit={canEdit} />
        <ReviewPanel project={project} canEdit={canEdit} />
        <NotesPanel project={project} canEdit={canEdit} />
      </div>
    </>
  );
}
