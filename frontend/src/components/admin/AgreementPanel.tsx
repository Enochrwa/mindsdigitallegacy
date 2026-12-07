import { Button } from "@/components/ui/button";
import { useCan } from "./meta";
import { Panel } from "./ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";

interface AgreementList {
  currentVersion: string;
  items: { version: string; acceptedAt: string; note?: string }[];
}

/** Instructor agreements on record for one person. Recording is an administrator's job; the signed copy is kept off the platform. */
export function AgreementPanel({ userId }: { userId: string }) {
  const can = useCan("instructors:manage");
  const query = useAdminQuery<AgreementList>(`/instructors/${userId}/agreements`, undefined, can);
  const { run, busy } = useAdminAction();
  if (!can) return null;
  const current = query.data?.items.some((a) => a.version === query.data.currentVersion) ?? false;
  return (
    <Panel
      title="Instructor agreement"
      description="A course owned by an instructor can be published only once the current agreement is recorded."
    >
      <p className="text-sm">
        {current
          ? `Version ${query.data?.currentVersion ?? ""} is on record.`
          : `Version ${query.data?.currentVersion ?? ""} is not on record yet.`}
      </p>
      <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
        {query.data?.items.map((a) => (
          <li key={a.version}>
            Version {a.version}, accepted {formatDate(a.acceptedAt)}
            {a.note ? ` (${a.note})` : ""}
          </li>
        ))}
      </ul>
      {!current ? (
        <Button
          className="mt-3"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(
              () =>
                adminApi.post(`/instructors/${userId}/agreements`, {
                  note: "Signed copy filed off-platform",
                }),
              { success: "Agreement recorded.", refresh: ["/instructors", "/courses"] },
            )
          }
        >
          Record that the signed agreement was received
        </Button>
      ) : null}
    </Panel>
  );
}
