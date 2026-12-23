import { describe, expect, it } from "vitest";
import { blockOf, blockTime, testProgress, youtubeLiveAt, checksDue, isLate, pickSuggestions, scoreBlocks, suggestionLabel, type BlockScore, type CheckedPost } from "@/server/core/post-checks";
import type { PostingTimes } from "@/server/core/posting-times";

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
  it("stops retrying a failed check once it could only be late", () => {
    const live = p("a", "2026-12-20T13:30:00Z");
    const t = live.liveAt.getTime();
    const tried = new Set(["a:24"]);
    expect(checksDue([live], new Set(), new Date(t + 25 * H), tried)).toEqual([{ ...live, mark: 24 }]);
    expect(checksDue([live], new Set(), new Date(t + 26.5 * H), tried)).toEqual([]);
    expect(checksDue([live], new Set(), new Date(t + 26.5 * H))).toEqual([{ ...live, mark: 24 }]); // never tried: one late read is still saved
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

const own = (hour: number, count: number, median: number, status: BlockScore["status"] = "known"): BlockScore => ({ hour, count, median, views24: 100, views48: null, status });
const guess = (hours: number[]): PostingTimes => ({ refreshedAt: "2026-12-20T00:00:00Z", checked: 50, words: [], blocks: hours.map((hour) => ({ hour, count: 5, median: 1 })) });

describe("post checks: suggestions", () => {
  it("starts the test with no history", () => {
    expect(pickSuggestions([], null, guess([18, 20])).map((s) => [s.hour, s.source, s.pick])).toEqual([[8, "test", true], [18, "guess", false], [20, "guess", false]]);
  });
  it("alternates: after a test post the best block is the pick", () => {
    const s = pickSuggestions([own(18, 5, 1.2), own(8, 1, 0.9, "early")], 8, null);
    expect(s[0]).toMatchObject({ hour: 18, source: "own", pick: true });
    expect(s[1]).toMatchObject({ hour: 12, source: "test", pick: false });
  });
  it("breaks a tie by test order", () => {
    const counts = [own(8, 2, 1, "early"), own(12, 1, 1, "early"), own(14, 1, 1, "early"), own(0, 3, 1, "early")];
    expect(pickSuggestions(counts, 18, null)[0]).toMatchObject({ hour: 12, source: "test", count: 1, pick: true });
  });
  it("ends the test when every test block has 5 posts", () => {
    const done = [8, 12, 14, 0].map((h) => own(h, 5, 1));
    expect(pickSuggestions(done, 18, null).some((s) => s.source === "test")).toBe(false);
  });
  it("never shows an hour twice and at most 3 times", () => {
    const s = pickSuggestions([own(18, 5, 1.2), own(20, 2, 1, "early")], null, guess([18, 20, 22, 16]));
    expect(s).toHaveLength(3);
    expect(new Set(s.map((x) => x.hour)).size).toBe(3);
  });
  it("labels each source", () => {
    expect(suggestionLabel({ hour: 18, source: "own", count: 6, ratio: 2.1, pick: true }, "youtube")).toBe("From your 6 Shorts · 2.1× your usual");
    expect(suggestionLabel({ hour: 18, source: "own", count: 6, ratio: 2.1, pick: true }, "instagram")).toBe("From your 6 Reels · 2.1× your usual");
    expect(suggestionLabel({ hour: 8, source: "early", count: 3, ratio: 1.4, pick: false }, "youtube")).toBe("Early · 3 of 5");
    expect(suggestionLabel({ hour: 12, source: "test", count: 2, ratio: null, pick: true }, "youtube")).toBe("Test slot · 2 of 5");
    expect(suggestionLabel({ hour: 18, source: "guess", count: 0, ratio: null, pick: false }, "instagram")).toBe("Guess from similar Shorts · borrowed from YouTube");
    expect(suggestionLabel({ hour: 18, source: "guess", count: 0, ratio: null, pick: false }, "youtube")).toBe("Guess from similar Shorts");
    expect([blockTime(8), blockTime(0), blockTime(22)]).toEqual(["9:00 am", "1:00 am", "11:00 pm"]);
  });
});

describe("post checks: YouTube live time", () => {
  const done = at("2026-12-20T10:00:00Z");
  it("uses the go-live time when set, else the upload finish, for public", () => {
    expect(youtubeLiveAt({ visibility: "public", publish_at: "2026-12-20T13:30:00.000Z" }, done)).toEqual(at("2026-12-20T13:30:00Z"));
    expect(youtubeLiveAt({ visibility: "public", publish_at: null }, done)).toEqual(done);
  });
  it("uses the go-live time for a scheduled private video", () => {
    expect(youtubeLiveAt({ visibility: "private", publish_at: "2026-12-21T13:30:00Z" }, done)).toEqual(at("2026-12-21T13:30:00Z"));
  });
  it("skips unlisted, private with no go-live time, and unreadable metadata", () => {
    expect(youtubeLiveAt({ visibility: "unlisted", publish_at: null }, done)).toBeNull();
    expect(youtubeLiveAt({ visibility: "private", publish_at: null }, done)).toBeNull();
    expect(youtubeLiveAt({ visibility: "public", publish_at: "tomorrow" }, done)).toBeNull();
    expect(youtubeLiveAt(null, done)).toBeNull();
    expect(youtubeLiveAt({ visibility: "public" }, null)).toBeNull();
  });
});

describe("post checks: test progress", () => {
  it("lists each test block's count, or says the test finished", () => {
    expect(testProgress([own(8, 2, 1, "early"), own(14, 1, 1, "early"), own(18, 6, 1)])).toBe("Test: 9 am 2/5 · 1 pm 0/5 · 3 pm 1/5 · 1 am 0/5");
    expect(testProgress([8, 12, 14, 0].map((h) => own(h, 5, 1)))).toBe("Test finished");
  });
});
