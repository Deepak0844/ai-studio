import { describe, expect, it } from "vitest";
import { oddsLine, oddsVerdict, timesUsual, topicOdds, type OddsHit } from "@/server/core/topic-odds";

const hit = (views: number, o: Partial<OddsHit> = {}): OddsHit => ({ views, ageDays: 100, subs: 500, durationS: 40, own: false, ...o });
const many = (n: number, views: number) => Array.from({ length: n }, () => hit(views));

describe("topicOdds", () => {
  it("counts recent Shorts from small channels, how many passed 10,000 views, and the middle one", () => {
    expect(topicOdds([hit(10_000), hit(100), hit(300), hit(200), hit(9_999)])).toEqual({ tried: 5, passed: 1, middle: 300 });
  });
  it("leaves out big and hidden channels, long and old videos, ones too new to tell, and our own", () => {
    const out = [hit(9e6, { subs: 10_001 }), hit(9e6, { subs: null }), hit(9e6, { durationS: 181 }), hit(9e6, { durationS: 0 }), hit(9e6, { ageDays: 366 }), hit(9e6, { ageDays: 2 }), hit(9e6, { own: true })];
    expect(topicOdds([...out, hit(50, { subs: 10_000, durationS: 180, ageDays: 365 }), hit(70, { ageDays: 3 })])).toEqual({ tried: 2, passed: 0, middle: 60 });
  });
  it("has no middle when nobody small tried", () => {
    expect(topicOdds([])).toEqual({ tried: 0, passed: 0, middle: null });
  });
});

// Six live searches, 2026-12-28.
describe("oddsVerdict", () => {
  it.each([
    ["bicycle freewheel", 8, 7, "enter"], ["why ships float", 8, 3, "enter"], ["elevator safety brake", 13, 2, "twist"],
    ["drying clothes in freezing weather", 12, 1, "out"], ["petronas skybridge", 28, 1, "out"], ["how the internet works animated", 10, 0, "out"],
  ])("%s", (_phrase, tried, passed, verdict) => {
    expect(oddsVerdict({ tried, passed, middle: 1000 })).toBe(verdict);
  });
  it("gives no verdict on fewer than five tries", () => {
    expect(oddsVerdict(topicOdds(many(4, 1e6)))).toBe("unknown");
    expect(oddsVerdict(topicOdds(many(5, 1e6)))).toBe("enter");
  });
});

describe("oddsLine", () => {
  it("says the counts in plain words", () => {
    expect(oddsLine({ tried: 28, passed: 1, middle: 1273 })).toBe("1 of 28 Shorts from small channels passed 10,000 views in the last year. The middle one got 1,273.");
    expect(oddsLine({ tried: 2, passed: 1, middle: 40 })).toBe("Only 2 Shorts from small channels in the last year: too few to judge.");
    expect(oddsLine({ tried: 1, passed: 0, middle: 40 })).toBe("Only 1 Short from a small channel in the last year: too few to judge.");
    expect(oddsLine({ tried: 0, passed: 0, middle: null })).toBe("No Shorts from small channels in the last year: too few to judge.");
  });
});

describe("timesUsual", () => {
  const up = (videoId: string, views: number, ageDays = 30, durationS = 40) => ({ videoId, views, ageDays, durationS });
  const usual = [up("a", 100), up("b", 200), up("c", 300), up("d", 400), up("e", 500)];
  it("is the video's views over the middle of its channel's other Shorts", () => {
    expect(timesUsual({ videoId: "hit", views: 3000 }, [...usual, up("hit", 3000)])).toBe(10);
  });
  it("skips long videos and ones too new, and says nothing on fewer than five", () => {
    expect(timesUsual({ videoId: "hit", views: 3000 }, [...usual, up("long", 9e6, 30, 900), up("new", 1, 2)])).toBe(10);
    expect(timesUsual({ videoId: "a", views: 3000 }, usual)).toBeNull();
  });
  it("does not divide by a middle of zero", () => {
    expect(timesUsual({ videoId: "hit", views: 50 }, usual.map((u) => ({ ...u, views: 0 })))).toBe(50);
  });
});
