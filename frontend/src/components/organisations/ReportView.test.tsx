import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReportView } from "./ReportView";
import type { OrganisationReport } from "@/lib/delivery";

const base: OrganisationReport = {
  organisation: { id: "o1", name: "Hope School" },
  generatedAt: "2026-12-10T10:00:00.000Z",
  courses: [{ slug: "intro", title: "Intro to computers" }],
  members: { pending: 2, joined: 3, sharing: 1, notSharing: 2 },
  learners: [
    {
      userId: "u1",
      displayName: "Alice Uwase",
      email: "alice@hope.rw",
      courses: [
        {
          slug: "intro",
          title: "Intro to computers",
          status: "completed",
          completedAt: "2026-12-05T08:00:00.000Z",
          quizzes: [{ lessonTitle: "Quiz", bestPercent: 90, passed: true, attempts: 1 }],
        },
      ],
      certificates: [
        { courseTitle: "Intro to computers", issuedAt: "2026-12-05T08:00:00.000Z", valid: true },
      ],
    },
  ],
  totals: { completions: 1, certificates: 1 },
};

describe("ReportView", () => {
  it("shows the counts, including people who chose not to share, without naming them", () => {
    render(<ReportView report={base} />);
    expect(screen.getByText("Not sharing").nextSibling?.textContent).toBe("2");
    expect(screen.getByText(/2 people have joined but chose not to share/)).toBeInTheDocument();
    expect(screen.getByText(/Totals below cover the people shown/)).toBeInTheDocument();
  });

  it("lists only the sharing member, with course, quiz and certificate", () => {
    render(<ReportView report={base} />);
    const table = screen.getByRole("table", { name: /members who chose to share/i });
    const row = within(table).getByRole("row", { name: /Alice Uwase/ });
    expect(within(row).getByText(/Completed/)).toBeInTheDocument();
    expect(within(row).getByText("1 of 1")).toBeInTheDocument();
    expect(within(row).getByText(/Issued/)).toBeInTheDocument();
  });

  it("says plainly when nobody shares, rather than showing an empty table", () => {
    render(
      <ReportView
        report={{
          ...base,
          learners: [],
          members: { pending: 0, joined: 1, sharing: 0, notSharing: 1 },
          totals: { completions: 0, certificates: 0 },
        }}
      />,
    );
    expect(screen.getByText("Nobody is sharing progress yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks a revoked certificate as revoked", () => {
    const l = base.learners[0];
    if (!l) throw new Error("fixture");
    render(
      <ReportView
        report={{
          ...base,
          learners: [
            {
              ...l,
              certificates: [
                {
                  courseTitle: "Intro to computers",
                  issuedAt: "2026-12-05T08:00:00.000Z",
                  valid: false,
                },
              ],
            },
          ],
        }}
      />,
    );
    expect(screen.getByText("Revoked")).toBeInTheDocument();
  });

  it("uses singular wording for one person", () => {
    render(<ReportView report={{ ...base, members: { ...base.members, notSharing: 1 } }} />);
    expect(screen.getByText(/1 person has joined but chose not to share/)).toBeInTheDocument();
  });
});
