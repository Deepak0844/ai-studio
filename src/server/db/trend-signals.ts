import type pg from "pg";
import { typeRules } from "@/server/core/idea-research";
import type { Evidence } from "@/server/core/idea-score";
import { cleanText, type VideoInfo } from "@/server/core/research";
import { GEO, onSubject, isSubreddit, parseRedditTop, parseSuggest, parseTrendsRss, popularCategories, redditUrl, subredditsFor, suggestSignal, suggestUrl, trendsRssUrl, type Signal } from "@/server/core/trend-signals";
import type { Keyring } from "@/server/core/vault-crypto";
import { popularVideos } from "./research";
import type { GoogleHttp } from "./youtube-channels";

// Gathers "what is rising right now" for idea research (see core/trend-signals.ts). Every source is optional and fails alone:
// the run goes on with the rest and names what stopped in `problems`.

const SHORT_S = 180;
const FETCH_HEADERS = { "user-agent": "ai-studio/1.0 (personal research tool)", accept: "application/json, application/xml, text/xml, */*" };
/** At most this many of each kind reach the evidence list, so trends never crowd out the searches. */
export const PER_KIND = { popular: 4, trending: 3, reddit: 4, suggest: 3 } as const;
const SUGGEST_SEEDS = 3;

export interface TrendDeps {
  popular(categoryId: string): Promise<{ ok: true; videos: VideoInfo[] } | { ok: false; reason: string }>;
  trending(): Promise<Signal[]>;
  suggest(seed: string): Promise<string[]>;
  /** null: Reddit is switched off. */
  reddit: ((sub: string) => Promise<Signal[]>) | null;
}

export interface Gathered {
  signals: Signal[];
  /** Popular videos short enough to count as Shorts evidence, with their real numbers. */
  shorts: Array<{ video: VideoInfo; categoryId: string }>;
  problems: string[];
}

/** `seeds` are the channel's own topic words (its YouTube topic labels and type), which the search box completes. */
export async function gatherTrends(deps: TrendDeps, type: string, seeds: readonly string[], kids: boolean, news: boolean, own: ReadonlySet<string> = new Set()): Promise<Gathered> {
  const out: Gathered = { signals: [], shorts: [], problems: [] };
  if (kids) return out; // none of these sources is child-safe
  const failed = (what: string, e: unknown): void => {
    out.problems.push(`${what} is not available${e instanceof Error && e.message ? ` (${cleanText(e.message, 60)})` : ""}`);
  };
  // Explainer channels cover everyday things, which the country chart and Reddit rarely mention: they gave nothing on a real pass.
  const explainer = typeRules(type) === "explainer";
  for (const cat of explainer ? [] : popularCategories(type)) {
    try {
      const r = await deps.popular(cat);
      if (!r.ok) throw new Error(r.reason);
      const mine = r.videos.filter((v) => v.publishedAt && (own.size === 0 || onSubject(v.title, own))).sort((a, b) => b.views - a.views);
      for (const v of mine.filter((x) => x.durationS > 0 && x.durationS <= SHORT_S && !out.shorts.some((o) => o.video.videoId === x.videoId))) out.shorts.push({ video: v, categoryId: cat });
      for (const v of mine.filter((x) => x.durationS > SHORT_S && !out.signals.some((o) => o.url.endsWith(x.videoId))).slice(0, 2))
        out.signals.push({ kind: "popular", title: cleanText(v.title, 200), snippet: `most popular on YouTube today, ${v.views} views`, url: `https://www.youtube.com/watch?v=${v.videoId}`, views: v.views });
    } catch (e) {
      failed("YouTube's popular chart", e);
      break;
    }
  }
  try {
    out.signals.push(...(await deps.trending()).filter((t) => own.size === 0 || onSubject(t.title, own)).slice(0, news ? 8 : PER_KIND.trending));
  } catch (e) {
    failed("Google Trends", e);
  }
  for (const seed of seeds.slice(0, SUGGEST_SEEDS)) {
    try {
      const s = await deps.suggest(seed);
      if (s.length) out.signals.push(suggestSignal(seed, s));
    } catch (e) {
      failed("YouTube search suggestions", e);
      break;
    }
  }
  if (deps.reddit && !explainer) {
    const posts: Signal[] = [];
    for (const sub of subredditsFor(type)) {
      try {
        posts.push(...(await deps.reddit(sub)));
      } catch (e) {
        failed("Reddit", e);
        break;
      }
    }
    out.signals.push(...posts.slice(0, PER_KIND.reddit * 2));
  }
  return out;
}

