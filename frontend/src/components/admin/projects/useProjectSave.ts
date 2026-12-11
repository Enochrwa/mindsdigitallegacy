import { adminApi, useAdminAction } from "@/lib/admin";
import type { ApiResult } from "@/lib/api";
import type { ProjectDetail } from "@/lib/delivery";

/** Saves part of the record. The version the page loaded travels with it, so a stale page is refused, not merged. */
export function useProjectSave(project: ProjectDetail) {
  const { run, busy } = useAdminAction();
  const save = (edit: Record<string, unknown>, success: string): Promise<ApiResult<unknown>> =>
    run(() => adminApi.put(`/projects/${project.id}`, { version: project.version, ...edit }), {
      success,
      refresh: ["/projects"],
    });
  return { save, busy };
}
