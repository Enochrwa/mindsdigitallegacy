import type { Page } from "../../core/page.js";
import { AppError, notFound } from "../../core/errors.js";
import type { CertificateRepository } from "../certificates/certificates.types.js";
import type { EnrolmentRepository } from "../courses/courses.repository.js";
import type {
  ApplicationRepository,
  PlacementRepository,
} from "../internships/internships.repository.js";
import type { PartnerRepository } from "../partners/partners.types.js";
import type { ProjectRepository } from "../projects/projects.types.js";
import { computeImpact } from "./impact.rules.js";
import type { ProjectFact } from "./impact.rules.js";
import type {
  ImpactEntry,
  ImpactEntryRepository,
  ImpactReport,
  NewImpactEntry,
} from "./impact.types.js";

export interface ImpactDeps {
  entries: ImpactEntryRepository;
  projects: ProjectRepository;
  enrolments: EnrolmentRepository;
  certificates: CertificateRepository;
  applications: ApplicationRepository;
  placements: PlacementRepository;
  partners: PartnerRepository;
  now: () => Date;
}

export type ImpactService = ReturnType<typeof createImpactService>;

/** Safety cap per record set, so one request can never walk an unbounded collection. */
export const RECORD_CAP = 5000;
const PAGE = 200;

/** Reads pages until the set ends or the cap is reached. Reports whether it stopped early. */
async function collect<T>(
  fetch: (page: number, pageSize: number) => Promise<Page<T>>,
  cap = RECORD_CAP,
): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  for (let page = 1; items.length < cap; page += 1) {
    const res = await fetch(page, PAGE);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return { items, truncated: false };
  }
  return { items: items.slice(0, cap), truncated: true };
}

export function createImpactService(deps: ImpactDeps) {
  async function report(): Promise<ImpactReport> {
    const truncated: string[] = [];
    const [projects, certs, placed, stats, apps, partners, entries] = await Promise.all([
      collect((page, pageSize) => deps.projects.list({ page, pageSize })),
      collect((page, pageSize) => deps.certificates.list({ page, pageSize, status: "valid" })),
      collect((page, pageSize) => deps.placements.list({ page, pageSize, status: "completed" })),
      deps.enrolments.statsByCourse(),
      deps.applications.countByStatus(),
      deps.partners.countByStatus(),
      deps.entries.all(RECORD_CAP),
    ]);
    if (projects.truncated) truncated.push("projects");
    if (certs.truncated) truncated.push("certificates");
    if (placed.truncated) truncated.push("placements");

    const facts: ProjectFact[] = projects.items.map((p) => ({
      clientId: p.clientId,
      stage: p.stage,
      status: p.status,
      closedReason: p.closedReason,
      rating: p.review?.rating,
      wouldRecommend: p.review?.wouldRecommend,
      issueNotes: p.notes.filter((n) => n.kind === "issue").length,
    }));
    const courses = Object.values(stats).reduce(
      (sum, s) => ({
        active: sum.active + s.active,
        completed: sum.completed + s.completed,
        withdrawn: sum.withdrawn + s.withdrawn,
      }),
      { active: 0, completed: 0, withdrawn: 0 },
    );
    const withCompletion = placed.items.filter((p) => p.completion !== undefined);
    return computeImpact({
      now: deps.now(),
      projects: facts,
      courses,
      certificates: {
        valid: certs.items.length,
        competencies: certs.items.flatMap((c) => c.competencies),
      },
      interns: {
        accepted: apps.accepted + apps.placed,
        completed: placed.items.length,
        withOutcomes: withCompletion.length,
        projectLinks: withCompletion.reduce(
          (n, p) => n + (p.completion?.projectLinks.length ?? 0),
          0,
        ),
      },
      partners,
      entries: entries.map((e) => ({ kind: e.kind, amount: e.amount })),
      truncated,
    });
  }

  return {
    report,
    listEntries: (q: { page: number; pageSize: number }) => deps.entries.list(q),

    async addEntry(
      input: Omit<NewImpactEntry, "recordedBy">,
      actorId: string,
    ): Promise<ImpactEntry> {
      if (input.projectId !== undefined && (await deps.projects.findById(input.projectId)) === null)
        throw new AppError(400, "VALIDATION_ERROR", "That project does not exist.");
      return deps.entries.create({ ...input, recordedBy: actorId }, deps.now());
    },

    async removeEntry(id: string): Promise<void> {
      if (!(await deps.entries.remove(id))) throw notFound();
    },
  };
}
