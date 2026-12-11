import { describe, expect, it } from "vitest";
import { buildReport, reportRows } from "./organisations.rules.js";
import type { MemberLearning } from "./organisations.rules.js";
import type { Membership, Organisation } from "./organisations.types.js";

const now = new Date("2026-12-10T10:00:00Z");
const org: Organisation = {
  id: "o1",
  name: "Hope School",
  contactName: "Head",
  contactEmail: "head@hope.rw",
  courseSlugs: ["intro"],
  managerIds: ["mgr"],
  status: "active",
  createdBy: "staff",
  createdAt: now,
  updatedAt: now,
};
const member = (id: string, over: Partial<Membership> = {}): Membership => ({
  id,
  organisationId: "o1",
  email: `${id}@hope.rw`,
  tokenHash: `h-${id}`,
  status: "joined",
  invitedAt: now,
  expiresAt: new Date("2027-01-01T00:00:00Z"),
  userId: `u-${id}`,
  shareProgress: true,
  joinedAt: now,
  ...over,
});
const learning = (id: string, completed = true): MemberLearning => ({
  userId: `u-${id}`,
  displayName: `Learner ${id}`,
  courses: [
    {
      slug: "intro",
      title: "Intro",
      status: completed ? "completed" : "active",
      completedAt: completed ? "2026-12-05T08:00:00.000Z" : undefined,
      quizzes: [{ lessonTitle: "Quiz", bestPercent: 90, passed: true, attempts: 1 }],
    },
  ],
  certificates: completed
    ? [{ courseTitle: "Intro", issuedAt: "2026-12-05T08:00:00.000Z", valid: true }]
    : [],
});

const build = (memberships: Membership[], ids: string[]) =>
  buildReport({
    organisation: org,
    courseTitles: [{ slug: "intro", title: "Intro" }],
    memberships,
    learning: new Map(ids.map((i) => [`u-${i}`, learning(i)])),
    now,
  });

describe("buildReport", () => {
  it("names only the members who agreed to share", () => {
    const r = build([member("a"), member("b", { shareProgress: false })], ["a", "b"]);
    expect(r.learners.map((l) => l.displayName)).toEqual(["Learner a"]);
    expect(r.members).toMatchObject({ joined: 2, sharing: 1, notSharing: 1 });
    const text = JSON.stringify(r);
    expect(text).not.toContain("Learner b");
    expect(text).not.toContain("b@hope.rw");
    expect(text).not.toContain("u-b");
  });

  it("ignores learning data for a member who did not share, even if it is passed in", () => {
    const r = build([member("b", { shareProgress: false })], ["b"]);
    expect(r.learners).toEqual([]);
    expect(r.totals).toEqual({ completions: 0, certificates: 0 });
  });

  it("keeps totals to the sharing members so a total cannot reveal who declined", () => {
    const all = build(
      [member("a"), member("b", { shareProgress: false }), member("c", { shareProgress: false })],
      ["a", "b", "c"],
    );
    expect(all.totals).toEqual({ completions: 1, certificates: 1 });
  });

  it("counts invited people without naming them, and leaves out revoked and left members", () => {
    const r = build(
      [
        member("a"),
        member("p", { status: "invited", userId: undefined, shareProgress: undefined }),
        member("old", {
          status: "invited",
          expiresAt: new Date("2026-01-01T00:00:00Z"),
          userId: undefined,
        }),
        member("r", { status: "revoked" }),
        member("l", { status: "left" }),
      ],
      ["a", "p", "r", "l"],
    );
    expect(r.members).toEqual({ pending: 1, joined: 1, sharing: 1, notSharing: 0 });
    expect(r.learners).toHaveLength(1);
  });

  it("treats a member who never answered the sharing question as not sharing", () => {
    const r = build([member("a", { shareProgress: undefined })], ["a"]);
    expect(r.learners).toEqual([]);
    expect(r.members.notSharing).toBe(1);
  });

  it("does not count a revoked certificate", () => {
    const l = learning("a");
    l.certificates = [{ courseTitle: "Intro", issuedAt: "2026-12-05T08:00:00.000Z", valid: false }];
    const r = buildReport({
      organisation: org,
      courseTitles: [],
      memberships: [member("a")],
      learning: new Map([["u-a", l]]),
      now,
    });
    expect(r.totals.certificates).toBe(0);
  });

  it("makes download rows for sharing members only", () => {
    const rows = reportRows(
      build([member("a"), member("b", { shareProgress: false })], ["a", "b"]),
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual([
      "Learner a",
      "a@hope.rw",
      "Intro",
      "completed",
      "2026-12-05",
      "1",
      "1",
      "issued",
    ]);
  });
});
