import type { PartnerStatus } from "../partners/partners.types.js";
import type { Stage } from "../projects/projects.types.js";
import type { EntryKind, Figure, FigureBasis, FigureUnit, ImpactReport } from "./impact.types.js";

/** Plain facts, one row per project. The service builds these; nothing here talks to a database. */
export interface ProjectFact {
  clientId: string;
  stage: Stage;
  status: "active" | "on_hold" | "cancelled";
  closedReason?: string | undefined;
  rating?: number | undefined;
  wouldRecommend?: boolean | undefined;
  issueNotes: number;
}

export interface ImpactInput {
  now: Date;
  projects: ProjectFact[];
  courses: { active: number; completed: number; withdrawn: number };
  certificates: { valid: number; competencies: string[] };
  interns: {
    accepted: number;
    completed: number;
    withOutcomes: number;
    projectLinks: number;
  };
  partners: Record<PartnerStatus, number>;
  entries: { kind: EntryKind; amount: number }[];
  /** Names of record sets that were cut at the safety cap, so the report can say its count is a floor. */
  truncated: string[];
}

const round = (n: number, places = 1): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** A project counts as delivered once it reached handover, or closed as completed. */
export const isDelivered = (p: ProjectFact): boolean =>
  p.status !== "cancelled" &&
  (p.stage === "handover" ||
    p.stage === "support" ||
    (p.stage === "closed" && p.closedReason === "completed"));

/** "In use": handed over and still being supported, not closed. */
export const isInUse = (p: ProjectFact): boolean =>
  p.status === "active" && (p.stage === "handover" || p.stage === "support");

