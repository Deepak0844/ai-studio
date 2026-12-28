import type { ResearchedIdea } from "./idea-research";
import { scoreParts, totalScore, type Evidence } from "./idea-score";
import { IDEA_LIMITS, similarWords } from "./ideas";
import { CHECK_UNITS, type TopicHit } from "./rank-chance";

// Proof that people watch the TOPIC itself. Ideas are written from broad searches ("how things work 3D animation"), so the videos
// they cite are often about something nearby. Each topic gets one search of its own; only videos about it count. Pure: no IO.

/** Owner's limit, 2026-12-27: at most this many YouTube units per run and channel for these searches. */
export const TOPIC_UNITS_PER_RUN = 800;
/** Reading a cited video's channel: playlistItems.list + videos.list. */
export const USUAL_UNITS = 2;
export const TOPIC_SEARCHES_PER_RUN = Math.floor(TOPIC_UNITS_PER_RUN / (CHECK_UNITS + USUAL_UNITS * IDEA_LIMITS.sources));
/** "Real views" for one video about the topic. A first guess: our own Shorts get about 1,300. */
export const TOPIC_MIN_VIEWS = 10_000;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** dry = drying, stitch = stitches: endings off, the same way on both sides. */
const stems = (text: string): Set<string> => new Set([...similarWords(text)].map((w) => w.replace(/(?<=.{3})(?:ing|ed|e)$/, "")));

/** The title names the subject, or holds two thirds (at least two) of the search words. Titles are untrusted text, read as words only. */
export function isAbout(title: string, i: Pick<ResearchedIdea, "subject" | "search">): boolean {
  const have = stems(title);
  const subject = [...stems(i.subject)];
  if (subject.length > 0 && subject.every((w) => have.has(w))) return true;
  const search = [...stems(i.search)];
  return search.filter((w) => have.has(w)).length >= Math.max(2, Math.ceil((search.length * 2) / 3));
}

/** The topic's own videos among the hits, most viewed first: the ones cited as its proof. */
export const aboutTopic = (hits: readonly TopicHit[], i: Pick<ResearchedIdea, "subject" | "search">): TopicHit[] =>
  hits.filter((h) => isAbout(h.title, i)).sort((a, b) => b.views - a.views).slice(0, IDEA_LIMITS.sources);

/** The idea with proof about its own topic, or null when no video about it has real views. */
export function withTopicProof(i: ResearchedIdea, phrase: string, hits: readonly TopicHit[], times: ReadonlyMap<string, number> = new Map()): ResearchedIdea | null {
  const evidence = (h: TopicHit, n: number): Evidence => ({ n: n + 1, kind: "video", phrase, url: `https://www.youtube.com/watch?v=${h.videoId}`, title: h.title, views: h.views, subs: h.subs, xMedian: times.get(h.videoId) ?? null, ageDays: h.ageDays });
  const about = aboutTopic(hits, i).map(evidence);
  if (about.length === 0 || views(about[0]!) < TOPIC_MIN_VIEWS) return null;
  const why = `People watch this topic: ${about.length === 1 ? "a video about it is" : `${about.length} videos about it are`} in YouTube's top results, the biggest with ${compact.format(views(about[0]!))} views.`;
  return scored({ ...i, why }, about, hits.map(evidence));
}

/** The idea without any proof: its topic could not be searched. */
export const withoutProof = (i: ResearchedIdea): ResearchedIdea => scored(i, [], []);

const views = (e: Evidence): number => (e.kind === "video" ? e.views : 0);

function scored(i: ResearchedIdea, evidence: Evidence[], all: readonly Evidence[]): ResearchedIdea {
  const parts = scoreParts(evidence, all, i.parts.fit);
  const proofScore = totalScore(parts);
  return { ...i, evidence, sources: evidence.map((e) => e.url), parts, proofScore, score: Math.max(IDEA_LIMITS.scoreMin, proofScore / 10) };
}
