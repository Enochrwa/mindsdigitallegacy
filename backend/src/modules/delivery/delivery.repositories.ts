import type { ImpactEntryRepository } from "../impact/impact.types.js";
import type { PartnerRepository } from "../partners/partners.types.js";
import type { CaseStudyRepository } from "../casestudies/casestudies.types.js";
import type {
  MembershipRepository,
  OrganisationRepository,
} from "../organisations/organisations.types.js";
import type {
  ClientRepository,
  ProjectDocumentRepository,
  ProjectRepository,
  ReviewRequestRepository,
} from "../projects/projects.types.js";

/** Everything Sprint 9 stores, handed to the app as one bundle (memory fakes in tests, Mongo in production). */
export interface DeliveryRepositories {
  clients: ClientRepository;
  projects: ProjectRepository;
  projectDocuments: ProjectDocumentRepository;
  reviewRequests: ReviewRequestRepository;
  caseStudies: CaseStudyRepository;
  organisations: OrganisationRepository;
  members: MembershipRepository;
  /** Sprint 10: partner records and staff-entered impact figures. */
  partners: PartnerRepository;
  impactEntries: ImpactEntryRepository;
}
