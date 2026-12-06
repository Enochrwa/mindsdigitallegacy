import { describe, expect, it } from "vitest";
import {
  checkFile,
  draftFromLink,
  draftFromVideo,
  formatBytes,
  formatTotal,
  isReady,
  splitLinks,
  summaryFrom,
  tidyTitle,
  titleFromFileName,
} from "./video";
import type { ResolvedVideo } from "./video";

const video: ResolvedVideo = {
  videoId: "dQw4w9WgXcQ",
  title: "Git basics | MDL Academy",
  description: "Learn Git in twelve minutes. Subscribe: https://example.com #git\nMore text.",
  durationSec: 754,
  thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  channel: "MDL Academy",
  embeddable: true,
};

describe("lessons from pasted videos", () => {
  it("tidies titles and writes a one-line summary", () => {
    expect(tidyTitle("Git basics | MDL Academy", "MDL Academy")).toBe("Git basics");
    expect(tidyTitle("Git basics - MDL (Official)", "MDL")).toBe("Git basics - MDL (Official)");
    expect(summaryFrom(video.description)).toBe("Learn Git in twelve minutes.");
    expect(summaryFrom("short")).toBe("");
    expect(summaryFrom("x".repeat(500), 100).length).toBeLessThanOrEqual(100);
  });

  it("is ready when title, video and length are known", () => {
    const d = draftFromVideo(video, "k1");
    expect(d).toMatchObject({
      title: "Git basics",
      video: { videoId: "dQw4w9WgXcQ", durationSec: 754 },
    });
    expect(d.problem).toBeUndefined();
    expect(isReady(d)).toBe(true);
  });

  it("asks for the length when YouTube would not say, and blocks unusable videos", () => {
    const unknown = draftFromVideo({ ...video, durationSec: null }, "k");
    expect(unknown.problem).toMatch(/length/i);
    expect(isReady(unknown)).toBe(false);
    expect(isReady({ ...unknown, video: { ...unknown.video!, durationSec: 60 } })).toBe(true);

    const blocked = draftFromVideo(
      { ...video, embeddable: false, problem: "This video is private." },
      "k",
    );
    expect(isReady({ ...blocked, video: { ...blocked.video!, durationSec: 60 } })).toBe(false);
  });

  it("caps a length beyond what the server accepts", () => {
    expect(draftFromVideo({ ...video, durationSec: 99_999 }, "k").video?.durationSec).toBe(14_400);
  });
});

describe("pasted text", () => {
  it("splits links on lines, spaces and commas, without repeats", () => {
    expect(splitLinks("a\nb, c  a\n\n")).toEqual(["a", "b", "c"]);
    expect(splitLinks("   ")).toEqual([]);
  });
});

describe("upload checks", () => {
  const MB = 1_048_576;
  it("accepts supported types within the limit", () => {
    expect(checkFile({ type: "video/mp4", size: 5 * MB }, 500 * MB)).toBeNull();
    expect(checkFile({ type: "video/webm", size: 1 }, 500 * MB)).toBeNull();
  });
  it("explains what is wrong", () => {
    expect(checkFile({ type: "application/pdf", size: 5 }, 500 * MB)).toMatch(/MP4/);
    expect(checkFile({ type: "video/mp4", size: 600 * MB }, 500 * MB)).toMatch(/YouTube/);
    expect(checkFile({ type: "video/mp4", size: 0 }, 500 * MB)).toMatch(/empty/);
  });
  it("prints sizes people can read", () => {
    expect(formatBytes(500)).toBe("1 KB");
    expect(formatBytes(5 * MB)).toBe("5.0 MB");
    expect(formatBytes(120 * MB)).toBe("120 MB");
    expect(formatBytes(3 * 1024 * MB)).toBe("3.0 GB");
  });
});

describe("uploaded and manually added lessons", () => {
  it("makes a readable title from a file name", () => {
    expect(titleFromFileName("03_Intro-to-Git_final.mp4")).toBe("Intro to Git final");
    expect(titleFromFileName("lesson 12 - Branches.webm")).toBe("Branches");
    expect(titleFromFileName("2024 recap.mov")).toBe("2024 recap");
    expect(titleFromFileName(".mp4")).toBe("");
  });

  it("formats totals for a glance", () => {
    expect(formatTotal(45)).toBe("45 s");
    expect(formatTotal(480)).toBe("8 min");
    expect(formatTotal(4320)).toBe("1 h 12 min");
    expect(formatTotal(7200)).toBe("2 h");
  });

  it("keeps a recognised link when YouTube cannot be read, until title and length are typed", () => {
    const d = draftFromLink("https://youtu.be/dQw4w9WgXcQ", "k1");
    expect(d?.video).toEqual({ provider: "youtube", videoId: "dQw4w9WgXcQ", durationSec: 0 });
    expect(d && isReady(d)).toBe(false);
    expect(draftFromLink("https://example.com/x", "k2")).toBeNull();
  });

  it("is not ready while a file is still being sent", () => {
    const base = draftFromLink("dQw4w9WgXcQ", "k") as NonNullable<ReturnType<typeof draftFromLink>>;
    const done = {
      ...base,
      title: "Intro",
      video: { provider: "youtube", videoId: "dQw4w9WgXcQ", durationSec: 60 } as const,
    };
    expect(isReady(done)).toBe(true);
    expect(
      isReady({ ...done, upload: { state: "uploading", progress: 0.4, fileName: "a.mp4" } }),
    ).toBe(false);
  });
});
