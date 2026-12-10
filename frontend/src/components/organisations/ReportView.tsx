import { formatDate } from "@/lib/admin";
import type { OrganisationReport } from "@/lib/delivery";

/**
 * The same report for staff and for the organisation's own managers. It says plainly who is not shown, so nobody
 * reads a short list as the whole group.
 */
export function ReportView({ report }: { report: OrganisationReport }) {
  const { members, learners, totals } = report;
  const stats: [string, number][] = [
    ["Joined", members.joined],
    ["Sharing progress", members.sharing],
    ["Not sharing", members.notSharing],
    ["Invited, not yet joined", members.pending],
  ];
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, n]) => (
          <div key={label} className="rounded-lg border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        Only people who chose to share their progress with {report.organisation.name} are listed by
        name.
        {members.notSharing > 0
          ? ` ${String(members.notSharing)} ${members.notSharing === 1 ? "person has" : "people have"} joined but chose not to share, so they are counted here and left out of every other figure.`
          : ""}{" "}
        Totals below cover the people shown.
      </p>
      <p className="text-sm">
        Courses completed: <strong>{totals.completions}</strong>. Certificates issued:{" "}
        <strong>{totals.certificates}</strong>.
      </p>
      {learners.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          Nobody is sharing progress yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Progress of members who chose to share it</caption>
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Name
                </th>
                <th scope="col" className="px-3 py-2">
                  Course
                </th>
                <th scope="col" className="px-3 py-2">
                  Status
                </th>
                <th scope="col" className="px-3 py-2">
                  Quizzes passed
                </th>
                <th scope="col" className="px-3 py-2">
                  Certificate
                </th>
              </tr>
            </thead>
            <tbody>
              {learners.flatMap((l) =>
                (l.courses.length === 0
                  ? [
                      {
                        slug: "",
                        title: "Not started",
                        status: "active" as const,
                        completedAt: undefined,
                        quizzes: [],
                      },
                    ]
                  : l.courses
                ).map((c) => {
                  const cert = l.certificates.find((x) => x.courseTitle === c.title);
                  return (
                    <tr key={`${l.userId}-${c.slug}`} className="border-t border-border">
                      <th scope="row" className="px-3 py-2 font-medium">
                        {l.displayName}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {l.email}
                        </span>
                      </th>
                      <td className="px-3 py-2">{c.title}</td>
                      <td className="px-3 py-2">
                        {c.status === "completed"
                          ? `Completed ${formatDate(c.completedAt)}`
                          : c.status === "withdrawn"
                            ? "Left the course"
                            : "In progress"}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {c.quizzes.filter((q) => q.passed).length} of {c.quizzes.length}
                      </td>
                      <td className="px-3 py-2">
                        {cert === undefined
                          ? "-"
                          : cert.valid
                            ? `Issued ${formatDate(cert.issuedAt)}`
                            : "Revoked"}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Prepared {formatDate(report.generatedAt, true)}.
      </p>
    </div>
  );
}
