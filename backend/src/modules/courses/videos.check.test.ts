import { describe, expect, it } from "vitest";
import { checkVideos } from "./videos.check.js";

const video = (videoId: string) => ({ course: "c", lesson: videoId, videoId });

describe("lesson video check", () => {
  it("passes embeddable videos and explains the others", async () => {
    const asked: string[] = [];
    const problems = await checkVideos(
      [video("goodgoodgoo"), video("privateprvt"), video("networkdown")],
      (input) => {
        const url = input as string;
        asked.push(url);
        if (url.includes("networkdown")) return Promise.reject(new Error("offline"));
        return Promise.resolve(
          new Response("{}", { status: url.includes("privateprvt") ? 401 : 200 }),
        );
      },
    );
    expect(asked[0]).toContain("youtube.com/oembed?format=json&url=");
    expect(problems.map((p) => [p.videoId, p.reason])).toEqual([
      ["privateprvt", "private, or embedding is switched off"],
      ["networkdown", "could not reach YouTube"],
    ]);
  });
});
