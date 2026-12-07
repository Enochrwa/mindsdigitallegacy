import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCan } from "./meta";
import { Notice, Panel, selectCls } from "./ui";
import { adminApi, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { AdminUser, CourseOwner, Page } from "@/lib/admin";

/**
 * Who owns a course and whether they may publish it (L6). Staff with full course rights can hand a course to
 * an instructor or staff member. An instructor sees this panel read-only.
 */
export function OwnerPanel({
  courseId,
  owner,
}: {
  courseId: string;
  owner: CourseOwner | null | undefined;
}) {
  const canReassign = useCan("courses:manage_all");
  const canList = useCan("users:read");
  const { run, busy } = useAdminAction();
  const [choice, setChoice] = useState("");
  const people = ["instructor", "editor", "admin"].map((role) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a fixed list of three roles, so the hook count never changes
    useAdminQuery<Page<AdminUser>>("/users", { role, pageSize: 100 }, canReassign && canList),
  );
  const options = people.flatMap((q) => q.data?.items ?? []);
  return (
    <Panel
      title="Owner"
      description="The person responsible for this course. Instructors can edit only their own courses."
    >
      <p className="text-sm">
        {owner ? (
          <>
            <span className="font-medium">{owner.name}</span>{" "}
            {owner.staff ? "(MDL staff)" : "(instructor)"}
          </>
        ) : (
          "No owner: managed by MDL staff."
        )}
      </p>
      {owner && !owner.agreementOk ? (
        <div className="mt-3">
          <Notice kind="error">
            This owner has no instructor agreement on record, so the course cannot be published. An
            administrator records it on the person's page, or moves the course to a staff member.
          </Notice>
        </div>
      ) : null}
      {canReassign && canList ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="New owner"
            className={`${selectCls} max-w-xs`}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">Choose a new owner…</option>
            {options.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || choice === ""}
            onClick={() =>
              void run(() => adminApi.put(`/courses/${courseId}/owner`, { ownerId: choice }), {
                success: "Owner changed.",
                refresh: ["/courses"],
              })
            }
          >
            Change owner
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}
