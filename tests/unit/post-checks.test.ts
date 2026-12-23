import { describe, expect, it } from "vitest";
import { blockOf, checksDue, isLate, scoreBlocks, type CheckedPost } from "@/server/core/post-checks";

const at = (iso: string) => new Date(iso);
const H = 3600_000;
const p = (ref: string, iso: string) => ({ platform: "youtube" as const, targetId: "c1", postRef: ref, liveAt: at(iso) });
const checked = (ref: string, iso: string, views24: number | null, late24 = false): CheckedPost => ({ targetId: "c1", postRef: ref, liveAt: at(iso), views24, late24, views48: null });

// 6 evening posts (18:30 IST, block 18) at 100 views and 5 morning posts (08:30 IST, block 8) at 200, one of each per day.
const elevenPosts: CheckedPost[] = [
  ...[1, 2, 3, 4, 5, 6].map((d) => checked(`e${d}`, `2026-12-0${d}T13:00:00Z`, 100)),
  ...[1, 2, 3, 4, 5].map((d) => checked(`m${d}`, `2026-12-0${d}T03:00:00Z`, 200)),
];

describe("post checks: timing", () => {
  it("puts a live time in its IST block", () => {
    expect(blockOf(at("2026-12-20T13:30:00Z"))).toBe(18); // 19:00 IST
    expect(blockOf(at("2026-12-20T18:45:00Z"))).toBe(0); // 00:15 IST next day
  });
  it("makes a check due at its mark and only while the post is at most 50 h old", () => {
    const live = p("a", "2026-12-20T13:30:00Z");
    const t = live.liveAt.getTime();
    expect(checksDue([live], new Set(), new Date(t + 24 * H - 60_000))).toEqual([]);
    expect(checksDue([live], new Set(), new Date(t + 24 * H + 10 * 60_000))).toEqual([{ ...live, mark: 24 }]);
    expect(checksDue([live], new Set(["a:24"]), new Date(t + 48 * H + 5 * 60_000))).toEqual([{ ...live, mark: 48 }]);
    expect(checksDue([live], new Set(), new Date(t + 50 * H + 60_000))).toEqual([]);
  });
  it("calls a check late only past 2 h after its mark", () => {
    const live = at("2026-12-20T13:30:00Z");
    expect(isLate(live, 24, new Date(live.getTime() + 26 * H))).toBe(false);
    expect(isLate(live, 24, new Date(live.getTime() + 27 * H))).toBe(true);
  });
});

describe("post checks: scoring", () => {
  it("scores each post against the 10 other posts nearest in time", () => {
    // Morning post: the 10 others are 6x100 and 4x200, median 100, ratio 2.0.
    // Evening post: 5x100 and 5x200, median 150, ratio 0.67 -> 0.7.
    expect(scoreBlocks(elevenPosts).map((b) => [b.hour, b.count, b.median, b.status])).toEqual([[8, 5, 2, "known"], [18, 6, 0.7, "known"]]);
  });
  it("keeps raw median views per block", () => {
    const b8 = scoreBlocks(elevenPosts).find((b) => b.hour === 8)!;
    expect([b8.views24, b8.views48]).toEqual([200, null]);
  });
  it("leaves baseline-less posts unscored", () => {
    const threePosts = elevenPosts.slice(0, 3);
    expect(scoreBlocks(threePosts)).toEqual([]);
  });
  it("leaves late and failed posts out of scores and baselines", () => {
    const lateHuge = checked("late", "2026-12-03T20:00:00Z", 99_999, true);
    const failed = checked("fail", "2026-12-04T20:00:00Z", null);
    expect(scoreBlocks([...elevenPosts, lateHuge, failed])).toEqual(scoreBlocks(elevenPosts));
  });
  it("marks a block with fewer than 5 scored posts as early", () => {
    const b = scoreBlocks(elevenPosts.slice(0, 9)); // 6 evening, 3 morning
    expect(b.find((x) => x.hour === 8)?.status).toBe("early");
  });
});
