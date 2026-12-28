import type pg from "pg";
import { typeRules } from "@/server/core/idea-research";
import { CHECK_UNITS, RECHECK_DAYS, ideaPhrase, phraseKey, rankChance, type RankChance, type RankLabel, type TopicHit } from "@/server/core/rank-chance";
import { topicOdds, type TopicOdds } from "@/server/core/topic-odds";
import type { Keyring } from "@/server/core/vault-crypto";
import { recordAudit } from "./audit";
import { QUOTA_KEPT_FOR_UPLOADS } from "./idea-evidence";
import { ideaChannels } from "./ideas";
import { searchTop, usualTimes, type ChannelVideo, type SearchTopResult } from "./research";
import { quotaLeft, type GoogleHttp } from "./youtube-channels";

// One chance-to-rank check for a phrase: reuse a result younger than a week, else one guarded search (never into the quota kept
// for uploads), scored by the pure rule and saved per channel and phrase. A failed search saves nothing and is not retried here.

type Db = Pick<pg.Pool, "query">;
const DAY_MS = 86_400_000;

/** A chance-to-rank check with how the topic went for small channels, from the same search. */
export type TopicCheck = RankChance & { odds: TopicOdds };
export interface RankDeps {
  search(phrase: string): Promise<SearchTopResult>;
  quotaLeft(): Promise<number>;
  saved(key: string): Promise<(TopicCheck & { checkedAt: Date }) | null>;
  save(key: string, r: TopicCheck, ownSubs: number | null): Promise<void>;
  /** Each video's views over its own channel's usual ones. Without it the channel's size is used. */
  usual?(videos: readonly ChannelVideo[]): Promise<Map<string, number>>;
}
export type PhraseSearch = { ok: true; check: TopicCheck; hits: TopicHit[] } | { ok: false; reason: string };
export type CheckResult = { ok: true; check: TopicCheck; reused: boolean } | { ok: false; reason: string };

export async function checkRank(deps: RankDeps, phrase: string, now: Date = new Date()): Promise<CheckResult> {
  const key = phraseKey(phrase);
  if (!key) return { ok: false, reason: "there is no search phrase to check" };
  const old = await deps.saved(key);
  if (old && now.getTime() - old.checkedAt.getTime() < RECHECK_DAYS * DAY_MS) {
    return { ok: true, check: { label: old.label, beatable: old.beatable, results: old.results, reason: old.reason, odds: old.odds }, reused: true };
  }
  const r = await searchPhrase(deps, phrase);
  return r.ok ? { ok: true, check: r.check, reused: false } : r;
}

/** The search itself, always made: its results, and the chance to rank, saved for the phrase. */
export async function searchPhrase(deps: RankDeps, phrase: string): Promise<PhraseSearch> {
  const key = phraseKey(phrase);
  if (!key) return { ok: false, reason: "there is no search phrase to check" };
  if ((await deps.quotaLeft()) < QUOTA_KEPT_FOR_UPLOADS + CHECK_UNITS) return { ok: false, reason: "the rest of today's quota is kept for uploads" };
  let r: SearchTopResult;
  try {
    r = await deps.search(phrase.trim());
  } catch {
    return { ok: false, reason: "YouTube search failed" };
  }
  if (!r.ok) return { ok: false, reason: r.reason };
  const check = { ...rankChance(r.hits, r.ownSubs), odds: topicOdds(r.hits) };
  await deps.save(key, check, r.ownSubs);
  return { ok: true, check, hits: r.hits };
}

/** The real sources for one channel: `ch.id` is the youtube_channels row, `ch.channelId` the UC id the checks are kept under. */
export function rankDeps(db: pg.Pool, ring: Keyring | (() => Keyring), http: GoogleHttp, ch: { id: string; channelId: string; language: string; type: string }, now: Date = new Date()): RankDeps {
  return {
    search: (phrase) => searchTop(db, ring, http, ch.id, phrase, ch.language.split("-")[0] || "en", typeRules(ch.type) === "kids", now),
    quotaLeft: () => quotaLeft(db, now),
    saved: async (key) => {
      const { rows } = await db.query<{ label: RankLabel; beatable: number; results: number; reason: string; checked_at: Date; small_tried: number; small_passed: number; small_middle: string | null }>(
        "select label, beatable, results, reason, checked_at, small_tried, small_passed, small_middle::text from keyword_checks where channel_id = $1 and phrase_key = $2 and small_tried is not null", [ch.channelId, key]);
      const r = rows[0];
      return r ? { label: r.label, beatable: r.beatable, results: r.results, reason: r.reason, odds: { tried: r.small_tried, passed: r.small_passed, middle: r.small_middle === null ? null : Number(r.small_middle) }, checkedAt: r.checked_at } : null;
    },
    save: async (key, r, ownSubs) => {
      await db.query(
        `insert into keyword_checks (channel_id, phrase_key, label, beatable, results, own_subs, reason, small_tried, small_passed, small_middle, checked_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
         on conflict (channel_id, phrase_key) do update set label = excluded.label, beatable = excluded.beatable, results = excluded.results,
           own_subs = excluded.own_subs, reason = excluded.reason, small_tried = excluded.small_tried, small_passed = excluded.small_passed, small_middle = excluded.small_middle, checked_at = excluded.checked_at`,
        [ch.channelId, key, r.label, r.beatable, r.results, ownSubs, r.reason, r.odds.tried, r.odds.passed, r.odds.middle],
      );
    },
    usual: (videos) => usualTimes(db, ring, http, ch.id, videos, now),
  };
}

export async function setSearchPhrase(db: Db, ideaId: string, phrase: string): Promise<void> {
  await db.query("update ideas set search_phrase = $2, updated_at = now() where id = $1", [ideaId, phrase.trim().slice(0, 80)]);
}

type RankChannel = { id: string; channelId: string; language: string; type: string };

/**
 * The Ideas page's Check button: one idea, on its own channel. `typed` is the phrase the owner typed (already cleaned with cleanPhrase);
 * it replaces the saved one. With none, an older idea without a phrase gets one from its topic first.
 */
export async function checkIdeaRank(db: pg.Pool, ideaId: string, depsFor: (ch: RankChannel) => RankDeps, sessionId: string, now: Date = new Date(), typed: string | null = null): Promise<CheckResult> {
  const { rows } = await db.query<{ topic: string; channel_id: string | null; search_phrase: string | null }>(
    "select topic, channel_id, search_phrase from ideas where id = $1 and status <> 'dismissed'", [ideaId]);
  const idea = rows[0];
  if (!idea) return { ok: false, reason: "That idea is no longer here." };
  if (!idea.channel_id) return { ok: false, reason: "Pick a channel for this idea to check it." };
  const ch = (await ideaChannels(db)).find((c) => c.channelId === idea.channel_id);
  if (!ch) return { ok: false, reason: "This idea's channel is not connected." };
  let phrase = idea.search_phrase?.trim() ?? "";
  if (typed && typed !== phrase) {
    phrase = typed;
    await setSearchPhrase(db, ideaId, phrase);
  } else if (!phrase) {
    phrase = ideaPhrase(idea.topic, []);
    await setSearchPhrase(db, ideaId, phrase);
  }
  const r = await checkRank(depsFor(ch), phrase, now);
  if (r.ok) await recordAudit(db, "ideas.rank_checked", { by: "session", sessionId, channelId: ch.channelId, ideaId, phrase, label: r.check.label, units: r.reused ? 0 : CHECK_UNITS });
  return r;
}
