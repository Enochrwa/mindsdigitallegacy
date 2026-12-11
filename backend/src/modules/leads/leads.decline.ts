import { AppError, notFound } from "../../core/errors.js";
import type { Mailer } from "../auth/mailer.js";
import type { LeadAdminRepository } from "./leads.admin.js";
import type { Lead } from "./leads.model.js";

export interface DeclineDeps {
  leads: LeadAdminRepository;
  mailer: Mailer;
  now: () => Date;
}

export interface DeclineResult {
  lead: Lead;
  /** True when this call sent the fixed reply. False when it had already been sent. */
  replied: boolean;
}

/**
 * Staff mark a service request as outside what MDL can do well (Sprint 9, B4). The lead is closed, the staff
 * reason is kept on the record for the team, and the sender gets ONE fixed, polite reply that never repeats the
 * reason. Safe to repeat: the decision is recorded once, and the reply is claimed atomically before it is sent.
 */
export async function declineLead(
  deps: DeclineDeps,
  input: { id: string; reason: string; by: string },
): Promise<DeclineResult> {
  const found = await deps.leads.findById(input.id);
  if (found === null) throw notFound();
  if (found.kind !== "service_request")
    throw new AppError(400, "NOT_A_SERVICE_REQUEST", "Only service requests can be declined.");
  if (found.status === "converted" || found.projectId !== undefined)
    throw new AppError(
      409,
      "ALREADY_CONVERTED",
      "This request became a project and cannot be declined.",
    );

  const now = deps.now();
  let lead = found;
  if (found.beyondCompetence === undefined) {
    const declined = await deps.leads.decline(input.id, {
      reason: input.reason,
      by: input.by,
      at: now,
    });
    if (declined === null) {
      // Lost a race: someone else declined it or converted it between our read and our write.
      const again = await deps.leads.findById(input.id);
      if (again === null) throw notFound();
      if (again.status === "converted")
        throw new AppError(409, "ALREADY_CONVERTED", "This request became a project.");
      lead = again;
    } else {
      lead = declined;
    }
  }

  // The reply is claimed first: a retry after a crash sends it, a second click does not send it twice.
  const replied = await deps.leads.claimReply(input.id, now);
  if (replied) await deps.mailer.sendDelivery(lead.email, lead.fullName, "lead_declined");
  const fresh = (await deps.leads.findById(input.id)) ?? lead;
  return { lead: fresh, replied };
}
