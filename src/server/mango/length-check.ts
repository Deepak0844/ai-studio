import { speakingRate, wordCount, type Lang } from "@/server/core/lang";
import type { FilmLine } from "./voice";

// The script's length is checked while it is still a script, not after the film is drawn and rendered (check.ts does that
// too late: a script that is 20 s too long costs a whole build before anyone sees it). Spoken seconds are estimated from
// the words at the language's normal pace, slowed by the voice's slowdown.

/** Seconds over the brief's longest that still pass: the estimate is not exact. */
export const SCRIPT_SLACK_S = 3;

/**
 * An English ladder's words a second over the whole film, pauses included: the slowest of our real-voice ladder films
 * (2.88 to 3.65, measured 2026-12-25). The general pace is slower and would cut a turn that fits.
 */
export const LADDER_PACE_EN = 2.9;
export const paceOf = (lang: Lang, ladder = false): number => (ladder && lang === "en" ? LADDER_PACE_EN : speakingRate(lang));

export const spokenSeconds = (lines: readonly FilmLine[], lang: Lang, slowerPct = 0, ladder = false): number =>
  (lines.reduce((n, l) => n + wordCount(l.say ?? l.text), 0) / paceOf(lang, ladder)) * (1 + slowerPct / 100);

/** The most words that fit the longest length the brief allows. */
export const wordBudget = (maxSeconds: number, lang: Lang, slowerPct = 0, ladder = false): number => Math.floor((maxSeconds * paceOf(lang, ladder)) / (1 + slowerPct / 100));

/** Empty list = the script fits its length. */
export function lengthProblems(i: { lines: readonly FilmLine[]; seconds: readonly [number, number]; lang: Lang; slowerPct?: number; ladder?: boolean }): string[] {
  const s = spokenSeconds(i.lines, i.lang, i.slowerPct, i.ladder);
  const words = i.lines.reduce((n, l) => n + wordCount(l.say ?? l.text), 0);
  const budget = wordBudget(i.seconds[1], i.lang, i.slowerPct, i.ladder);
  if (s > i.seconds[1] + SCRIPT_SLACK_S) return [`The narration is about ${Math.round(s)} s spoken (${words} words); the brief allows at most ${i.seconds[1]} s, about ${budget} words. Cut ${words - budget} or more words: merge or drop the lines that only repeat a point or add a side fact, keep every problem-and-fix turn and the answer line.`];
  return [];
}
