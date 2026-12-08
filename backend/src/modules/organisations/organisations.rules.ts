import type { Membership, Organisation } from "./organisations.types.js";

/** What we know about one member's learning, gathered by the service. Only ever passed through `buildReport`. */
export interface MemberLearning {
  userId: string;
  displayName: string;
  courses: {
    slug: string;
    title: string;
    status: "active" | "completed" | "withdrawn";
    completedAt?: string | undefined;
    quizzes: { lessonTitle: string; bestPercent: number; passed: boolean; attempts: number }[];
  }[];
  certificates: { courseTitle: string; issuedAt: string; valid: boolean }[];
}

export interface SharedLearner extends MemberLearning {
  email: string;
}

export interface OrganisationReport {
  organisation: { id: string; name: string };
  generatedAt: string;
  courses: { slug: string; title: string }[];
  members: {
    /** Invited, not yet joined. Counted, never named. */
    pending: number;
    joined: number;
    /** Joined and chose to share their progress with the organisation. */
    sharing: number;
    /** Joined and chose not to share. Counted, never named, and left out of every other figure. */
    notSharing: number;
  };
  /** Named, and only the members who agreed. */
  learners: SharedLearner[];
  /** Over the sharing members only, so a total can never reveal what someone who declined did. */
  totals: { completions: number; certificates: number };
}

/**
 * Builds an organisation's report from consent, not from convenience. A member appears only if they joined AND
 * said yes to sharing; everyone else is a count. Learning data for members who did not share is ignored even if
 * the caller passes it in, so the rule holds whatever the data-gathering code does.
 */
export function buildReport(input: {
  organisation: Organisation;
  courseTitles: { slug: string; title: string }[];
  memberships: Membership[];
  learning: Map<string, MemberLearning>;
  now: Date;
}): OrganisationReport {
  const { organisation, memberships, learning, now } = input;
  const joined = memberships.filter((m) => m.status === "joined");
  const sharing = joined.filter((m) => m.shareProgress === true && m.userId !== undefined);

  const learners: SharedLearner[] = [];
  for (const m of sharing) {
    const data = m.userId === undefined ? undefined : learning.get(m.userId);
    if (data === undefined) continue;
    learners.push({ ...data, email: m.email });
  }
  learners.sort((a, b) => a.displayName.localeCompare(b.displayName));

  return {
    organisation: { id: organisation.id, name: organisation.name },
    generatedAt: now.toISOString(),
    courses: input.courseTitles,
    members: {
      pending: memberships.filter((m) => m.status === "invited" && m.expiresAt > now).length,
      joined: joined.length,
      sharing: sharing.length,
      notSharing: joined.length - sharing.length,
    },
    learners,
    totals: {
      completions: learners.reduce(
        (n, l) => n + l.courses.filter((c) => c.status === "completed").length,
        0,
      ),
      certificates: learners.reduce((n, l) => n + l.certificates.filter((c) => c.valid).length, 0),
    },
  };
}

/** Rows for the report download: one per sharing member and course. */
export function reportRows(report: OrganisationReport): string[][] {
  const head = [
    "Name",
    "Email",
    "Course",
    "Status",
    "Completed on",
    "Quizzes passed",
    "Quizzes taken",
    "Certificate",
  ];
  const rows: string[][] = [head];
  for (const l of report.learners) {
    if (l.courses.length === 0) rows.push([l.displayName, l.email, "", "", "", "", "", ""]);
    for (const c of l.courses) {
      const cert = l.certificates.find((x) => x.courseTitle === c.title);
      rows.push([
        l.displayName,
        l.email,
        c.title,
        c.status,
        c.completedAt?.slice(0, 10) ?? "",
        String(c.quizzes.filter((q) => q.passed).length),
        String(c.quizzes.length),
        cert === undefined ? "none" : cert.valid ? "issued" : "revoked",
      ]);
    }
  }
  return rows;
}

export const normaliseEmail = (email: string): string => email.trim().toLowerCase();
