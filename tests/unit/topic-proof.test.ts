import { describe, expect, it } from "vitest";
import { CHECK_UNITS, type TopicHit } from "@/server/core/rank-chance";
import { isAbout, TOPIC_MIN_VIEWS, TOPIC_SEARCHES_PER_RUN, TOPIC_UNITS_PER_RUN, withTopicProof } from "@/server/core/topic-proof";
import type { RankDeps } from "@/server/db/keyword-checks";
import { proveTopics } from "@/server/db/topic-proof";
import type { ResearchedIdea } from "@/server/core/idea-research";

const hit = (title: string, views: number, o: Partial<TopicHit> = {}): TopicHit => ({ videoId: title.replace(/\W/g, "").slice(0, 11), title, views, ageDays: 40, subs: 1000, channelId: `UC${title}`, durationS: 40, own: false, ...o });
const idea = (o: Partial<ResearchedIdea> = {}): ResearchedIdea => ({
  topic: "Why can you stop pedalling and your bicycle still rolls?", subject: "freewheel", search: "bicycle freewheel", hook: "h", why: "A gear video drew strong views.", format: "explainer", extra: {}, tag: "feed",
  sources: ["https://www.youtube.com/shorts/gear"], score: 6.6, proofScore: 66, parts: { demand: 77, breakout: 85, room: 0, fit: 90 },
  evidence: [{ n: 6, kind: "video", phrase: "how things work 3D animation", url: "https://www.youtube.com/shorts/gear", title: "How Two Simple Wheels Became This Brilliant Gear", views: 148_220, subs: null, xMedian: 13, ageDays: 13 }], ...o,
});

// Sample run 2026-12-27: the bicycle idea was "proven" by a gear video and ranked on "how things work 3D animation".
describe("a video counts as proof only when it is about the topic", () => {
  it("takes a title with the subject, or most of the search words", () => {
    expect(isAbout("How a bicycle freewheel works", idea())).toBe(true);
    expect(isAbout("Freewheels explained", idea())).toBe(true);
    expect(isAbout("How sewing machines make a stitch", idea({ subject: "lockstitch", search: "sewing machine stitch" }))).toBe(true);
  });
  it("refuses one that only shares a word", () => {
    expect(isAbout("How Two Simple Wheels Became This Brilliant Gear", idea())).toBe(false);
    expect(isAbout("Bicycle race highlights", idea())).toBe(false);
    expect(isAbout("Anything", idea({ subject: "", search: "" }))).toBe(false);
  });
  it("reads dry and drying as one word (real titles, live search 2026-12-27)", () => {
    const towel = idea({ topic: "Can a wet towel dry outside when it is freezing?", subject: "frozen laundry", search: "drying clothes in freezing weather" });
    expect(isAbout("Why Clothes Dry in Freezing Temperatures (It's Not Magic)", towel)).toBe(true);
    expect(isAbout("Air drying clothes is such a life hack", towel)).toBe(false);
  });
  it("swaps the loose proof, score, sources and reason for the topic's own", () => {
    const r = withTopicProof(idea(), "bicycle freewheel", [hit("Cat video", 9e6), hit("How a freewheel works", 400_000), hit("Bicycle freewheel inside", 20_000)])!;
    expect(r.evidence.map((e) => e.title)).toEqual(["How a freewheel works", "Bicycle freewheel inside"]);
    expect(r.sources).toEqual(r.evidence.map((e) => e.url));
    expect(r.why).toContain("400K views");
    expect(r.why).not.toContain("gear");
    expect(r.parts.fit).toBe(90);
    expect(r.score).toBeCloseTo(r.proofScore / 10);
  });
  it("gives nothing when no video about it has real views", () => {
    expect(withTopicProof(idea(), "x", [hit("How a freewheel works", TOPIC_MIN_VIEWS - 1), hit("Cat video", 9e6)])).toBeNull();
    expect(withTopicProof(idea(), "x", [hit("How a freewheel works", TOPIC_MIN_VIEWS)])).not.toBeNull();
  });
});

