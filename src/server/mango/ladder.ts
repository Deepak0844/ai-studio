import { z } from "zod";
import { wordCount, type Lang } from "@/server/core/lang";
import type { FilmHook } from "./prompts";
import type { FilmLine } from "./voice";
import { spokenSeconds } from "./length-check";
import { averageProblems, callToAction, forLang, LADDER_FIRST_WORDS, lineProblems } from "./script-lines";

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
/** A field left empty ("nameLine": null, "leaves": "") says the same as one left out. */
const filled = (_: string, v: unknown): unknown => (v === null || v === "" ? undefined : v);
/** start: the home thing line 1 puts to work as the machine ("plastic chair"), in line 1's own words. */
export const turnsSchema = z.object({ start: text.optional(), turns: z.array(turnSchema).min(1).max(12), payoff: text, payoffLine: lineId.optional(), answer: lineId.optional(), main: lineId.optional(), next: lineId.optional() }).strict();
export type Turns = z.infer<typeof turnsSchema>;

export const MIN_TURNS = 3;
export const MAX_TURNS = 6;
/** A quick-hook film (12 to 18 seconds) holds only two turns. */
export const SHORT_MAX_S = 18;
export const SHORT_TURNS = 2;
export const minTurnsFor = (maxSeconds: number): number => (maxSeconds <= SHORT_MAX_S ? SHORT_TURNS : MIN_TURNS);
/**
 * Spoken seconds allowed before the first problem when the owner chose the hook (without one, the first line is the problem). Retention fell hardest during a slow start (the tunnel Short lost a quarter
 * of its viewers in a 16-word setup line), and in 12 films most who left were gone in the first 10 to 15 seconds (2026-12-27).
 */
