import {
  agreementState,
  expectedProfitRwf,
  milestoneTotals,
  nextStages,
} from "./projects.rules.js";
import type { Client, Project, ProjectDocument } from "./projects.types.js";

/** Staff-only. Chosen field by field, so a field added to the record later is not exposed by accident. */
export function clientDto(c: Client) {
  return {
    id: c.id,
    name: c.name,
    contactName: c.contactName,
    email: c.email,
    phone: c.phone,
    sector: c.sector,
    createdAt: c.createdAt,
  };
}

export function documentDto(d: ProjectDocument) {
  return {
    id: d.id,
    kind: d.kind,
    fileName: d.fileName,
    format: d.format,
    size: d.size,
    status: d.status,
    sentAt: d.sentAt,
    signedAt: d.signedAt,
    signedByName: d.signedByName,
    signedOn: d.signedOn,
    createdAt: d.createdAt,
  };
}

export function projectSummaryDto(p: Project, client: Client | undefined) {
  return {
    id: p.id,
    title: p.title,
    stage: p.stage,
    status: p.status,
    client: client === undefined ? null : { id: client.id, name: client.name },
    ownerId: p.ownerId,
    updatedAt: p.updatedAt,
    createdAt: p.createdAt,
    handoverAt: p.handoverAt,
    reviewed: p.review !== undefined,
  };
}

export function projectDto(
  p: Project,
  client: Client | null,
  documents: ProjectDocument[],
  staffNames: Record<string, string>,
) {
  return {
    id: p.id,
    clientId: p.clientId,
    client: client === null ? null : clientDto(client),
    title: p.title,
    stage: p.stage,
    status: p.status,
    closedReason: p.closedReason,
    closedAt: p.closedAt,
    intake: p.intake,
    scope: p.scope,
    estimate: p.estimate,
    pricing: p.pricing,
    ownerId: p.ownerId,
    memberIds: p.memberIds,
    internPlacementIds: p.internPlacementIds,
    organisationId: p.organisationId,
    milestones: p.milestones,
    notes: p.notes,
    stageHistory: p.stageHistory,
    handoverAt: p.handoverAt,
    reviewReminderAt: p.reviewReminderAt,
    review: p.review,
    version: p.version,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    // Worked out on the server so the screen and the export can never disagree.
    expectedProfitRwf: expectedProfitRwf(p),
    paymentTotals: milestoneTotals(p.milestones),
    nextStages: nextStages(p),
    agreement: agreementState(documents),
    documents: documents.map(documentDto),
    staffNames,
  };
}
