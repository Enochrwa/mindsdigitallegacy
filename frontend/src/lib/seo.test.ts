import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { OG_CARDS, courseCard, previewMeta } from "./seo";

const input = { title: "T", description: "D", card: "default", path: "/x" } as const;
const has = (meta: ReturnType<typeof previewMeta>, key: string): boolean =>
  meta.some((m) => ("property" in m && m.property === key) || ("name" in m && m.name === key));

describe("previewMeta", () => {
  it("writes no image tags without a site address", () => {
    const meta = previewMeta(input, "");
    expect(has(meta, "og:image")).toBe(false);
    expect(has(meta, "twitter:image")).toBe(false);
    expect(has(meta, "og:title")).toBe(true);
  });

  it("writes absolute image and page addresses with one", () => {
    const meta = previewMeta(input, "https://mdl.example");
    expect(meta).toContainEqual({
      property: "og:image",
      content: "https://mdl.example/og/default.png",
    });
    expect(meta).toContainEqual({ property: "og:url", content: "https://mdl.example/x" });
    expect(meta).toContainEqual({ property: "og:image:width", content: "1200" });
  });
});

describe("courseCard", () => {
  it("uses a course's own card, and the general one otherwise", () => {
    expect(courseCard("internet-and-email")).toBe("course-internet-and-email");
    expect(courseCard("brand-new-course")).toBe("default");
    expect(courseCard("../../etc/passwd")).toBe("default");
  });
});

describe("the card files", () => {
  it.each(OG_CARDS)("%s.png exists and is a 1200 x 630 PNG", (name) => {
    const file = readFileSync(resolve(__dirname, `../../public/og/${name}.png`));
    expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(file.readUInt32BE(16)).toBe(1200);
    expect(file.readUInt32BE(20)).toBe(630);
    expect(file.length).toBeLessThan(300 * 1024);
  });
});