export const FIRST_PROBLEM_MAX_S = 5;
/** The earliest the hook may be answered, as a share of the lines. */
export const ANSWER_FROM = 0.5;
const fold = (s: string): string => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export function parseTurns(raw: string): { ok: true; value: Turns } | { ok: false; problem: string } {
  let json: unknown;
  try { json = JSON.parse(raw, filled); } catch { return { ok: false, problem: "film/TURNS.json is not valid JSON." }; }
  const r = turnsSchema.safeParse(json);
  return r.success ? { ok: true, value: r.data } : { ok: false, problem: `film/TURNS.json is not {start?, turns:[{line,problem,fix,fixLine,nameLine,leaves}], payoff}: ${r.error.issues[0]?.message ?? "bad shape"}.` };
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
  if (at.some((k, j) => k <= (j ? at[j - 1]! : -1))) out.push(`In film/TURNS.json each turn's "line" must be the id of its own line in lines.json, in narration order.`);
  i.turns.turns.forEach((t, j) => {
    const from = at[j]!;
    if (from < 0) return;
    const next = at[j + 1] ?? i.lines.length;
    const fix = i.lines.findIndex((l) => l.id === t.fixLine);
    if (fix <= from || (next > from && fix >= next)) out.push(`In film/TURNS.json the turn on "${t.line}" needs "fixLine": the id of the line where its fix is said, after "${t.line}" and before the next problem.`);
    else if (t.nameLine !== undefined) {
      const named = i.lines.findIndex((l) => l.id === t.nameLine);
      if (named < fix || (next > from && named >= next)) out.push(`In film/TURNS.json "nameLine" of the turn on "${t.line}" must be a line from its fix on, before the next problem: the part is named after it is seen working.`);
    }
    if (j < n - 1 && !t.leaves) out.push(`In film/TURNS.json the turn on "${t.line}" needs "leaves": what its fix still leaves weak, or the next step of the same job, which the next problem grows from.`);
  });
  // Naming what was built sounds like the end: a problem said after it is not heard (film 3d0c2ea4, "That's a maglev", then a bend).
  const lastFix = i.lines.findIndex((l) => l.id === i.turns.turns.at(-1)?.fixLine);
  const named = i.lines.findIndex((l) => l.id === i.turns.payoffLine);
  if (named < 0) out.push(`film/TURNS.json needs "payoffLine": the id of the line that says the real thing is now built.`);
  else if (named < lastFix) out.push(`Line "${i.turns.payoffLine}" says the real thing is built before the last problem is solved: move it to the last fix or after it, so no problem follows it, and update "payoffLine".`);
  // Joined, because a two-sentence hook may be split over two short lines.
  const opening = i.lines.map((l) => l.text).join(" ");
  if (i.hook && !fold(opening).startsWith(fold(i.hook.text))) out.push(`The first narration line must be the chosen hook: "${i.hook.text}".`);
  // A home thing the script is said to start from must be heard in the opening.
  if (i.turns.start && !fold(i.hook ? opening : i.lines[0]?.text ?? "").includes(fold(i.turns.start))) out.push(`In film/TURNS.json "start" is the home thing in the very words the opening says it with: "${i.turns.start}" is not heard there.`);
  // Only a hook the owner chose may stand before the first failure (lift film 786e9c19 opened on three calm seconds, and
  // film 3d0c2ea4 put a home thing to work in line 1 with nothing going wrong until line 2).
  if (!i.hook && at[0] !== undefined && at[0] > 0) out.push(`The first line (${i.lines[0]!.id}) must already say the first failure, as it happens: the first turn's "line" in film/TURNS.json is "${i.lines[0]!.id}", and what the thing is made of comes after it, in one short line.`);
  const first = i.lines[0] ? wordCount(i.lines[0].say ?? i.lines[0].text) : 0;
  const firstMax = forLang(LADDER_FIRST_WORDS, i.lang);
  if (!i.hook && first > firstMax) out.push(`The first line has ${first} spoken words: say the moment and what goes wrong in ${firstMax} or fewer.`);
  if (i.hook && at[0] !== undefined && at[0] > 0) {
    const seconds = spokenSeconds(i.lines.slice(0, at[0]), i.lang, 0, true);
    // A chosen hook may itself be longer than that (and be split over lines): then the problem comes straight after it.
    const hookText = fold(i.hook.text);
    const hookLines = i.lines.findIndex((_, k) => fold(i.lines.slice(0, k + 1).map((l) => l.text).join(" ")).length >= hookText.length) + 1;
    if (seconds > FIRST_PROBLEM_MAX_S && at[0] > hookLines) out.push(`The first problem (line "${i.turns.turns[0]!.line}") comes after about ${Math.round(seconds)} spoken seconds: viewers leave during a slow start, so reach it within ${FIRST_PROBLEM_MAX_S} seconds, or straight after a longer hook.`);
  }
  const pos = (id: string | undefined): number => (id ? i.lines.findIndex((l) => l.id === id) : -1);
  const share = (k: number): number => (k + 1) / i.lines.length;
  // An opening that only shows the thing failing asks nothing, so no line has to answer it.
  const asks = i.lines.slice(0, Math.max(1, at[0] ?? 1)).some((l) => l.text.includes("?"));
  const answer = pos(i.turns.answer);
  if (answer < 0) {
    if (asks || i.turns.answer) out.push(`film/TURNS.json needs "answer": the id of the line that answers the question the opening asks (leave "answer" out only when it asks none).`);
  } else if (asks && share(answer) < ANSWER_FROM) out.push(`The hook is answered on line "${i.turns.answer}", too early: answer it after at least half the lines, and update "answer".`);
  const last = i.lines.at(-1)?.id;
  if (i.tease && i.turns.next !== last) out.push(`This film is a Series part: its last line teases the next part, and film/TURNS.json gives that line's id as "next".`);
  if (!i.tease && i.turns.next) out.push(`This film is not a Series part: end on the answer, with no tease of a next part, and remove "next" from film/TURNS.json.`);
  out.push(...lineProblems(i.lines, i.lang, true), ...averageProblems(i.lines, i.lang));
  return out;
}
