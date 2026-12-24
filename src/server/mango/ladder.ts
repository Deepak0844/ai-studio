import { z } from "zod";
import { speakingRate, wordCount, type Lang } from "@/server/core/lang";
import type { FilmHook } from "./prompts";
import type { FilmLine } from "./voice";
import { callToAction, lineProblems } from "./script-lines";

export { callToAction };

// The ladder shape's structure check. The AI writes film/TURNS.json beside lines.json, so the check reads fields and
// does not depend on English words (Tamil films pass the same way).

const text = z.string().trim().min(1).max(300);
const lineId = z.string().trim().min(1).max(40);
/**
 * line says the problem, fixLine the fix, nameLine the part's name; leaves is what the fix still leaves weak, which the next
 * problem grows from. The later fields are optional so a film started before they existed still parses (main is no longer
 * asked for); ladderProblems asks for the ones it needs.
 */
const turnSchema = z.object({ line: text, problem: text, fix: text, fixLine: lineId.optional(), nameLine: lineId.optional(), leaves: text.optional() }).strict();
export const turnsSchema = z.object({ turns: z.array(turnSchema).min(1).max(12), payoff: text, answer: lineId.optional(), main: lineId.optional(), next: lineId.optional() }).strict();
export type Turns = z.infer<typeof turnsSchema>;

export const MIN_TURNS = 3;
export const MAX_TURNS = 6;
/** A quick-hook film (12 to 18 seconds) holds only two turns. */
export const SHORT_MAX_S = 18;
export const SHORT_TURNS = 2;
export const minTurnsFor = (maxSeconds: number): number => (maxSeconds <= SHORT_MAX_S ? SHORT_TURNS : MIN_TURNS);
/**
 * Spoken seconds allowed before the first problem. Retention fell hardest during a slow start (the tunnel Short lost a quarter
 * of its viewers in a 16-word setup line); the owner's reference films reach their first problem in 6 to 15 seconds.
 */
export const FIRST_PROBLEM_MAX_S = 15;
/** Where the main problem sits, as a share of the lines, and the earliest the hook may be answered. */
export const MAIN_FROM = 0.5;
export const MAIN_TO = 0.85;
export const ANSWER_FROM = 0.5;
const fold = (s: string): string => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();


export function parseTurns(raw: string): { ok: true; value: Turns } | { ok: false; problem: string } {
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { ok: false, problem: "film/TURNS.json is not valid JSON." }; }
  const r = turnsSchema.safeParse(json);
  return r.success ? { ok: true, value: r.data } : { ok: false, problem: `film/TURNS.json is not {turns:[{line,problem,fix}], payoff}: ${r.error.issues[0]?.message ?? "bad shape"}.` };
}

/** Empty list = the ladder passes. */
export function ladderProblems(i: { turns: Turns; lines: readonly FilmLine[]; lang: Lang; hook?: FilmHook; minTurns?: number; tease?: boolean }): string[] {
  const out: string[] = [];
  const min = i.minTurns ?? MIN_TURNS;
  const short = min <= SHORT_TURNS;
  const max = short ? SHORT_TURNS : MAX_TURNS;
  const n = i.turns.turns.length;
  if (n < min) out.push(`The ladder has ${n} turns: it needs at least ${min} turns, each a problem and its fix.`);
  if (n > max) out.push(`The ladder has ${n} turns: keep it to at most ${max} turns, and give each problem room.`);
  // Each turn must point at its own later narration line, in order: a turns file cannot claim turns nobody hears.
  const at = i.turns.turns.map((t) => i.lines.findIndex((l) => l.id === t.line));
  if (at.some((k, j) => k <= (j ? at[j - 1]! : 0))) out.push(`In film/TURNS.json each turn's "line" must be the id of its own line in lines.json, after the first line and in narration order.`);
  // Joined, because a two-sentence hook may be split over two short lines.
  const opening = i.lines.map((l) => l.text).join(" ");
  if (i.hook && !fold(opening).startsWith(fold(i.hook.text))) out.push(`The first narration line must be the chosen hook: "${i.hook.text}".`);
  if (at[0] !== undefined && at[0] > 0) {
    const words = i.lines.slice(0, at[0]).reduce((w, l) => w + wordCount(l.say ?? l.text), 0);
    const seconds = words / speakingRate(i.lang);
    if (seconds > FIRST_PROBLEM_MAX_S) out.push(`The first problem (line "${i.turns.turns[0]!.line}") comes after about ${Math.round(seconds)} spoken seconds: viewers leave during a slow start, so reach it within ${FIRST_PROBLEM_MAX_S} seconds.`);
  }
  const pos = (id: string | undefined): number => (id ? i.lines.findIndex((l) => l.id === id) : -1);
  const share = (k: number): number => (k + 1) / i.lines.length;
  const answer = pos(i.turns.answer);
  if (answer < 0) out.push(`film/TURNS.json needs "answer": the id of the line that answers the hook.`);
  else if (share(answer) < ANSWER_FROM) out.push(`The hook is answered on line "${i.turns.answer}", too early: answer it after at least half the lines, and update "answer".`);
  if (!short) {
    const main = pos(i.turns.main);
    if (main < 0) out.push(`film/TURNS.json needs "main": the id of the "Now the main problem" line.`);
    else if (share(main) < MAIN_FROM || share(main) > MAIN_TO) out.push(`The main problem is on line "${i.turns.main}": put it between half and 85% of the way through, and update "main".`);
  }
  const last = i.lines.at(-1)?.id;
  if (i.tease && i.turns.next !== last) out.push(`This film is a Series part: its last line teases the next part, and film/TURNS.json gives that line's id as "next".`);
  if (!i.tease && i.turns.next) out.push(`This film is not a Series part: end on the answer, with no tease of a next part, and remove "next" from film/TURNS.json.`);
  out.push(...lineProblems(i.lines, i.lang));
  return out;
}
