import { describe, expect, it } from "vitest";
import {
  createYoutubeResolver,
  isoDurationToSeconds,
  parseYoutubeLink,
  YoutubeResolveError,
} from "./youtube.resolve.js";

const ID = "dQw4w9WgXcQ";
const LIST = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";

describe("reading a pasted YouTube address", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`, ID],
    [`https://youtu.be/${ID}?si=abc`, ID],
    [`https://m.youtube.com/watch?v=${ID}&t=42s`, ID],
    [`https://www.youtube.com/embed/${ID}`, ID],
    [`https://www.youtube-nocookie.com/embed/${ID}?rel=0`, ID],
    [`https://www.youtube.com/shorts/${ID}`, ID],
    [`https://www.youtube.com/live/${ID}`, ID],
    [`youtube.com/watch?v=${ID}`, ID],
    [ID, ID],
  ])("finds the video in %s", (input, id) => {
    expect(parseYoutubeLink(input)).toMatchObject({ kind: "video", videoId: id });
  });

  it("tells a playlist page from a video that sits inside a playlist", () => {
    expect(parseYoutubeLink(`https://www.youtube.com/playlist?list=${LIST}`)).toEqual({
      kind: "playlist",
      playlistId: LIST,
    });
    expect(parseYoutubeLink(`https://www.youtube.com/watch?v=${ID}&list=${LIST}&index=2`)).toEqual({
      kind: "video",
      videoId: ID,
      playlistId: LIST,
    });
    expect(parseYoutubeLink(LIST)).toEqual({ kind: "playlist", playlistId: LIST });
  });

  it.each([
    "",
    "hello",
    "https://evil.example/watch?v=" + ID,
    "https://youtube.com.evil.example/watch?v=" + ID,
    "javascript:alert(1)",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/channel/UC123",
  ])("refuses %j", (input) => {
    expect(parseYoutubeLink(input)).toBeNull();
  });
});

describe("durations", () => {
  it("reads ISO 8601", () => {
    expect(isoDurationToSeconds("PT1H2M3S")).toBe(3723);
    expect(isoDurationToSeconds("PT45S")).toBe(45);
    expect(isoDurationToSeconds("PT10M")).toBe(600);
    expect(isoDurationToSeconds("P0D")).toBeNull();
    expect(isoDurationToSeconds("nonsense")).toBeNull();
  });
});

