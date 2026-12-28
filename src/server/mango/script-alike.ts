import type { Lang } from "@/server/core/lang";
import type { FilmLine } from "./voice";

// A ladder script against the films made just before it. A regular viewer hears the same telling again ("But", "So, you", "Now"), and
// YouTube calls films that differ only in their topic templated. Only how each line opens is compared, not the words. Pure.

export interface PastScript { topic: string; lines: Array<Pick<FilmLine, "text">> }
export interface Alike { topic: string; pct: number }

export const PAST_SCRIPTS = 5;
/** Of our own 16 English scripts, five of early December score 59 to 75 against a film made just before them; every other one 50 or less. */
const ALIKE_PCT = 55;
const MIN_LINES = 8;

/** How a line opens; null for a plain line, which matches nothing. */
const opening = (text: string): string | null => {
  const t = text.trim().toLowerCase();
  return /^(but|so|now|if you|you)\b/.exec(t)?.[1] ?? (/\?["')\]]*$/.test(t) ? "?" : null);
};

/** The openings two scripts share in the same order, as a share of their lines. */
function share(a: ReadonlyArray<string | null>, b: ReadonlyArray<string | null>): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x !== null && x === y ? row[j]! + 1 : Math.max(row[j + 1]!, next[j]!)));
    row = next;
  }
  return (200 * row[b.length]!) / (a.length + b.length);
}

/** The earlier film this script is told most like, when it is too much like it. */
export function mostAlike(lines: PastScript["lines"], past: readonly PastScript[]): Alike | null {
  if (lines.length < MIN_LINES) return null;
  const mine = lines.map((l) => opening(l.text));
  const best = past.filter((p) => p.lines.length >= MIN_LINES).map((p) => ({ topic: p.topic, pct: Math.round(share(mine, p.lines.map((l) => opening(l.text)))) })).sort((a, b) => b.pct - a.pct)[0];
  return best && best.pct >= ALIKE_PCT ? best : null;
}

/** For the script editor, like hardWords: a request for an edit, never a failed film. */
export function alikeNotes(lines: readonly FilmLine[], lang: Lang, past: readonly PastScript[]): Array<{ line: string; wrong: string; show: string }> {
  const a = lang === "en" ? mostAlike([...lines], past) : null;
  return a ? [{
    line: "the whole script",
    wrong: `its lines open in the same order as an earlier film's (${a.topic}), so a regular viewer hears the same film again`,
    show: `the same story told another way in the middle: open some problems with what happens instead of "But", some fixes with the part or the action instead of "So", and drop a "Now" line. Line 1, the order of the problems, the fixes and every fact stay`,
  }] : [];
}
