import { AppError, notFound } from "../../core/errors.js";
import { publicView, publishProblems, slugFor } from "./casestudies.rules.js";
import type { PublicCaseStudy } from "./casestudies.rules.js";
import { DuplicateSlugError } from "./casestudies.types.js";
import type {
  CaseStudy,
  CaseStudyConsent,
  CaseStudyContent,
  CaseStudyListQuery,
  CaseStudyRepository,
} from "./casestudies.types.js";

export interface CaseStudyDeps {
  caseStudies: CaseStudyRepository;
  now: () => Date;
}

export type CaseStudyService = ReturnType<typeof createCaseStudyService>;

export function createCaseStudyService({ caseStudies, now }: CaseStudyDeps) {
  async function mustFind(id: string): Promise<CaseStudy> {
    const cs = await caseStudies.findById(id);
    if (cs === null) throw notFound();
    return cs;
  }
  const stale = (): AppError =>
    new AppError(409, "STALE_VERSION", "Someone else changed this case study. Reload it.");

  return {
    list: (q: CaseStudyListQuery) => caseStudies.list(q),
    get: mustFind,

    async create(content: CaseStudyContent, actorId: string): Promise<CaseStudy> {
      for (let n = 0; n < 20; n += 1) {
        try {
          return await caseStudies.create(
            { ...content, slug: slugFor(content.title, n), createdBy: actorId },
            now(),
          );
        } catch (err) {
          if (!(err instanceof DuplicateSlugError)) throw err;
        }
      }
      throw new AppError(409, "SLUG_TAKEN", "Choose a different title.");
    },

    /** Edits content or records consent. A published case study must still be publishable after the edit. */
    async update(
      id: string,
      version: number,
      patch: Partial<CaseStudyContent> & { consent?: CaseStudyConsent },
    ): Promise<CaseStudy> {
      const current = await mustFind(id);
      if (patch.consent !== undefined && current.consent?.withdrawnAt !== undefined)
        throw new AppError(
          409,
          "CONSENT_WITHDRAWN",
          "The client withdrew consent. Make a new case study if they agree again.",
        );
      if (current.status === "published") {
        const merged: CaseStudy = {
          ...current,
          ...patch,
          consent: patch.consent ?? current.consent,
        };
        const problems = publishProblems(merged);
        if (problems.length > 0)
          throw new AppError(409, "PUBLISHED_INCOMPLETE", `Unpublish first. ${problems.join(" ")}`);
      }
      const updated = await caseStudies.update(id, version, patch, now());
      if (updated === null) throw stale();
      return updated;
    },

    async publish(id: string): Promise<CaseStudy> {
      const cs = await mustFind(id);
      if (cs.status === "published") return cs;
      const problems = publishProblems(cs);
      if (problems.length > 0)
        throw new AppError(409, "NOT_PUBLISHABLE", problems.join(" "));
      const published = await caseStudies.setStatus(id, "draft", "published", now());
      return published ?? (await mustFind(id));
    },

    async unpublish(id: string): Promise<CaseStudy> {
      const cs = await mustFind(id);
      if (cs.status === "draft") return cs;
      const draft = await caseStudies.setStatus(id, "published", "draft", now());
      return draft ?? (await mustFind(id));
    },

    /** The client takes consent back: unpublished at once, and it cannot be published again. */
    async withdrawConsent(id: string): Promise<CaseStudy> {
      const cs = await mustFind(id);
      if (cs.consent === undefined)
        throw new AppError(409, "NO_CONSENT", "No consent is recorded for this case study.");
      if (cs.consent.withdrawnAt !== undefined) return cs;
      const updated = await caseStudies.withdrawConsent(id, now());
      if (updated === null) throw notFound();
      return updated;
    },

    async remove(id: string): Promise<void> {
      const cs = await mustFind(id);
      if (cs.status === "published")
        throw new AppError(409, "PUBLISHED", "Unpublish a case study before deleting it.");
      if (!(await caseStudies.remove(id))) throw notFound();
    },

    /* ----- Public ----- */

    async publicList(): Promise<PublicCaseStudy[]> {
      return (await caseStudies.listPublished())
        .map(publicView)
        .filter((v): v is PublicCaseStudy => v !== null);
    },

    async publicGet(slug: string): Promise<PublicCaseStudy> {
      const cs = await caseStudies.findPublishedBySlug(slug);
      const view = cs === null ? null : publicView(cs);
      if (view === null) throw notFound();
      return view;
    },
  };
}
