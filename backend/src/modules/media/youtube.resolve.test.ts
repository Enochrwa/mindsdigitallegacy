import { describe, expect, it } from "vitest";
import {
  createYoutubeResolver,
  explainApiFailure,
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

  it("reports an unreachable YouTube plainly", async () => {
    const down = (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    const error = await createYoutubeResolver({ apiKey: "K".repeat(24), fetchFn: down })
      .resolve(ID)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(YoutubeResolveError);
    expect((error as YoutubeResolveError).code).toBe("UNAVAILABLE");
    expect((error as YoutubeResolveError).message).toMatch(/API key is also not working/);
  });
});

describe("when Google refuses the API key", () => {
  const refused =
    (reason: string, message: string): Route =>
    (u) =>
      u.hostname === "www.googleapis.com"
        ? json({ error: { code: 403, message, errors: [{ reason }] } }, 403)
        : undefined;
  const page = `..."videoDetails":{"videoId":"${ID}","title":"Git in 12 minutes","lengthSeconds":"754"...,"author":"MDL Academy"...`;
  const publicSite: Route = (u) => {
    if (u.pathname === "/oembed") return json({ title: "Git in 12 minutes", author_name: "MDL" });
    if (u.pathname === "/watch") return new Response(page);
    return undefined;
  };

  it("keeps working from the public pages and remembers why", async () => {
    const problems: string[] = [];
    const { fn, calls } = fakeFetch(
      refused("ipRefererBlocked", "Requests from referer <empty> are blocked."),
      publicSite,
    );
    const resolver = createYoutubeResolver({
      apiKey: "K".repeat(24),
      fetchFn: fn,
      onApiProblem: (p) => problems.push(p),
    });
    expect(resolver.exact).toBe(true);

    const r = await resolver.resolve(ID);
    expect(r.kind === "video" && r.video.title).toBe("Git in 12 minutes");
    expect(r.kind === "video" && r.video.durationSec).toBe(754);
    expect(resolver.exact).toBe(false);
    expect(resolver.health?.()).toMatchObject({ mode: "public", apiConfigured: true });
    expect(resolver.health?.().apiProblem).toMatch(/restricted to websites/);
    expect(problems).toHaveLength(1);

    // The refused key is left alone for a while: no second doomed call, no second log line.
    const before = calls.filter((c) => c.includes("googleapis")).length;
    await resolver.resolve(ID);
    expect(calls.filter((c) => c.includes("googleapis")).length).toBe(before);
    expect(problems).toHaveLength(1);
  });

  it("reads a whole playlist from the public pages when the key is refused", async () => {
    const html = [
      `"playlistMetadataRenderer":{"title":"Git course"}`,
      `"playlistVideoRenderer":{"videoId":"${ID}","title":{"runs":[{"text":"Intro"}]},"lengthSeconds":"60"}`,
      `"playlistVideoRenderer":{"videoId":"aaaaaaaaaaa","title":{"runs":[{"text":"[Private video]"}]},"isPlayable":false}`,
      `"playlistVideoRenderer":{"videoId":"bbbbbbbbbbb","title":{"simpleText":"Branches"},"lengthSeconds":"125"}`,
    ].join(",");
    const { fn } = fakeFetch(
      refused(
        "accessNotConfigured",
        "YouTube Data API v3 has not been used in project 1 or it is disabled.",
      ),
      (u) => (u.pathname === "/playlist" ? new Response(html) : undefined),
    );
    const r = await createYoutubeResolver({ apiKey: "K".repeat(24), fetchFn: fn }).resolve(LIST);
    expect(r.kind).toBe("playlist");
    if (r.kind !== "playlist") return;
    expect(r.source).toBe("public");
    expect(r.title).toBe("Git course");
    expect(r.videos.map((v) => [v.videoId, v.title, v.durationSec, v.embeddable])).toEqual([
      [ID, "Intro", 60, true],
      ["aaaaaaaaaaa", "", null, false],
      ["bbbbbbbbbbb", "Branches", 125, true],
    ]);
  });

  it("explains each kind of refusal in plain words", () => {
    const body = (reason: string, message = "") =>
      JSON.stringify({ error: { message, errors: [{ reason }] } });
    expect(explainApiFailure(403, body("ipRefererBlocked"))).toMatch(/websites/);
    expect(explainApiFailure(400, body("badRequest", "API key not valid."))).toMatch(/not valid/);
    expect(explainApiFailure(403, body("accessNotConfigured"))).toMatch(/not switched on/);
    expect(explainApiFailure(403, body("quotaExceeded"))).toMatch(/quota/);
    expect(explainApiFailure(500, "<html>oops</html>")).toMatch(/HTTP 500/);
  });

  it("does not blame the key when a playlist is simply private", async () => {
    const { fn } = fakeFetch((u) =>
      u.hostname === "www.googleapis.com"
        ? json({ error: { errors: [{ reason: "playlistNotFound" }] } }, 404)
        : undefined,
    );
    const resolver = createYoutubeResolver({ apiKey: "K".repeat(24), fetchFn: fn });
    await expect(resolver.resolve(LIST)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(resolver.exact).toBe(true);
  });
});

describe("when YouTube is busy or blocks this server", () => {
  it("does not hold it against the video: the person types the title and length", async () => {
    const { fn } = fakeFetch(() => new Response("slow down", { status: 429 }));
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve(ID);
    expect(r.kind === "video" && r.video).toMatchObject({
      embeddable: true,
      title: "",
      durationSec: null,
      unverified: true,
    });
  });

  it("falls back to the video page when oEmbed is busy", async () => {
    const page = `"videoDetails":{"videoId":"${ID}","title":"From the page","lengthSeconds":"90"},"author":"MDL"`;
    const { fn } = fakeFetch((u) =>
      u.pathname === "/oembed"
        ? new Response("busy", { status: 503 })
        : u.pathname === "/watch"
          ? new Response(page)
          : undefined,
    );
    const r = await createYoutubeResolver({ fetchFn: fn }).resolve(ID);
    expect(r.kind === "video" && r.video).toMatchObject({
      title: "From the page",
      durationSec: 90,
      channel: "MDL",
      embeddable: true,
    });
  });
});
