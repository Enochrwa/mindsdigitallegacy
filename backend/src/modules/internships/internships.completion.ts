import type { User } from "../users/users.types.js";
import { DEPARTMENT_LABELS } from "./internships.labels.js";
import type { Placement, Posting } from "./internships.types.js";

/**
 * The completion letter (Sprint 10, M3). Built only from facts: who, what role, when, the learning outcomes,
 * project links, and the supervisor feedback that was chosen for the letter and was already visible to the
 * intern. Reviewer notes (applications) and every score are not inputs, so they cannot appear.
 * The wording a lawyer must approve (F5) is the fixed lines below; change them in one place.
 */
export interface CompletionLetter {
  internName: string;
  roleTitle: string;
  department: string;
  startsOn: string;
  endsOn: string;
  learningOutcomes: string[];
  projectLinks: string[];
  supervisorComments: string[];
  statement: string;
  disclaimer: string;
  supervisorName: string | null;
}

export const LETTER_STATEMENT =
  "This letter confirms that the person named above took part in a supervised internship placement with Minds Digital Legacy and completed it.";
export const LETTER_DISCLAIMER =
  "It records participation only. It is not a guarantee of employment, a qualification or a reference for any specific role.";

const day = (d: Date): string => d.toISOString().slice(0, 10);

/** Null unless the placement is completed, has a completion record, and the record says the letter may be shared. */
export function buildLetter(
  placement: Placement,
  posting: Posting | null,
  intern: User,
  supervisor: User | null,
): CompletionLetter | null {
  const c = placement.completion;
  if (placement.status !== "completed" || c === undefined || !c.letterShareable) return null;
  const chosen = new Set(c.letterFeedbackAt);
  const comments = placement.feedback
    .filter((f) => f.visibleToIntern && chosen.has(f.at.toISOString()))
    .map((f) => f.text);
  return {
    internName: intern.displayName,
    roleTitle: posting?.title ?? "Internship",
    department: posting === null ? "" : DEPARTMENT_LABELS[posting.department],
    startsOn: day(placement.startsOn),
    endsOn: day(placement.endsOn),
    learningOutcomes: c.learningOutcomes,
    projectLinks: c.projectLinks,
    supervisorComments: comments,
    statement: LETTER_STATEMENT,
    disclaimer: LETTER_DISCLAIMER,
    supervisorName: supervisor?.displayName ?? null,
  };
}

/** Plain-text version, for download. */
export function letterText(l: CompletionLetter): string {
  const lines = [
    "Minds Digital Legacy",
    "Internship completion letter",
    "",
    `Intern: ${l.internName}`,
    `Role: ${l.roleTitle}${l.department ? ` (${l.department})` : ""}`,
    `Period: ${l.startsOn} to ${l.endsOn}`,
    "",
    l.statement,
  ];
  if (l.learningOutcomes.length > 0)
    lines.push("", "Learning outcomes:", ...l.learningOutcomes.map((o) => `- ${o}`));
  if (l.projectLinks.length > 0)
    lines.push("", "Project work:", ...l.projectLinks.map((u) => `- ${u}`));
  if (l.supervisorComments.length > 0)
    lines.push("", "From the supervisor:", ...l.supervisorComments.map((t) => `"${t}"`));
  if (l.supervisorName !== null) lines.push("", `Supervisor: ${l.supervisorName}`);
  lines.push("", l.disclaimer);
  return lines.join("\n");
}
