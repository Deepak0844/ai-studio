import { describe, expect, it, vi } from "vitest";
import { CHECK_UNITS } from "@/server/core/rank-chance";
import { QUOTA_KEPT_FOR_UPLOADS } from "@/server/db/idea-evidence";
import { checkRank, type RankDeps, type TopicCheck } from "@/server/db/keyword-checks";

const NOW = new Date("2026-12-22T06:00:00Z");
const DAY = 86_400_000;
const hits = Array.from({ length: 10 }, (_, i) => ({ videoId: `v${i}`, title: "t", views: 100, ageDays: 10, subs: i < 5 ? 100 : 9_000_000, channelId: `c${i}`, durationS: 40, own: false }));
const saved = (daysAgo: number): TopicCheck & { checkedAt: Date } => ({ label: "hard", beatable: 0, results: 10, reason: "old", odds: { tried: 0, passed: 0, middle: null }, checkedAt: new Date(NOW.getTime() - daysAgo * DAY) });
const deps = (over: Partial<RankDeps> = {}): RankDeps => ({
  search: vi.fn(async () => ({ ok: true as const, hits, ownSubs: 1_000 })),
  quotaLeft: async () => 10_000,
  saved: async () => null,
  save: vi.fn(async () => {}),
  ...over,
});

describe("checkRank", () => {
  it("reuses_a_check_younger_than_7_days_without_searching", async () => {
    const d = deps({ saved: async () => saved(6) });
    expect(await checkRank(d, "microwave heats", NOW)).toEqual({ ok: true, reused: true, check: { label: "hard", beatable: 0, results: 10, reason: "old", odds: { tried: 0, passed: 0, middle: null } } });
    expect(d.search).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
  });
  it("searches_again_after_7_days", async () => {
    const d = deps({ saved: async () => saved(8) });
    const r = await checkRank(d, "microwave heats", NOW);
    expect(r).toMatchObject({ ok: true, reused: false, check: { label: "easy", beatable: 5, results: 10, odds: { tried: 5, passed: 0, middle: 100 } } });
    expect(d.search).toHaveBeenCalledTimes(1);
    expect(d.save).toHaveBeenCalledWith("microwave heats", expect.objectContaining({ label: "easy" }), 1_000);
  });
  it("keeps_quota_for_uploads", async () => {
    const d = deps({ quotaLeft: async () => QUOTA_KEPT_FOR_UPLOADS + CHECK_UNITS - 1 });
    const r = await checkRank(d, "microwave heats", NOW);
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining("kept for uploads") });
    expect(d.search).not.toHaveBeenCalled();
  });
  it("searches_at_exactly_the_quota_floor", async () => {
    const d = deps({ quotaLeft: async () => QUOTA_KEPT_FOR_UPLOADS + CHECK_UNITS });
    expect(await checkRank(d, "microwave heats", NOW)).toMatchObject({ ok: true });
  });
  it("a_failed_search_saves_nothing_and_is_not_retried", async () => {
    const d = deps({ search: vi.fn(async () => ({ ok: false as const, reason: "x" })) });
    expect(await checkRank(d, "microwave heats", NOW)).toEqual({ ok: false, reason: "x" });
    expect(d.search).toHaveBeenCalledTimes(1);
    expect(d.save).not.toHaveBeenCalled();
  });
  it("a_search_that_throws_saves_nothing", async () => {
    const d = deps({ search: vi.fn(async () => { throw new Error("boom"); }) });
    expect(await checkRank(d, "microwave heats", NOW)).toMatchObject({ ok: false });
    expect(d.save).not.toHaveBeenCalled();
  });
  it("same_phrase_in_other_case_hits_the_same_cache_row", async () => {
    const seen: string[] = [];
    const d = deps({ saved: async (key) => { seen.push(key); return saved(1); } });
    await checkRank(d, "  Microwave   Heats ", NOW);
    expect(seen).toEqual(["microwave heats"]);
  });
  it("refuses_an_empty_phrase_without_searching", async () => {
    const d = deps();
    expect(await checkRank(d, "   ", NOW)).toMatchObject({ ok: false });
    expect(d.search).not.toHaveBeenCalled();
  });
});
