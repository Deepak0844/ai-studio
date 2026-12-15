import { cleanText, words } from "@/server/core/research";

// What is rising right now, as plain data for idea research. Pure: no IO. Every source below is untrusted text: it is cut to
// plain one-line strings here, and every link is built by us (never taken from the source).
//   1. YouTube's most-popular chart (the API's own chart, 1 quota unit)
//   2. Google Trends' public RSS feed of trending searches, and YouTube's search-box suggestions
//   3. Reddit's weekly top posts (switched off unless TREND_REDDIT=1: Reddit blocks many servers and its terms limit use)

export interface Signal { kind: "popular" | "trending" | "suggest" | "reddit"; title: string; snippet: string; url: string; views?: number }

/** YouTube video categories that fit a channel type for the chart. Kids channels get none: the chart is not child-safe. */
export function popularCategories(type: string): string[] {
  const t = type.toLowerCase();
  if (/kid|child/.test(t)) return [];
  if (/news/.test(t)) return ["25"];
  if (/cook|food|recipe|diy|craft|fashion|beauty|how.?to/.test(t)) return ["26"];
  if (/game|gaming/.test(t)) return ["20"];
  if (/sport|fitness/.test(t)) return ["17"];
  if (/tech|software|ai\b|science|space|engineer/.test(t)) return ["28", "27"];
  return ["27", "28"]; // explainers and anything else: Education, Science and Technology
}

const SUBS: Array<[RegExp, string[]]> = [
  [/news/, ["worldnews", "news"]],
  [/cook|food|recipe/, ["Cooking", "food"]],
  [/histor/, ["history", "todayilearned"]],
  [/space|astro/, ["space", "Astronomy"]],
  [/science/, ["science", "askscience"]],
  [/tech|software|ai\b/, ["technology", "Futurology"]],
  [/finance|money/, ["explainlikeimfive", "todayilearned"]],
  [/riddle|puzzle|story|stories/, ["riddles", "Jokes"]],
];
/** Subreddits to read for a channel type. Never more than three; kids channels get none. */
export function subredditsFor(type: string): string[] {
  const t = type.toLowerCase();
  if (/kid|child/.test(t)) return [];
  return (SUBS.find(([re]) => re.test(t))?.[1] ?? ["todayilearned", "explainlikeimfive", "Damnthatsinteresting"]).slice(0, 3);
}

const SUB_NAME = /^[A-Za-z0-9_]{2,30}$/;
export const redditUrl = (sub: string): string => `https://www.reddit.com/r/${sub}/top.json?t=week&limit=10&raw_json=1`;
export const isSubreddit = (s: string): boolean => SUB_NAME.test(s);

export function parseRedditTop(body: unknown, sub: string, n: number): Signal[] {
  const kids = (body as { data?: { children?: unknown } } | null)?.data?.children;
  if (!Array.isArray(kids)) return [];
  const out: Array<Signal & { score: number }> = [];
  for (const k of kids as Array<{ data?: Record<string, unknown> }>) {
    const d = k?.data;
    if (!d || d.over_18 === true || d.stickied === true) continue;
    const title = cleanText(d.title, 200);
    const link = typeof d.permalink === "string" && /^\/r\/[A-Za-z0-9_]+\/comments\/[A-Za-z0-9_]+\/[^\s?#]*$/.test(d.permalink) ? d.permalink : "";
    const score = typeof d.score === "number" && Number.isFinite(d.score) ? Math.max(0, Math.floor(d.score)) : 0;
    if (!title || !link) continue;
    out.push({ kind: "reddit", title, snippet: `top post of the week on r/${sub}, ${score} upvotes`, url: `https://www.reddit.com${link}`, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n).map((s) => ({ kind: s.kind, title: s.title, snippet: s.snippet, url: s.url }));
}

// YouTube's search-box suggestions (no key): the reply is ["query", ["suggestion", ...]].
export const suggestUrl = (seed: string): string => `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(seed)}`;
export function parseSuggest(body: unknown, n: number): string[] {
  const list = Array.isArray(body) ? body[1] : null;
  if (!Array.isArray(list)) return [];
  return [...new Set((list as unknown[]).map((s) => cleanText(s, 80)).filter((s) => s.length >= 3))].slice(0, n);
}
export const suggestSignal = (seed: string, suggestions: readonly string[]): Signal => ({
  kind: "suggest", title: `People are typing these after "${cleanText(seed, 60)}" on YouTube`, snippet: suggestions.join("; ").slice(0, 200), url: `https://www.youtube.com/results?search_query=${encodeURIComponent(seed)}`,
});

// Google Trends' public RSS feed of what is trending in a country.
export const GEO = /^[A-Z]{2}$/;
export const trendsRssUrl = (geo: string): string => `https://trends.google.com/trending/rss?geo=${geo}`;
export function parseTrendsRss(xml: string, geo: string, n: number): Signal[] {
  const out: Signal[] = [];
  for (const m of xml.slice(0, 200_000).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1]!;
    const title = cleanText((/<title>([\s\S]*?)<\/title>/.exec(block)?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, ""), 80);
    const traffic = cleanText(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/.exec(block)?.[1] ?? "", 20);
    if (!title) continue;
    out.push({ kind: "trending", title, snippet: `trending search in ${geo}${traffic ? `, ${traffic} searches` : ""}`, url: `https://trends.google.com/trends/explore?q=${encodeURIComponent(title)}&geo=${geo}` });
    if (out.length >= n) break;
  }
  return out;
}

/** One line per signal for the seed prompt. */
export const signalLine = (s: Signal): string => `${s.title}${s.snippet ? ` (${s.snippet})` : ""}`;

/** The channel's own words (topic labels, type and the titles of its own videos; the description is too wordy to filter by), to tell on-subject trends from the country's general feed. */
const GENERIC = new Set(["work", "works", "working", "does", "did", "things", "thing", "everyday", "explained", "explain", "make", "makes", "made", "simple", "best", "new", "using", "step", "know", "much", "many", "one", "all", "under", "into", "which", "faster", "fast", "than", "when", "will", "can", "about", "over", "after", "just", "very", "more", "most", "ever", "every", "keeps", "keep", "without", "while", "their", "there", "your", "have", "been", "could", "would", "should", "from", "with", "that", "this", "these", "those", "other", "every"]);
export const channelWords = (...texts: readonly string[]): Set<string> => new Set(texts.flatMap((t) => words(t)).filter((w) => w.length >= 4 && !GENERIC.has(w)));
/** A title is on-subject when it shares at least one word with the channel's own words. Not a topic judge, only a noise filter. */
export const onSubject = (title: string, own: ReadonlySet<string>): boolean => words(title).some((w) => own.has(w));