export function computeImpact(input: ImpactInput): ImpactReport {
  const asOf = input.now.toISOString();
  const fig = (
    key: string,
    label: string,
    value: number | null,
    unit: FigureUnit,
    source: string,
    opts: { basis?: FigureBasis; note?: string; capped?: string } = {},
  ): Figure => {
    const cappedNote =
      opts.capped !== undefined && input.truncated.includes(opts.capped)
        ? "Counted from the first records only; the true figure is at least this."
        : undefined;
    const note = [opts.note, cappedNote].filter((n): n is string => n !== undefined).join(" ");
    return {
      key,
      label,
      value,
      unit,
      source,
      basis: opts.basis ?? "measured",
      asOf,
      ...(note === "" ? {} : { note }),
    };
  };

  const delivered = input.projects.filter(isDelivered);
  const clientsServed = new Set(delivered.map((p) => p.clientId)).size;
  const rated = input.projects.filter((p) => p.rating !== undefined);
  const avgRating =
    rated.length === 0
      ? null
      : round(rated.reduce((sum, p) => sum + (p.rating ?? 0), 0) / rated.length, 2);
  const answeredRec = input.projects.filter((p) => p.wouldRecommend !== undefined);
  const recPct =
    answeredRec.length === 0
      ? null
      : round(
          (answeredRec.filter((p) => p.wouldRecommend === true).length / answeredRec.length) * 100,
        );
  const projectSrc = "Projects (admin console), by stage";
  const reviewSrc = "Client satisfaction forms stored on projects";

  const started = input.courses.active + input.courses.completed;
  const completionRate = started === 0 ? null : round((input.courses.completed / started) * 100);
  const distinctCompetencies = new Set(
    input.certificates.competencies.map((c) => c.trim().toLowerCase()),
  );
  const entrySum = (kind: EntryKind): { total: number; n: number } => {
    const rows = input.entries.filter((e) => e.kind === kind);
    return { total: rows.reduce((s, e) => s + e.amount, 0), n: rows.length };
  };
  const time = entrySum("time_saved_hours");
  const cost = entrySum("cost_saved_rwf");
  const enteredNote = "Entered by staff with the working shown. Not verified by the system.";
  const issueTotal = input.projects.reduce((s, p) => s + p.issueNotes, 0);

  return {
    generatedAt: asOf,
    sections: [
      {
        key: "clients",
        title: "Clients served and satisfaction",
        figures: [
          fig(
            "clients_served",
            "Clients with a delivered project",
            clientsServed,
            "count",
            projectSrc,
            { capped: "projects" },
          ),
          fig(
            "satisfaction_avg",
            "Average client rating (1 to 5)",
            avgRating,
            "rating",
            reviewSrc,
            {
              capped: "projects",
              note: `${String(rated.length)} responses.`,
            },
          ),
          fig("would_recommend", "Clients who would recommend us", recPct, "percent", reviewSrc, {
            capped: "projects",
            note: `${String(answeredRec.length)} answers.`,
          }),
        ],
      },
      {
        key: "systems",
        title: "Systems delivered and in use",
        figures: [
          fig("systems_delivered", "Systems delivered", delivered.length, "count", projectSrc, {
            capped: "projects",
          }),
          fig(
            "systems_in_use",
            "Systems in use (handover or support)",
            input.projects.filter(isInUse).length,
            "count",
            projectSrc,
            { capped: "projects" },
          ),
        ],
      },
      {
        key: "learning",
        title: "Learners trained",
        figures: [
          fig(
            "learners_started",
            "Course enrolments started",
            started,
            "count",
            "Enrolments (Academy), active and completed",
          ),
          fig(
            "courses_completed",
            "Courses completed",
            input.courses.completed,
            "count",
            "Enrolments marked complete by the completion rule",
          ),
          fig(
            "completion_rate",
            "Completion rate",
            completionRate,
            "percent",
            "Completed divided by started enrolments",
          ),
          fig(
            "certificates_valid",
            "Valid certificates",
            input.certificates.valid,
            "count",
            "Certificates (not revoked)",
            { capped: "certificates" },
          ),
          fig(
            "competencies_shown",
            "Different competencies shown",
            distinctCompetencies.size,
            "count",
            "Competencies on valid certificates",
            { capped: "certificates" },
          ),
        ],
      },
      {
        key: "interns",
        title: "Interns",
        figures: [
          fig(
            "interns_accepted",
            "Interns accepted",
            input.interns.accepted,
            "count",
            "Internship applications accepted or placed",
          ),
          fig(
            "interns_completed",
            "Placements completed",
            input.interns.completed,
            "count",
            "Internship placements ended as completed",
          ),
          fig(
            "interns_outcomes",
            "Completed placements with a completion record",
            input.interns.withOutcomes,
            "count",
            "Placement completion records",
            { capped: "placements" },
          ),
          fig(
            "interns_project_links",
            "Project work links recorded",
            input.interns.projectLinks,
            "count",
            "Placement completion records",
            { capped: "placements" },
          ),
        ],
      },
      {
        key: "savings",
        title: "Time or cost saved for clients",
        figures: [
          fig(
            "time_saved",
            "Hours saved",
            time.n === 0 ? null : time.total,
            "hours",
            "Impact entries typed in by staff",
            {
              basis: "staff_entered",
              note: `${enteredNote} ${String(time.n)} entries.`,
            },
          ),
          fig(
            "cost_saved",
            "Cost saved (RWF)",
            cost.n === 0 ? null : cost.total,
            "rwf",
            "Impact entries typed in by staff",
            {
              basis: "staff_entered",
              note: `${enteredNote} ${String(cost.n)} entries.`,
            },
          ),
        ],
      },
      {
        key: "partners",
        title: "Active partnerships",
        figures: [
          fig(
            "partners_working",
            "Partners working with us",
            input.partners.working,
            "count",
            "Partner records with status working and a signed agreement",
          ),
        ],
      },
      {
        key: "quality",
        title: "Quality and delivery issues",
        figures: [
          fig(
            "issues_logged",
            "Delivery issues logged",
            issueTotal,
            "count",
            "Project notes of kind issue",
            { capped: "projects" },
          ),
          fig(
            "projects_with_issues",
            "Projects with at least one issue",
            input.projects.filter((p) => p.issueNotes > 0).length,
            "count",
            "Project notes of kind issue",
            { capped: "projects" },
          ),
          fig(
            "low_ratings",
            "Reviews rated 2 or lower",
            rated.filter((p) => (p.rating ?? 5) <= 2).length,
            "count",
            reviewSrc,
            { capped: "projects" },
          ),
        ],
      },
    ],
  };
}

/** Rows for the CSV export: one per figure, with its source and its basis. */
export function reportRows(report: ImpactReport): (string | number | null)[][] {
  return report.sections.flatMap((s) =>
    s.figures.map((f) => [
      s.title,
      f.label,
      f.value,
      f.unit,
      f.basis,
      f.source,
      f.note ?? "",
      f.asOf,
    ]),
  );
}
