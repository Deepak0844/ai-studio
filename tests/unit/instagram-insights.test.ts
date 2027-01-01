import { describe, expect, it } from "vitest";
import { insightValue, parseReelStats } from "@/server/core/instagram-insights";
import { createInstagramClient, InstagramApiError } from "@/server/providers/instagram/client";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("instagram insights", () => {
  it("reads media values and account totals, null when missing", () => {
    const s = parseReelStats({ data: [{ name: "views", values: [{ value: 12 }] }, { name: "ig_reels_avg_watch_time", values: [{ value: 7400 }] }] });
    expect(s).toMatchObject({ views: 12, avgWatchMs: 7400, likes: null });
    expect(insightValue({ data: [{ name: "reach", total_value: { value: 90 } }] }, "reach")).toBe(90);
    expect(insightValue({}, "reach")).toBeNull();
  });

  it("asks for followers and the date range, with the token only in the header", async () => {
    const urls: string[] = [];
    const client = createInstagramClient(async (url) => {
      urls.push(url);
      return url.includes("/insights") ? reply({ data: [{ name: "views", total_value: { value: 5 } }] }) : reply({ followers_count: 3 });
    });
    expect(await client.accountStats({ igUserId: "17", way: "instagram", token: "SECRET" }, 100, 200)).toEqual({ followers: 3, reach: null, views: 5 });
    expect(urls[1]).toContain("17/insights?metric=reach,views&period=day&metric_type=total_value&since=100&until=200");
    expect(urls.join()).not.toContain("SECRET");
  });

  it("reads the Facebook plays of a Reel in a call of their own", async () => {
    const urls: string[] = [];
    const client = createInstagramClient(async (url) => {
      urls.push(url);
      return reply({ data: [{ name: "facebook_views", values: [{ value: 8875 }] }] });
    });
    expect(await client.facebookViews({ igUserId: "17", way: "facebook", token: "t" }, "M1")).toBe(8875);
    expect(urls).toEqual([expect.stringMatching(/M1\/insights\?metric=facebook_views$/)]);
  });

  it("tells a missing permission from an expired login", async () => {
    const client = createInstagramClient(async () => reply({ error: { code: 10, message: "no permission" } }, 400));
    const e = await client.reelStats({ igUserId: "17", way: "facebook", token: "t" }, "M1").catch((x: unknown) => x as InstagramApiError);
    expect(e).toMatchObject({ isPermission: true, isAuth: false });
  });
});
