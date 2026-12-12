import { describe, expect, it } from "vitest";
import { PRIVACY_NOTICE_VERSION } from "./api";
import { BUDGET_BANDS, SECTOR_OPTIONS, TIMELINES, toLeadPayload } from "./leads";

const base = { fullName: " Ada Uwase ", email: "ada@example.rw", phone: "+250 788 000 000" };

describe("toLeadPayload", () => {
  it("always carries consent, the notice version and trimmed values", () => {
    const p = toLeadPayload("contact", {
      values: { ...base, subject: "Services", message: "Hello there, a question." },
    });
    expect(p).toMatchObject({
      kind: "contact",
      fullName: "Ada Uwase",
      consent: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    });
    expect(p["message"]).toBe("Subject: Services\nHello there, a question.");
  });

  it("omits empty optional fields (the API rejects empty strings for some)", () => {
    const p = toLeadPayload("services", {
      values: {
        ...base,
        organization: "",
        service: "Web",
        budgetBand: " ",
        details: "Build us a website please.",
      },
    });
    expect(p).not.toHaveProperty("organization");
    expect(p).not.toHaveProperty("budgetBand");
    expect(p).not.toHaveProperty("website");
  });

  it("sends the API's codes for sector, budget band and timeline, never the labels", () => {
    const p = toLeadPayload("services", {
      values: {
        ...base,
        service: "Web",
        sector: "Healthcare",
        currentProcess: " Paper registers ",
        budgetBand: "2 to 5 million RWF",
        timeline: "In 1 to 3 months",
        details: "Build us a website please.",
      },
    });
    expect(p).toMatchObject({
      sector: "Healthcare",
      currentProcess: "Paper registers",
      budgetBand: "2m_5m",
      timeline: "1_3_months",
    });
    const unknown = toLeadPayload("services", {
      values: {
        ...base,
        service: "Web",
        budgetBand: "a million",
        timeline: "whenever",
        details: "Build us a website.",
      },
    });
    expect(unknown).not.toHaveProperty("budgetBand");
    expect(unknown).not.toHaveProperty("timeline");
  });

  it("offers every budget band and timeline the API accepts, and nothing else", () => {
    expect(BUDGET_BANDS.map(([c]) => c)).toEqual([
      "under_500k",
      "500k_2m",
      "2m_5m",
      "over_5m",
      "unsure",
    ]);
    expect(TIMELINES.map(([c]) => c)).toEqual([
      "asap",
      "within_1_month",
      "1_3_months",
      "3_6_months",
      "flexible",
    ]);
    expect(SECTOR_OPTIONS.at(-1)).toBe("Other");
  });

  it("sends only keys the strict API schema knows", () => {
    const known: Record<string, string[]> = {
      contact: [
        "kind",
        "fullName",
        "email",
        "phone",
        "message",
        "consent",
        "privacyNoticeVersion",
        "website",
      ],
      service_request: [
        "kind",
        "fullName",
        "email",
        "phone",
        "organization",
        "service",
        "budget",
        "sector",
        "currentProcess",
        "budgetBand",
        "timeline",
        "message",
        "consent",
        "privacyNoticeVersion",
        "website",
      ],
      partner_inquiry: [
        "kind",
        "fullName",
        "email",
        "phone",
        "organization",
        "partnerType",
        "message",
        "consent",
        "privacyNoticeVersion",
        "website",
      ],
      course_interest: [
        "kind",
        "fullName",
        "email",
        "phone",
        "ageBracket",
        "guardianContact",
        "interest",
        "message",
        "consent",
        "privacyNoticeVersion",
        "website",
      ],
      internship_interest: [
        "kind",
        "fullName",
        "email",
        "phone",
        "ageBracket",
        "guardianContact",
        "interest",
        "message",
        "consent",
        "privacyNoticeVersion",
        "website",
      ],
    };
    const everything = {
      ...base,
      subject: "s",
      message: "m",
      area: "a",
      portfolio: "p",
      about: "a",
      organization: "o",
      service: "s",
      budget: "b",
      currentProcess: "On paper",
      budgetBand: "2 to 5 million RWF",
      timeline: "In 1 to 3 months",
      details: "details here",
      sector: "x",
      topic: "t",
      participants: "5",
      course: "c",
      mode: "m",
      level: "l",
      notes: "n",
      type: "Academic",
      institution: "i",
      program: "p",
      department: "d",
      duration: "1 month",
      motivation: "mm",
      profile: "Employer or company",
      model: "Technical partner",
      offer: "Hosting credits",
    };
    for (const form of [
      "contact",
      "careers",
      "services",
      "corporate",
      "partner",
      "academy",
      "internships",
    ] as const) {
      const p = toLeadPayload(form, {
        values: everything,
        ageBracket: "under_16",
        guardianContact: "parent@example.rw",
        website: "x",
      });
      const allowed = known[p["kind"] as string] ?? [];
      for (const key of Object.keys(p)) expect(allowed, `${form}: ${key}`).toContain(key);
    }
  });

  it("maps age and guardian for course and internship interest, and the honeypot when filled", () => {
    const p = toLeadPayload("academy", {
      values: { ...base, course: "Excel", mode: "Online" },
      ageBracket: "under_16",
      guardianContact: "parent@example.rw",
      website: "spam",
    });
    expect(p).toMatchObject({
      kind: "course_interest",
      ageBracket: "under_16",
      guardianContact: "parent@example.rw",
      website: "spam",
    });
  });

  it("composes internship interest and message from the form fields", () => {
    const p = toLeadPayload("internships", {
      values: {
        ...base,
        department: "Software",
        type: "Academic",
        institution: "UR",
        program: "CS",
        motivation: "Learn.",
      },
      ageBracket: "16_plus",
    });
    expect(p["interest"]).toBe("Software (Academic)");
    expect(p["message"]).toBe("Institution: UR\nField of study: CS\nLearn.");
  });
});
