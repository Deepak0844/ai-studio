import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKeyring } from "@/server/core/vault-crypto";
import { checkIdeaRank, rankDeps, type RankDeps } from "@/server/db/keyword-checks";
import { listIdeas } from "@/server/db/ideas";
import { ensureChannel } from "../support/channel-fixture";
import { withTestDb, type TestDb } from "../support/db";

// The Check button's logic against a real database; the YouTube search itself is faked (CI never calls Google).

let db: TestDb;
const ring = makeKeyring(randomBytes(32).toString("base64"));
const SESSION = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-22T06:00:00Z");
const hits = Array.from({ length: 10 }, (_, i) => ({ videoId: `v${i}`, title: "t", views: i === 0 ? 20_000 : 1, ageDays: i === 9 ? 400 : 10, subs: i < 5 ? 10 : 9e6, channelId: `c${i}`, durationS: 40, own: false }));

beforeAll(async () => { db = await withTestDb(); });
afterAll(async () => { await db?.stop(); });
beforeEach(async () => {
  await db.reset();
  await ensureChannel(db.ownerPool, "UCa");
});

const addIdea = async (topic: string, channelId: string | null, phrase: string | null = null): Promise<string> =>
  (await db.ownerPool.query<{ id: string }>("insert into ideas (topic, channel_id, search_phrase) values ($1, $2, $3) returning id", [topic, channelId, phrase])).rows[0]!.id;
const withSearch = (calls: string[]) => (ch: Parameters<typeof rankDeps>[3]): RankDeps => ({
  ...rankDeps(db.pool, ring, async () => new Response("{}", { status: 500 }), ch, NOW),
  quotaLeft: async () => 10_000,
  search: async (p) => { calls.push(p); return { ok: true, hits, ownSubs: 100 }; },
});
const audits = async () => (await db.ownerPool.query("select detail from audit_log where event = 'ideas.rank_checked' order by at")).rows.map((r: { detail: Record<string, unknown> }) => r.detail);

describe("checkIdeaRank", () => {
  it("checks_saves_and_shows_the_label_on_the_idea", async () => {
    const calls: string[] = [];
    const id = await addIdea("How a bloom filter says maybe", "UCa", "  Bloom   Filter ");
    expect(await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW)).toMatchObject({ ok: true, reused: false, check: { label: "easy" } });
    expect(calls).toEqual(["Bloom   Filter"]);
    const idea = (await listIdeas(db.pool)).find((i) => i.id === id)!;
    expect(idea.rank).toMatchObject({ label: "easy", phrase: "  Bloom   Filter ", reason: "6 of the top 10 are from channels near your size or are over a year old", odds: { tried: 5, passed: 1, middle: 1 } });
    expect(await audits()).toEqual([expect.objectContaining({ by: "session", sessionId: SESSION, ideaId: id, label: "easy", units: 103 })]);
  });

  it("shows_the_label_for_a_phrase_with_the_letter_s", async () => {
    // The SQL fold once sent '\s+' as 's+' (a JS template literal drops the backslash), so "story" never matched its check.
    const id = await addIdea("The true story of India's first underwater metro", "UCa", "true story india");
    await checkIdeaRank(db.pool, id, withSearch([]), SESSION, NOW);
    expect((await listIdeas(db.pool)).find((i) => i.id === id)!.rank).toMatchObject({ label: "easy", phrase: "true story india" });
  });

  it("a_second_press_within_7_days_reuses_and_spends_nothing", async () => {
    const calls: string[] = [];
    const id = await addIdea("How a bloom filter says maybe", "UCa", "bloom filter");
    await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW);
    expect(await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW)).toMatchObject({ ok: true, reused: true });
    expect(calls).toHaveLength(1);
    expect((await audits()).map((a) => a.units)).toEqual([103, 0]);
  });

  it("a_check_from_before_small_channels_were_counted_is_searched_again", async () => {
    const calls: string[] = [];
    const id = await addIdea("How a bloom filter says maybe", "UCa", "bloom filter");
    await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW);
    await db.ownerPool.query("update keyword_checks set small_tried = null, small_passed = null, small_middle = null");
    expect((await listIdeas(db.pool)).find((i) => i.id === id)!.rank).toMatchObject({ label: "easy", odds: null });
    expect(await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW)).toMatchObject({ ok: true, reused: false });
    expect(calls).toHaveLength(2);
  });

  it("an_idea_without_a_phrase_gets_one_from_its_topic", async () => {
    const calls: string[] = [];
    const id = await addIdea("How a microwave heats food", "UCa");
    await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW);
    expect(calls).toEqual(["microwave heats food"]);
    expect((await db.ownerPool.query("select search_phrase from ideas where id = $1", [id])).rows[0].search_phrase).toBe("microwave heats food");
  });

  it("a_typed_phrase_replaces_the_saved_one_and_is_searched", async () => {
    const calls: string[] = [];
    const id = await addIdea("The true story of India's first underwater metro", "UCa", "true story india");
    await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW, "kolkata underwater metro");
    expect(calls).toEqual(["kolkata underwater metro"]);
    expect((await listIdeas(db.pool)).find((i) => i.id === id)!).toMatchObject({ searchPhrase: "kolkata underwater metro", rank: { phrase: "kolkata underwater metro", label: "easy" } });
  });

  it("the_same_typed_phrase_within_7_days_is_free", async () => {
    const calls: string[] = [];
    const id = await addIdea("The true story of India's first underwater metro", "UCa", "kolkata underwater metro");
    await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW);
    expect(await checkIdeaRank(db.pool, id, withSearch(calls), SESSION, NOW, "Kolkata  Underwater Metro")).toMatchObject({ ok: true, reused: true });
    expect(calls).toHaveLength(1);
  });

  it("refuses_an_idea_with_no_channel_or_a_missing_idea_without_searching", async () => {
    const calls: string[] = [];
    const general = await addIdea("How a microwave heats food", null);
    expect(await checkIdeaRank(db.pool, general, withSearch(calls), SESSION, NOW)).toEqual({ ok: false, reason: "Pick a channel for this idea to check it." });
    expect(await checkIdeaRank(db.pool, "22222222-2222-4222-8222-222222222222", withSearch(calls), SESSION, NOW)).toEqual({ ok: false, reason: "That idea is no longer here." });
    expect(calls).toEqual([]);
  });
});
