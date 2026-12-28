import type { Evidence } from "./idea-score";
import { seedQueries } from "./keywords";
import { cleanText } from "./research";
import { WINNER_LANGS } from "./winners";

// Chance to rank: can a new video on this phrase show up in YouTube search? From the top results of one search done the way
// a viewer searches (relevance order). Pure: no IO. The numbers are a first guess, to be tuned once published films have data.

export type RankLabel = "easy" | "medium" | "hard";
export interface SearchHit { videoId: string; views: number; ageDays: number; subs: number | null }
/** A hit with its title (untrusted text) and channel, for telling what the video is about and how the topic went for small channels. */
export interface TopicHit extends SearchHit { title: string; channelId: string; durationS: number; /** From our own channel. */ own: boolean }
export interface RankChance { label: RankLabel; beatable: number; results: number; reason: string }

export const RANK_RULE = { sizeTimes: 5, sizeFloor: 1_000, oldDays: 365, easyAt: 4, mediumAt: 2, fewResults: 5 } as const;
/** search.list + videos.list + channels.list, which takes a second call when all 50 results and we are different channels */
export const CHECK_UNITS = 103;
export const RECHECK_DAYS = 7;
export const AUTO_CHECKS_PER_RUN = 5;
export const RANK_TOP_N = 10;
/** One search costs the same for 10 results or 50: the chance to rank reads the first 10, the rest show how the topic went. */
export const SEARCH_RESULTS = 50;
/** ideas.search_phrase and keyword_checks.phrase_key both allow 80 characters. */
const PHRASE_MAX = 80;

/** Evidence phrases that name where a video came from, not what anyone typed. */
const LABEL_PHRASES = new Set(["watched channel", "trending on youtube", "trending now", "search suggestions", "reddit"]);

/** A result is beatable when its channel is near our size, or the video is over a year old. A hidden count is never "near". */
export function rankChance(hits: readonly SearchHit[], ownSubs: number | null): RankChance {
  const top = hits.slice(0, RANK_TOP_N);
  const size = Math.max(RANK_RULE.sizeTimes * (ownSubs ?? 0), RANK_RULE.sizeFloor);
  const beatable = top.filter((h) => (h.subs !== null && h.subs <= size) || h.ageDays > RANK_RULE.oldDays).length;
  const results = top.length;
  if (results < RANK_RULE.fewResults) return { label: "easy", beatable, results, reason: "Few videos on this yet" };
  const label: RankLabel = beatable >= RANK_RULE.easyAt ? "easy" : beatable >= RANK_RULE.mediumAt ? "medium" : "hard";
  const reason =
    beatable >= 2 ? `${beatable} of the top ${results} are from channels near your size or are over a year old`
    : beatable === 1 ? `Only 1 of the top ${results} is from a channel near your size or over a year old`
    : `None of the top ${results} are from channels near your size or over a year old`;
  return { label, beatable, results, reason };
}

/** The phrase to check: the one most of the cited videos were found with, else the topic's core words. */
export function ideaPhrase(topic: string, cited: readonly Evidence[]): string {
  const tally = new Map<string, number>();
  for (const e of cited) {
    if (e.kind !== "video" || LABEL_PHRASES.has(e.phrase.toLowerCase())) continue;
    const p = cleanText(e.phrase, PHRASE_MAX);
    if (p) tally.set(p, (tally.get(p) ?? 0) + 1);
  }
  let best = "";
  for (const [p, n] of tally) if (n > (tally.get(best) ?? 0)) best = p; // Map keeps first-seen order, so ties go to the first
  const phrase = best || seedQueries(topic)[0]?.trim() || cleanText(topic, PHRASE_MAX);
  return [...phrase].slice(0, PHRASE_MAX).join("").trim(); // by code points, the way the database counts char_length
}

/** A phrase the owner typed: plain text, single spaces, 3 to 80 characters. Empty = keep the saved phrase. */
export function cleanPhrase(raw: unknown): { ok: true; phrase: string | null } | { ok: false; message: string } {
  const p = cleanText(raw, 1000);
  if (!p) return { ok: true, phrase: null };
  const n = [...p].length;
  return n >= 3 && n <= PHRASE_MAX ? { ok: true, phrase: p } : { ok: false, message: "Type a search phrase of 3 to 80 characters." };
}

export const phraseKey = (phrase: string): string => phrase.trim().replace(/\s+/g, " ").toLowerCase();

/** The search.list query: the page a viewer sees. No duration or date filter. */
export function rankSearchParams(phrase: string, lang: string, safe: boolean): Record<string, string> {
  return {
    part: "snippet", type: "video", order: "relevance", maxResults: String(SEARCH_RESULTS), q: phrase,
    ...((WINNER_LANGS as readonly string[]).includes(lang) ? { relevanceLanguage: lang } : {}),
    ...(safe ? { safeSearch: "strict" } : {}),
  };
}