describe("proveTopics", () => {
  const rank = (search: RankDeps["search"], quota = 10_000) => {
    const calls: string[] = [], saved: string[] = [];
    const deps: RankDeps = { search: async (p) => { calls.push(p); return search(p); }, quotaLeft: async () => quota, saved: async () => null, save: async (k) => { saved.push(k); } };
    return { deps, calls, saved };
  };
  const good = async () => ({ ok: true as const, ownSubs: 14, hits: [hit("How a freewheel works", 400_000)] });

  it("never spends more than the owner agreed to: 800 units a run", () => {
    expect(TOPIC_UNITS_PER_RUN).toBe(800);
    expect(TOPIC_SEARCHES_PER_RUN * CHECK_UNITS).toBeLessThanOrEqual(800);
  });
  it("searches the topic's own phrase and keeps the rank check of that phrase", async () => {
    const f = rank(good);
    const r = await proveTopics(f.deps, [idea()]);
    expect(f.calls).toEqual(["bicycle freewheel"]);
    expect(f.saved).toEqual(["bicycle freewheel"]);
    expect(r).toMatchObject({ dropped: 0, unchecked: 0, problem: null });
    expect(r.ideas[0]).toMatchObject({ phrase: "bicycle freewheel", label: "easy" });
  });
  it("uses the topic's words when the writer gave no search phrase, never the broad one", async () => {
    const f = rank(good);
    await proveTopics(f.deps, [idea({ search: "", subject: "" })]);
    expect(f.calls[0]).not.toContain("3D animation");
    expect(f.calls[0]!.length).toBeGreaterThan(2);
  });
  it("scores a breakout against its own channel's usual views when they are known", async () => {
    const f = rank(good);
    const asked: string[] = [];
    f.deps.usual = async (v) => { asked.push(...v.map((x) => x.channelId)); return new Map(v.map((x) => [x.videoId, 2])); };
    const r = await proveTopics(f.deps, [idea()]);
    expect(asked).toEqual(["UCHow a freewheel works"]);
    expect(r.ideas[0]!.idea.evidence[0]).toMatchObject({ xMedian: 2 });
    expect(r.ideas[0]!.idea.parts.breakout).toBeLessThan((await proveTopics(rank(good).deps, [idea()])).ideas[0]!.idea.parts.breakout);
  });
  it("drops a topic nobody watches", async () => {
    const r = await proveTopics(rank(async () => ({ ok: true, ownSubs: 14, hits: [hit("Cat video", 9e6)] })).deps, [idea()]);
    expect(r).toMatchObject({ ideas: [], dropped: 1 });
  });
  it("searches the best ideas first and shows the rest without proof", async () => {
    const f = rank(good);
    const many = Array.from({ length: 8 }, (_, i) => idea({ search: `freewheel number${i}`, proofScore: i === 0 ? 1 : 50 + i }));
    const r = await proveTopics(f.deps, many);
    expect(f.calls).toHaveLength(TOPIC_SEARCHES_PER_RUN);
    expect(f.calls).not.toContain("freewheel number0");
    expect(r.ideas).toHaveLength(8);
    expect(r.unchecked).toBe(1);
    expect(r.ideas.at(-1)).toMatchObject({ phrase: "freewheel number0", label: null, idea: { evidence: [], sources: [], parts: { demand: 0, breakout: 0 } } });
  });
  it("stops at the first refused search, keeps the paid ideas and says why", async () => {
    const f = rank(async () => ({ ok: false, reason: "The daily search limit is reached." }));
    const r = await proveTopics(f.deps, [idea(), idea({ search: "other freewheel" })]);
    expect(f.calls).toHaveLength(1);
    expect(r.ideas.every((i) => i.idea.evidence.length === 0)).toBe(true);
    expect(r).toMatchObject({ unchecked: 2, dropped: 0, problem: "The daily search limit is reached." });
  });
  it("never searches into the units kept for uploads", async () => {
    const f = rank(good, 3400);
    expect((await proveTopics(f.deps, [idea()])).problem).toContain("kept for uploads");
    expect(f.calls).toEqual([]);
  });
});
