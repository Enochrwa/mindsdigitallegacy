import { describe, expect, it } from "vitest";
import { inviteLink, normaliseInvite, parseInviteLines } from "./pilot";

describe("invitation codes", () => {
  it("accepts a well-formed code in any case and rejects look-alikes and junk", () => {
    expect(normaliseInvite(" ab2cd3ef ")).toBe("AB2CD3EF");
    expect(normaliseInvite("AB0CD3EF")).toBeUndefined();
    expect(normaliseInvite("short")).toBeUndefined();
    expect(normaliseInvite(null)).toBeUndefined();
  });

  it("builds a sign-up link without doubling slashes or leaking anything else", () => {
    expect(inviteLink("https://mdl.rw/", "AB2CD3EF")).toBe(
      "https://mdl.rw/register?invite=AB2CD3EF",
    );
  });
});

describe("parseInviteLines", () => {
  it("reads names, emails and both together", () => {
    const { entries, problems } = parseInviteLines(
      [
        "Aline Uwase, Aline@Example.rw",
        "Jean Paul <jp@example.rw>",
        "chantal@example.rw",
        "Claude from the school",
        "",
      ].join("\n"),
    );
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      { label: "Aline Uwase", email: "aline@example.rw" },
      { label: "Jean Paul", email: "jp@example.rw" },
      { label: "chantal", email: "chantal@example.rw" },
      { label: "Claude from the school" },
    ]);
  });

  it("names the line of every problem and keeps the good ones", () => {
    const { entries, problems } = parseInviteLines("A\nBad Email, nope@\nOk Person\nOk Person");
    expect(entries).toEqual([{ label: "Ok Person" }]);
    expect(problems).toEqual([
      "Line 1: add a name of at least 2 letters.",
      "Line 2: that email address does not look right.",
      "Line 4: listed twice.",
    ]);
  });

  it("refuses more than the API accepts", () => {
    const text = Array.from({ length: 51 }, (_, i) => `Person ${String(i)}`).join("\n");
    expect(parseInviteLines(text).problems).toContain("At most 50 invitations at a time.");
  });
});
