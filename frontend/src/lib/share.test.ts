import { describe, expect, it } from "vitest";
import { CHANNELS, X_LIMIT, messageFor, shareHref, xLength } from "./share";

const URL = "https://mdl.example/r/ABCD2345";

describe("share messages", () => {
  it.each(CHANNELS.map((c) => c.id))("%s carries the link and no pressure wording", (id) => {
    const text = messageFor(id, URL);
    expect(text).toContain(URL);
    expect(text.toLowerCase()).not.toMatch(
      /hurry|last chance|limited|only \d+ left|don't miss|expires/,
    );
  });

  it("is honest that the link helps the sender, wherever there is room for it", () => {
    for (const id of CHANNELS.map((c) => c.id).filter((c) => c !== "x"))
      expect(messageFor(id, URL)).toContain("helps me unlock");
  });

  it("fits in an X post even with a long address", () => {
    const long = `https://a-very-long-domain-name.example/r/ABCD2345?${"x".repeat(100)}`;
    expect(xLength(messageFor("x", long), long)).toBeLessThanOrEqual(X_LIMIT);
  });
});

describe("shareHref", () => {
  it("builds plain links that carry the text and the address, encoded", () => {
    const text = messageFor("whatsapp", URL);
    expect(shareHref("whatsapp", text, URL)).toBe(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
    );
    expect(shareHref("linkedin", text, URL)).toContain(encodeURIComponent(URL));
    expect(shareHref("email", text, URL)).toMatch(/^mailto:\?subject=/);
    const tg = shareHref("telegram", text, URL) ?? "";
    expect(tg).toContain(`url=${encodeURIComponent(URL)}`);
    expect(decodeURIComponent(tg.split("&text=")[1] ?? "")).not.toContain(URL);
  });

  it("has no web link where the site cannot post for the person", () => {
    expect(shareHref("instagram", "x", URL)).toBeNull();
  });

  it("never puts raw user text into a link unencoded", () => {
    const evil = `hello & <script>"'`;
    for (const id of ["whatsapp", "x", "email", "telegram"] as const) {
      const href = shareHref(id, evil, URL) ?? "";
      expect(href).not.toContain("<script>");
      expect(href).not.toContain(" ");
    }
  });
});