type Route = (url: URL) => Response | undefined;
function fakeFetch(...routes: Route[]) {
  const calls: string[] = [];
  const fn = ((input: string | URL) => {
    const url = new URL(input);
    calls.push(url.toString());
    for (const route of routes) {
      const res = route(url);
      if (res !== undefined) return Promise.resolve(res);
    }
    return Promise.resolve(new Response("no", { status: 404 }));
  }) as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("without an API key (public pages)", () => {
  const page = `<html>..."lengthSeconds":"754"...,"shortDescription":"Learn Git basics.\\nSecond line"...</html>`;
  const publicSite: Route = (u) => {
    if (u.pathname === "/oembed")
      return u.searchParams.get("url")?.includes(ID)
        ? json({ title: "Git in 12 minutes", author_name: "MDL Academy" })
        : json({}, 401);
    if (u.pathname === "/watch") return new Response(page);
    return undefined;
  };

  it("fills in title, channel, length and description for one video", async () => {
    const { fn } = fakeFetch(publicSite);
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve(`https://youtu.be/${ID}?si=x`);
    expect(r.kind).toBe("video");
    if (r.kind !== "video") return;
    expect(r.video).toMatchObject({
      videoId: ID,
      title: "Git in 12 minutes",
      channel: "MDL Academy",
      durationSec: 754,
      embeddable: true,
      thumbnailUrl: `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
    });
    expect(r.video.description).toBe("Learn Git basics.\nSecond line");
  });

  it("reports a private or embed-blocked video instead of failing", async () => {
    const { fn } = fakeFetch(publicSite);
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve("AAAAAAAAAAA");
    expect(r.kind === "video" && r.video.embeddable).toBe(false);
    expect(r.kind === "video" && r.video.problem).toMatch(/private|embedding/i);
  });

  it("still returns the video when the page cannot be read (length stays empty)", async () => {
    const { fn } = fakeFetch((u) =>
      u.pathname === "/oembed" ? json({ title: "T", author_name: "A" }) : undefined,
    );
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve(ID);
    expect(r.kind === "video" && r.video.durationSec).toBeNull();
    expect(r.kind === "video" && r.video.title).toBe("T");
  });

  it("reads the first videos of a playlist from the public feed", async () => {
    const feed = `<feed><title>Git course</title><author><name>MDL</name></author>
      <entry><yt:videoId>${ID}</yt:videoId></entry>
      <entry><yt:videoId>aaaaaaaaaaa</yt:videoId></entry></feed>`;
    const { fn } = fakeFetch(
      (u) => (u.pathname === "/feeds/videos.xml" ? new Response(feed) : undefined),
      publicSite,
    );
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve(
      `https://www.youtube.com/playlist?list=${LIST}`,
    );
    expect(r.kind).toBe("playlist");
    if (r.kind !== "playlist") return;
    expect(r.title).toBe("Git course");
    expect(r.source).toBe("public");
    expect(r.videos.map((v) => v.videoId)).toEqual([ID, "aaaaaaaaaaa"]);
  });

  it("refuses text that is not a YouTube address, without any network call", async () => {
    const { fn, calls } = fakeFetch();
    await expect(
      createYoutubeResolver({ fetchFn: fn }).resolve("https://evil.example/x"),
    ).rejects.toMatchObject({ code: "NOT_YOUTUBE" });
    expect(calls).toHaveLength(0);
  });

  it("only ever contacts YouTube", async () => {
    const { fn, calls } = fakeFetch(publicSite);
    await createYoutubeResolver({ fetchFn: fn }).resolve(ID);
    for (const c of calls) expect(new URL(c).hostname).toBe("www.youtube.com");
  });
});

describe("with an API key", () => {
  const apiSite: Route = (u) => {
    if (u.hostname !== "www.googleapis.com") return undefined;
    expect(u.searchParams.get("key")).toBe("K".repeat(24));
    if (u.pathname.endsWith("/videos"))
      return json({
        items: u.searchParams
          .get("id")
          ?.split(",")
          .filter((id) => id !== "bbbbbbbbbbb")
          .map((id) => ({
            id,
            snippet: { title: `Title ${id}`, description: "Desc", channelTitle: "MDL" },
            contentDetails: { duration: "PT5M30S" },
            status: { embeddable: id !== "ccccccccccc", privacyStatus: "unlisted" },
          })),
      });
    if (u.pathname.endsWith("/playlists"))
      return json({ items: [{ snippet: { title: "Course", channelTitle: "MDL" } }] });
    if (u.pathname.endsWith("/playlistItems"))
      return json({
        items: ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"].map((videoId) => ({
          contentDetails: { videoId },
        })),
      });
    return undefined;
  };

  it("reads exact lengths and flags videos that cannot be used", async () => {
    const { fn } = fakeFetch(apiSite);
    const r = await createYoutubeResolver({ apiKey: "K".repeat(24), fetchFn: fn }).resolve(
      `https://www.youtube.com/playlist?list=${LIST}`,
    );
    expect(r.kind).toBe("playlist");
    if (r.kind !== "playlist") return;
    expect(r.source).toBe("api");
    expect(r.videos.map((v) => [v.videoId, v.durationSec, v.embeddable])).toEqual([
      ["aaaaaaaaaaa", 330, true],
      ["bbbbbbbbbbb", null, false],
      ["ccccccccccc", 330, false],
    ]);
  });

  it("reports an upstream failure plainly", async () => {
    const { fn } = fakeFetch(() => new Response("quota", { status: 403 }));
    const error = await createYoutubeResolver({ apiKey: "K".repeat(24), fetchFn: fn })
      .resolve(ID)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(YoutubeResolveError);
    expect((error as YoutubeResolveError).code).toBe("UNAVAILABLE");
  });
});
