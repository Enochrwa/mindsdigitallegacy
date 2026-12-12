import { createMongoImpactEntryRepository } from "../impact/impact.mongo.js";
import { createMongoPartnerRepository } from "../partners/partners.mongo.js";
import { createMongoCaseStudyRepository } from "../casestudies/casestudies.mongo.js";
import {
  createMongoMembershipRepository,
  createMongoOrganisationRepository,
} from "../organisations/organisations.mongo.js";
import {
  createMongoClientRepository,
  createMongoProjectDocumentRepository,
  createMongoProjectRepository,
  createMongoReviewRequestRepository,
} from "../projects/projects.mongo.js";
import type { DeliveryRepositories } from "./delivery.repositories.js";

export function createMongoDelivery(): DeliveryRepositories {
  return {
    clients: createMongoClientRepository(),
    projects: createMongoProjectRepository(),
    projectDocuments: createMongoProjectDocumentRepository(),
    reviewRequests: createMongoReviewRequestRepository(),
    caseStudies: createMongoCaseStudyRepository(),
    organisations: createMongoOrganisationRepository(),
    members: createMongoMembershipRepository(),
    partners: createMongoPartnerRepository(),
    impactEntries: createMongoImpactEntryRepository(),
  };
}
