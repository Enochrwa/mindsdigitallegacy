/** Helpers for the pilot cohort (Sprint 7): invitation links and the "paste a list" box. */

/** Matches the API's invitation codes: 8 characters, no look-alikes (0 O 1 I L). */
export const INVITE_CODE = /^[2-9A-HJKMNP-Z]{8}$/;

export const normaliseInvite = (raw: string | null | undefined): string | undefined => {
  const code = raw?.trim().toUpperCase();
  return code !== undefined && INVITE_CODE.test(code) ? code : undefined;
};

/** The address a person opens to sign up with their invitation. */
export const inviteLink = (origin: string, code: string): string =>
  `${origin.replace(/\/$/, "")}/register?invite=${encodeURIComponent(code)}`;

export interface InviteDraft {
  label: string;
  email?: string;
}
export interface ParsedInvites {
  entries: InviteDraft[];
  problems: string[];
}

export const MAX_INVITES_AT_ONCE = 50;
const EMAIL = /[^\s,;<>()"']+@[^\s,;<>()"']+\.[^\s,;<>()"']+/;

/**
 * One person per line. Accepted shapes: `Aline Uwase, aline@example.rw`, `Aline Uwase <aline@example.rw>`,
 * `aline@example.rw`, or just a name (a link to hand over yourself). Problems name the line so the
 * person can fix it; nothing is guessed silently.
 */
export function parseInviteLines(text: string): ParsedInvites {
  const entries: InviteDraft[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
  lines.forEach((line, index) => {
    const at = `Line ${String(index + 1)}`;
    const match = EMAIL.exec(line);
    const email = match?.[0].toLowerCase();
    const rest = (match === null ? line : line.replace(match[0], ""))
      .replace(/[<>,;]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const label = rest !== "" ? rest : (email?.split("@")[0] ?? "");
    if (label.length < 2) return void problems.push(`${at}: add a name of at least 2 letters.`);
    if (label.length > 80) return void problems.push(`${at}: the name is too long.`);
    if (line.includes("@") && email === undefined)
      return void problems.push(`${at}: that email address does not look right.`);
    const key = email ?? label.toLowerCase();
    if (seen.has(key)) return void problems.push(`${at}: listed twice.`);
    seen.add(key);
    entries.push(email === undefined ? { label } : { label, email });
  });
  if (entries.length > MAX_INVITES_AT_ONCE)
    problems.push(`At most ${String(MAX_INVITES_AT_ONCE)} invitations at a time.`);
  return { entries, problems };
}