/** What people type after each phrase the model picked: they make the evidence list, so ideas can cite real searches. */
export async function suggestionsFor(deps: TrendDeps, phrases: readonly string[]): Promise<{ signals: Signal[]; problems: string[] }> {
  const signals: Signal[] = [];
  const problems: string[] = [];
  for (const phrase of phrases.slice(0, SUGGEST_SEEDS + 2)) {
    try {
      const s = await deps.suggest(phrase);
      if (s.length) signals.push(suggestSignal(phrase, s));
    } catch {
      problems.push("YouTube search suggestions are not available");
      break;
    }
  }
  return { signals, problems };
}

const getText = async (http: GoogleHttp, url: string): Promise<string> => {
  const res = await http(url, { headers: FETCH_HEADERS });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return (await res.text()).slice(0, 300_000);
};

/** The real sources for one channel. Country from TREND_REGION (default IN). Reddit only when TREND_REDDIT=1. */
export function trendDeps(db: pg.Pool, ring: Keyring | (() => Keyring), http: GoogleHttp, ch: { id: string; language: string }, now: Date = new Date()): TrendDeps {
  const geo = GEO.test(process.env.TREND_REGION ?? "") ? process.env.TREND_REGION! : "IN";
  const hl = ch.language.split("-")[0] || "en";
  return {
    popular: (cat) => popularVideos(db, ring, http, ch.id, geo, cat, now),
    trending: async () => parseTrendsRss(await getText(http, trendsRssUrl(geo)), geo, 10),
    suggest: async (seed) => parseSuggest(JSON.parse(await getText(http, `${suggestUrl(seed)}&hl=${encodeURIComponent(hl)}`)), 6),
    reddit: process.env.TREND_REDDIT === "1" ? async (sub) => (isSubreddit(sub) ? parseRedditTop(JSON.parse(await getText(http, redditUrl(sub))), sub, PER_KIND.reddit) : []) : null,
  };
}

type NoNumber<E> = E extends unknown ? Omit<E, "n"> : never;
const DAY_MS = 86_400_000;

/** The gathered signals as numbered-evidence rows (the numbers are added by the caller). Shorts keep their real view counts. */
export function trendEvidence(g: Gathered, now: Date): Array<NoNumber<Evidence>> {
  const rows: Array<NoNumber<Evidence>> = g.shorts
    .sort((a, b) => b.video.views - a.video.views)
    .slice(0, PER_KIND.popular)
    .map(({ video: v }) => ({ kind: "video", phrase: "trending on YouTube", url: `https://www.youtube.com/shorts/${v.videoId}`, title: cleanText(v.title, 200), views: v.views, subs: null, xMedian: null, ageDays: Math.max(0, Math.floor((now.getTime() - v.publishedAt!.getTime()) / DAY_MS)) }));
  const seen = new Set(rows.map((r) => r.url));
  for (const s of g.signals) {
    if (seen.has(s.url)) continue;
    seen.add(s.url);
    rows.push({ kind: "web", phrase: s.kind === "reddit" ? "reddit" : s.kind === "suggest" ? "search suggestions" : "trending now", url: s.url, title: s.title, snippet: s.snippet, ageDays: s.kind === "reddit" ? 7 : 0 });
  }
  return rows;
}
