import type { TopicHit } from "./rank-chance";
import { median } from "./research";

// How a topic went for channels like ours. The biggest video on a topic only shows that somebody won; this counts everyone small
// who tried in the last year. Pure: no IO. The cut-offs come from six live searches (2026-12-28), to be tuned with our own films.

export interface TopicOdds { tried: number; passed: number; /** Views of the middle one. */ middle: number | null }
export type OddsHit = Pick<TopicHit, "views" | "ageDays" | "subs" | "durationS" | "own">;
export type Verdict = "enter" | "twist" | "out" | "unknown";

export const ODDS_RULE = { smallSubs: 10_000, passViews: 10_000, minAgeDays: 3, maxAgeDays: 365, shortS: 180, minTried: 5, enterAt: 0.3, twistAt: 0.1 } as const;
const isShort = (s: number): boolean => s > 0 && s <= ODDS_RULE.shortS;
const int = new Intl.NumberFormat("en-US");

/** Among one search's results: Shorts from the last year by small channels, never our own, old enough to have found their views. */
export function topicOdds(hits: readonly OddsHit[]): TopicOdds {
  const views = hits
    .filter((h) => !h.own && h.subs !== null && h.subs <= ODDS_RULE.smallSubs && isShort(h.durationS) && h.ageDays >= ODDS_RULE.minAgeDays && h.ageDays <= ODDS_RULE.maxAgeDays)
    .map((h) => h.views);
  return { tried: views.length, passed: views.filter((v) => v >= ODDS_RULE.passViews).length, middle: views.length ? Math.round(median(views)) : null };
}

export function oddsVerdict(o: TopicOdds): Verdict {
  if (o.tried < ODDS_RULE.minTried) return "unknown";
  const share = o.passed / o.tried;
  return share >= ODDS_RULE.enterAt ? "enter" : share >= ODDS_RULE.twistAt ? "twist" : "out";
}

export function oddsLine(o: TopicOdds): string {
  if (o.tried < ODDS_RULE.minTried) {
    const n = o.tried === 0 ? "No Shorts from small channels" : o.tried === 1 ? "Only 1 Short from a small channel" : `Only ${o.tried} Shorts from small channels`;
    return `${n} in the last year: too few to judge.`;
  }
  return `${o.passed} of ${o.tried} Shorts from small channels passed ${int.format(ODDS_RULE.passViews)} views in the last year. The middle one got ${int.format(o.middle ?? 0)}.`;
}

/** A video's views over the middle of its own channel's other recent Shorts; null when there are too few to know what is usual. */
export function timesUsual(video: { videoId: string; views: number }, uploads: ReadonlyArray<{ videoId: string; views: number; ageDays: number; durationS: number }>): number | null {
  const others = uploads.filter((u) => u.videoId !== video.videoId && isShort(u.durationS) && u.ageDays >= ODDS_RULE.minAgeDays).map((u) => u.views);
  return others.length < ODDS_RULE.minTried ? null : Math.round((video.views / (median(others) || 1)) * 10) / 10;
}
