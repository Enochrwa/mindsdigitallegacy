import { describe, expect, it } from "vitest";
import { feedbackPath, messageIssue } from "./feedback";

describe("messageIssue", () => {
  it("wants a few words and not a novel", () => {
    expect(messageIssue("  no ")).not.toBeNull();
    expect(messageIssue("The video did not play")).toBeNull();
    expect(messageIssue("x".repeat(2001))).not.toBeNull();
    expect(messageIssue("x".repeat(2000))).toBeNull();
  });
});

describe("feedbackPath", () => {
  it("keeps only this site's path", () => {
    expect(feedbackPath("/courses/web-basics")).toBe("/courses/web-basics");
    expect(feedbackPath("/reset-password?token=secret")).toBe("/reset-password");
    expect(feedbackPath("/r/ABCD2345#x")).toBe("/r/ABCD2345");
    expect(feedbackPath("//evil.example")).toBe("/");
    expect(feedbackPath("/with space")).toBe("/");
    expect(feedbackPath("")).toBe("/");
  });
});
