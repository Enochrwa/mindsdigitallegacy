import { useQuery } from "@tanstack/react-query";
import { request } from "./api";

/**
 * Partners (Sprint 10, M1). Types and labels mirror backend/src/modules/partners. The nine profile types are the
 * working list from docs/22 and need checking against the proposal text; edit them here and in the backend together.
 */
export const PROFILE_TYPES = [
  "university_college",
  "tvet_school",
  "employer",
  "government_agency",
  "ngo_community",
  "technology_vendor",
  "expert_mentor",
  "funder_investor",
  "media_events",
] as const;
export type ProfileType = (typeof PROFILE_TYPES)[number];

export const PROFILE_LABEL: Record<ProfileType, string> = {
  university_college: "University or college",
  tvet_school: "TVET or secondary school",
  employer: "Employer or company",
  government_agency: "Government institution or agency",
  ngo_community: "NGO or community organisation",
  technology_vendor: "Technology company or vendor",
  expert_mentor: "Individual expert or mentor",
  funder_investor: "Funder or investor",
  media_events: "Media or events organiser",
};

export const MODELS = [
  "co_founder",
  "technical",
  "training",
  "institutional",
  "consultant",
  "mentor",
  "investor",
] as const;
export type Model = (typeof MODELS)[number];

export const MODEL_LABEL: Record<Model, string> = {
  co_founder: "Co-founder",
  technical: "Technical partner",
  training: "Training partner",
  institutional: "Institutional partner",
  consultant: "Consultant",
  mentor: "Mentor",
  investor: "Investor",
};

/** Plain one-line meanings for the public page. The terms of each partnership are always set out in writing. */
export const MODEL_TEXT: Record<Model, string> = {
  co_founder: "A long-term partner who shares in building and running MDL.",
  technical: "Engineering, tools or infrastructure that help us deliver systems.",
  training: "Teaching, content or venues for our Academy and group training.",
  institutional: "A school, university, agency or organisation working with us at scale.",
  consultant: "Specialist advice on a client project or in a sector.",
  mentor: "Guidance for our interns, learners or team.",
  investor: "Funding, on terms agreed in writing.",
};

export const AGREEMENT_STATUSES = ["none", "drafted", "signed"] as const;
export const AGREEMENT_LABEL: Record<(typeof AGREEMENT_STATUSES)[number], string> = {
  none: "No agreement yet",
  drafted: "Drafted, not signed",
  signed: "Signed",
};
export const PARTNER_STATUSES = ["prospect", "in_talks", "working", "paused", "ended"] as const;
export const NOTE_KINDS = ["note", "work", "payment"] as const;

/** The only shape the public sees. */
export interface PublicPartner {
  name: string;
  profile: string;
  models: string[];
  blurb: string;
}

export function usePublicPartners() {
  return useQuery({
    queryKey: ["partners"],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<PublicPartner[]> => {
      const r = await request<{ items: PublicPartner[] }>("GET", "/partners");
      if (!r.ok) throw new Error("unavailable");
      return r.data.items;
    },
  });
}
