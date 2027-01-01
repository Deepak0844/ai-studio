import { describe, expect, it } from "vitest";
import { matchPageReel, parsePageReels } from "@/server/core/facebook-reels";
import { createInstagramClient } from "@/server/providers/instagram/client";

const at = Date.parse("2026-12-31T12:45:18Z");
const reel = (id: string, text: string, createdAt: number) => ({ id, text, createdAt, views: 1 });

describe("facebook copies of Reels", () => {
  it("reads the Page's Reels and drops broken rows", () => {
    expect(parsePageReels({ data: [{ id: "1", created_time: "2026-12-31T12:48:15+0000", description: "a", views: 8875 }, { id: "2" }, null] })).toEqual([
      { id: "1", createdAt: Date.parse("2026-12-31T12:48:15Z"), text: "a", views: 8875 },
    ]);
    expect(parsePageReels({})).toEqual([]);
  });

  it("matches by caption even when posted days later", () => {
    const reels = [reel("1", "other", at), reel("2", "How a lift\n works", at + 5 * 86_400_000)];
    expect(matchPageReel(reels, { caption: "How a lift works ", postedAt: at })?.id).toBe("2");
  });

  it("falls back to the only Reel posted close by", () => {
    expect(matchPageReel([reel("1", "edited", at + 67_000), reel("2", "b", at + 86_400_000)], { caption: "x", postedAt: at })?.id).toBe("1");
  });

  it("never guesses between two", () => {
    expect(matchPageReel([reel("1", "x", at), reel("2", "x", at)], { caption: "x", postedAt: at })).toBeNull();
    expect(matchPageReel([reel("1", "a", at), reel("2", "b", at)], { caption: "x", postedAt: at })).toBeNull();
    expect(matchPageReel([reel("1", "a", at)], { caption: "x", postedAt: null })).toBeNull();
  });

  it("asks Meta for the average watch time", async () => {
    const urls: string[] = [];
    const client = createInstagramClient(async (url) => {
      urls.push(url);
      return new Response(JSON.stringify({ data: [{ name: "post_video_avg_time_watched", values: [{ value: 12_800 }] }] }));
    });
    expect(await client.pageReelWatchMs({ igUserId: "17", way: "facebook", token: "t" }, "F1")).toBe(12_800);
    expect(urls[0]).toMatch(/F1\/video_insights\?metric=post_video_avg_time_watched$/);
  });
});
