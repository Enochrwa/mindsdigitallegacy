import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OFFER_STATUSES,
  OFFER_STATUS_LABEL,
  SPECIALIST_NOTE,
  allCourses,
  caseStudyCopy,
  corporateOffers,
  courseCategories,
  plannedCourses,
  portfolioCopy,
  projects,
  sectors,
  services,
} from "./content";
import { TEAM, contactEntries, footerContact, visibleTeam } from "./company";
import { COMPANY, TRADING_NAME, companyName, registrationLine } from "./legal";

// The proposal says MDL must not claim work, services or capacity it does not have (Sprint 7, G1 to G6).
describe("offer statuses (G3)", () => {
  const offers = [
    ...services.map((s) => ({ name: s.title, status: s.status })),
    ...sectors.map((s) => ({ name: s.title, status: s.status })),
    ...allCourses,
  ];

  it("gives every service, sector and course a known status", () => {
    expect(offers.length).toBeGreaterThan(30);
    for (const o of offers) expect(OFFER_STATUSES, o.name).toContain(o.status);
  });

  it("has a label for every status", () => {
    expect(OFFER_STATUS_LABEL).toEqual({ open: "Open now", pilot: "Pilot", soon: "Coming soon" });
  });

  it("marks as open only the courses that are really published", () => {
    const published = (
      JSON.parse(
        readFileSync(resolve(__dirname, "../../../backend/content/academy.json"), "utf8"),
      ) as {
        courses: { title: string }[];
      }
    ).courses.map((c) => c.title);
    const open = allCourses.filter((c) => c.status === "open").map((c) => c.name);
    expect(open.sort()).toEqual([...published].sort());
  });

  it("shows everything unconfirmed as coming soon", () => {
    expect(services.every((s) => s.status === "soon")).toBe(true);
    expect(sectors.every((s) => s.status === "soon")).toBe(true);
  });

  it("lists planned courses without the open ones", () => {
    expect(plannedCourses).not.toContain("Introduction to Computers");
    expect(plannedCourses).not.toContain("Office and productivity");
    expect(plannedCourses).not.toContain("Web development basics");
    expect(plannedCourses.length).toBe(allCourses.length - 4);
    expect(courseCategories.flatMap((c) => c.courses)).toHaveLength(allCourses.length);
  });
});

describe("portfolio (G1)", () => {
  it("does not say MDL delivered or completed these", () => {
    const text = JSON.stringify(portfolioCopy).toLowerCase();
    for (const word of ["deliver", "completed", "selected work"]) expect(text).not.toContain(word);
    expect(portfolioCopy.title).toBe("Examples of what we can build");
  });
});

describe("corporate checklist (G2, restored after L4 and B7)", () => {
  it("offers certificates and management reports, both on request and never as a standard package", () => {
    expect(corporateOffers.some((o) => /certificate/i.test(o.text))).toBe(true);
    expect(corporateOffers.some((o) => /report/i.test(o.text))).toBe(true);
    // Nothing on the checklist is promised as coming later: every item is something staff set up on request.
    for (const o of corporateOffers) expect(o.availability, o.text).toBe("on_request");
  });
});

describe("case studies (B5)", () => {
  it("says plainly that there are none yet, and does not call examples completed work", () => {
    expect(caseStudyCopy.empty).toMatch(/coming soon/i);
    expect(caseStudyCopy.examplesTitle).toBe(portfolioCopy.title);
    expect(JSON.stringify(portfolioCopy).toLowerCase()).not.toContain("completed");
  });
});

describe("services wording (G6)", () => {
  it("no longer offers security assessments, and says specialist work goes to partners", () => {
    const security = services.find((s) => s.title.startsWith("Cybersecurity"));
    expect(security?.items.join(" ")).not.toMatch(/assessment/i);
    expect(security?.items).toContain("Cybersecurity awareness and safe-practice training");
    expect(SPECIALIST_NOTE).toMatch(/qualified partners or declined/);
  });
});

describe("contact details (G4)", () => {
  it("shows only the fields that are set", () => {
    expect(contactEntries({ location: "Kigali, Rwanda" }).map((e) => e.key)).toEqual(["location"]);
    expect(
      contactEntries({ location: "Kigali, Rwanda", email: "  ", phone: "", hours: "9 to 5" }).map(
        (e) => e.key,
      ),
    ).toEqual(["location", "hours"]);
    expect(contactEntries({ location: "", email: "a@b.rw" }).map((e) => e.key)).toEqual(["email"]);
  });

  it("builds the footer line from set fields only", () => {
    expect(footerContact({ location: "Kigali, Rwanda" })).toBe("Kigali, Rwanda");
    expect(footerContact({ location: "Kigali, Rwanda", email: "hi@mdl.rw", hours: "x" })).toBe(
      "Kigali, Rwanda · hi@mdl.rw",
    );
  });
});

describe("company name and team (G5)", () => {
  it("invents nothing while the registration is empty", () => {
    expect(COMPANY).toEqual({});
    expect(companyName()).toBe(TRADING_NAME);
    expect(registrationLine()).toBeNull();
    expect(TEAM).toEqual([]);
  });

  it("uses the legal name and number once they are set", () => {
    expect(companyName({ legalName: " Minds Digital Legacy Ltd " })).toBe(
      "Minds Digital Legacy Ltd",
    );
    expect(registrationLine({ registrationNumber: "123456789" })).toBe(
      "Registration no. 123456789",
    );
    expect(companyName({ legalName: "  " })).toBe(TRADING_NAME);
  });

  it("shows a person only when confirmed and permission is on record", () => {
    const m = { name: "A", role: "r", confirmed: true, permissionRecorded: true };
    expect(
      visibleTeam([
        m,
        { ...m, name: "B", confirmed: false },
        { ...m, name: "C", permissionRecorded: false },
        { ...m, name: " " },
      ]).map((x) => x.name),
    ).toEqual(["A"]);
  });
});
