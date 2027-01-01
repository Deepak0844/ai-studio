import { z } from "zod";
import { speakingRate, wordCount, type Lang } from "@/server/core/lang";
import type { FilmHook } from "./prompts";
import type { FilmLine } from "./voice";
import { SCRIPT_SLACK_S, spokenSeconds } from "./length-check";
import { averageProblems, callToAction, endsOpen, forLang, LADDER_FIRST_WORDS, LADDER_HOOK_WORDS, lineProblems } from "./script-lines";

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
/** start: the home thing line 1 puts to work as the machine ("plastic chair"), in line 1's words. want: what the first fix promises the viewer ("free water"), in that line's
 * words; in a film made before 2026-12-30 it is line 1's promise. */
export const turnsSchema = z.object({ puzzle: z.boolean().optional(), want: text.optional(), start: text.optional(), turns: z.array(turnSchema).min(1).max(12), payoff: text, name: text.optional(), payoffLine: lineId.optional(), answer: lineId.optional(), main: lineId.optional(), next: lineId.optional() }).strict();
export type Turns = z.infer<typeof turnsSchema>;

export const MIN_TURNS = 3;
export const MAX_TURNS = 10;
/** A quick-hook film (12 to 18 seconds) holds only two turns. */
export const SHORT_MAX_S = 18;
export const SHORT_TURNS = 2;
export const minTurnsFor = (maxSeconds: number): number => (maxSeconds <= SHORT_MAX_S ? SHORT_TURNS : MIN_TURNS);
/**
 * Spoken seconds allowed before the first problem when the owner chose the hook (without one, the first line is the problem). Retention fell hardest during a slow start (the tunnel Short lost a quarter
 * of its viewers in a 16-word setup line), and in 12 films most who left were gone in the first 10 to 15 seconds (2026-12-27).
 */
export const FIRST_PROBLEM_MAX_S = 5;
/** Trouble, then the promise (owner, 2026-12-30): spoken seconds before the promise starts, and before it has failed. After a chosen
 * hook the promise comes straight after it, and the second count starts where the hook ends. */
export const PROMISE_BY_S = 4;
export const PROMISE_FAILS_BY_S = 9;
/** The most spoken seconds between two problems (a turn now also shows how its fix works). */
export const TURN_GAP_S = 22;
/** An English film's real words a second, pauses included: 3.1 to 3.7 across 14 real-voice ladders (measured 2026-12-30). The ladder
 * pace (2.9) is the slowest one, right for "too long" and wrong for "too short". */
export const LADDER_REAL_PACE_EN = 3.4;
/** An old-style opening that promises something the viewer wants shows it working first: spoken seconds before it fails, and before its first fix is
 * said. In 209 Shorts of 15 channels (2026-12-30) the promises that did best broke at about 4 to 6 s. */
export const WANT_FAILS_BY_S = 6;
export const WANT_FIXED_BY_S = 12;
/** The earliest the hook may be answered, as a share of the lines. */
export const ANSWER_FROM = 0.5;
const fold = (s: string): string => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const STOP = new Set(["the", "and", "but", "yet", "you", "your", "this", "that", "with", "from", "into", "for", "are", "was", "not", "can", "its", "out"]);
const keys = (s: string): string[] => fold(s).split(" ").filter((w) => w.length > 2 && !STOP.has(w));
const INJURY = /\b(hurt|injured|injury|jaw|blood|wound|died|death|killed|hospital|bleed(?:ing)?)\b/i;
const RESTART = /\bwhy\b|\bto see why\b/i;
const REWIND = /\bcomes from\b|\bthat's why\b|\bthis is why\b|\bthe reason\b/i;
const RECAP = /\b(all those parts|all these parts|every part)\b/i;
const ANECDOTE = /^(some|many|most)\b/i;
const ADVICE = /\b(don't|do not|never|spread the clothes|many machines stop|sit up|hold it differently)\b/i;

/** "A biogas plant" and "biogas plant" are one name. */
const plainName = (s: string): string => fold(s).replace(/^(a|an|the|your) /, "");

export function parseTurns(raw: string): { ok: true; value: Turns } | { ok: false; problem: string } {
  let json: unknown;
  try { json = JSON.parse(raw, filled); } catch { return { ok: false, problem: "film/TURNS.json is not valid JSON." }; }
  const r = turnsSchema.safeParse(json);
  return r.success ? { ok: true, value: r.data } : { ok: false, problem: `film/TURNS.json is not {want?, start?, turns:[{line,problem,fix,fixLine,nameLine,leaves}], payoff}: ${r.error.issues[0]?.message ?? "bad shape"}.` };
}

/** A film whose line 1 (or chosen hook) is itself the promise, seen working before it fails: every "want" film made before 2026-12-30,
 * and one opened on an owner's own promising hook. Else "want" is heard in the first fix. */
export function promisedInLine1(turns: Turns, lines: readonly FilmLine[], hook?: FilmHook): boolean {
  // A first problem on line 1 is the trouble, even where it shares a word with the promise ("no water comes out").
  if (!turns.want || turns.turns[0]?.line === lines[0]?.id) return false;
  const opening = hook ? lines.map((l) => l.text).join(" ").slice(0, hook.text.length + 1) : lines[0]?.text ?? "";
  return fold(opening).includes(fold(turns.want));
}

/** What a script that passes may still lack for its length: said to the writer for one fix round, then to the owner. Never a failure. */
export function lengthNotes(i: { lines: readonly FilmLine[]; seconds: readonly [number, number]; lang: Lang; slowerPct?: number; turnLines?: readonly string[] }): Array<{ line: string; wrong: string; show: string }> {
  if (i.seconds[1] <= SHORT_MAX_S) return [];
  const pace = i.lang === "en" ? LADDER_REAL_PACE_EN : speakingRate(i.lang);
  const spoken = (k: number): number => (i.lines.slice(0, k).reduce((n, l) => n + wordCount(l.say ?? l.text), 0) / pace) * (1 + (i.slowerPct ?? 0) / 100);
  const out: Array<{ line: string; wrong: string; show: string }> = [];
  const at = (i.turnLines ?? []).map((id) => i.lines.findIndex((l) => l.id === id)).filter((k) => k >= 0);
  const gap = at.slice(1).findIndex((k, j) => spoken(k) - spoken(at[j]!) > TURN_GAP_S);
  if (gap >= 0) out.push({ line: i.lines[at[gap + 1]!]!.id, wrong: `the problem here and the one before it are about ${Math.round(spoken(at[gap + 1]!) - spoken(at[gap]!))} spoken seconds apart`, show: `cut what stands between them, or add one of the spare problems in film/FACTS.md there, so a new problem comes at least every ${TURN_GAP_S} seconds` });
  const total = spoken(i.lines.length);
  if (total < i.seconds[0] - SCRIPT_SLACK_S) out.push({ line: "the whole script", wrong: `it is shorter than the length picked: about ${Math.round(total)} spoken seconds, and the film is ${i.seconds[0]} to ${i.seconds[1]}`, show: "add more real problems with their fixes, from the spare problems in film/FACTS.md, and never filler; take \"spare:\" off the note of each fact you now use. With none left, leave the script as it is" });
  return out;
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
  const want = i.turns.want, spoken = (k: number): number => spokenSeconds(i.lines.slice(0, k), i.lang, 0, true);
  // A chosen hook may be split over lines: how many it takes.
  const hookText = i.hook ? fold(i.hook.text) : "";
  const hookLines = i.hook ? i.lines.findIndex((_, k) => fold(i.lines.slice(0, k + 1).map((l) => l.text).join(" ")).length >= hookText.length) + 1 : 0;
  const old = !!want && promisedInLine1(i.turns, i.lines, i.hook);
  if (want && named >= 0 && plainName(want) === plainName(i.turns.payoff)) out.push(`In film/TURNS.json "want" is what the viewer gets at home, not the name of the thing you build ("${want}"): promise that, or leave "want" out.`);
  if (want && old) {
    if (at[0] === 0) out.push(`The first line promises "${want}", so it is seen working before it fails: the first turn's "line" in film/TURNS.json is a later line, or "want" is left out.`);
    if (at[0] !== undefined && at[0] > hookLines && spoken(at[0]) > WANT_FAILS_BY_S) out.push(`The first problem (line "${i.turns.turns[0]!.line}") comes after about ${Math.round(spoken(at[0]))} spoken seconds: reach it within ${WANT_FAILS_BY_S} seconds, by cutting what stands before it.`);
    const fixed = i.lines.findIndex((l) => l.id === i.turns.turns[0]?.fixLine);
    if (fixed > 0 && spoken(fixed) > WANT_FIXED_BY_S) out.push(`The first fix (line "${i.turns.turns[0]!.fixLine}") comes after about ${Math.round(spoken(fixed))} spoken seconds: reach it within ${WANT_FIXED_BY_S} seconds.`);
  }
  const puzzle = i.turns.puzzle === true;
  if (puzzle && want) out.push(`A DISASTER or PUZZLE opening leaves "want" out of film/TURNS.json: line 2 stays on line 1's trouble, not the promise.`);
  if (want && !old && !puzzle) {
    // The promise gives a reason to wait, so the thing is not named yet (an owner's own hook is left as chosen).
    const early = i.lines.filter((l, k) => k >= hookLines && (k === at[0] || l.id === i.turns.turns[0]?.fixLine));
    for (const name of [i.turns.name, i.turns.payoff]) {
      const said = name && early.find((l) => ` ${fold(l.text)} `.includes(` ${plainName(name)} `));
      if (said) { out.push(`Line "${said.id}" names the thing ("${name}"): say what the viewer does and gets, and name the thing only once it is built.`); break; }
    }
    const fixed = i.lines.findIndex((l) => l.id === i.turns.turns[0]?.fixLine);
    const second = at[1] ?? -1;
    const from = i.hook ? spoken(hookLines) : 0;
    if (fixed < 0 || !fold(i.lines[fixed]!.text).includes(fold(want))) out.push(`In film/TURNS.json "want" is what the first fix promises the viewer, in the very words that line says it with: "${want}" is not heard there.`);
    else {
      // After a hook that says no failure, that line comes first.
      if (i.hook ? fixed > hookLines + (at[0]! >= hookLines ? 1 : 0) : spoken(fixed) > PROMISE_BY_S) out.push(i.hook ? `The promise (line "${i.lines[fixed]!.id}") must come straight after the chosen hook.` : `The promise (line "${i.lines[fixed]!.id}") starts after about ${Math.round(spoken(fixed))} spoken seconds: start it within ${PROMISE_BY_S} seconds, by shortening line 1.`);
      // Only once the promise is in time: a late one is already named above.
      else if (second > 0 && spoken(second) - from > PROMISE_FAILS_BY_S) out.push(`The promise fails on line "${i.lines[second]!.id}" after about ${Math.round(spoken(second) - from)} spoken seconds: break it within ${PROMISE_FAILS_BY_S} seconds, by shortening the promise.`);
    }
  }
  // Only a hook the owner chose, or a promise seen working, may stand before the first failure (lift film 786e9c19 opened on three calm seconds, and
  // film 3d0c2ea4 put a home thing to work in line 1 with nothing going wrong until line 2).
  // A puzzle on line 1 (two things about the real object that seem not to fit) may stand before the failure. Line 2 keeps that
  // opening trouble; if line 1 is a later disaster, the chain's first failure may wait until line 3.
  if (puzzle && at[0] !== undefined && at[0] > 2) out.push(`After a puzzle on line 1 the first failure comes by line 3: the first turn's "line" in film/TURNS.json is "${i.lines[1]?.id ?? i.lines[0]!.id}" or "${i.lines[2]?.id ?? i.lines[1]?.id ?? i.lines[0]!.id}".`);
  const open = i.lines[0], next = i.lines[1], third = i.lines[2];
  if (puzzle && open && next && !keys(open.text).some((w) => keys(next.text).includes(w))) out.push(`Line 2 (${next.id}) must stay on line 1's trouble: use a word from line 1, and say what that same trouble costs.`);
  // Washer film c9893531: line 2 kept "tops", then jumped to a broken jaw, and line 3 asked why the chain starts.
  if (puzzle && i.lang === "en" && open && next && INJURY.test(next.text) && !INJURY.test(open.text)) out.push(`Line 2 (${next.id}) jumps to a later injury: stay on line 1's trouble in that same picture.`);
  if (puzzle && i.lang === "en") for (const line of [next, third]) if (line && RESTART.test(line.text)) out.push(`Line ${line.id} asks why: show the first failure, do not restart the chain.`);
  if (puzzle && i.lang === "en" && third && REWIND.test(third.text)) out.push(`Line 3 (${third.id}) restarts the chain: show the first failure as it happens, and do not explain line 1.`);
  if (!i.hook && !old && !puzzle && at[0] !== undefined && at[0] > 0) out.push(`The first line (${i.lines[0]!.id}) must already say the first failure, as it happens: the first turn's "line" in film/TURNS.json is "${i.lines[0]!.id}", and what the thing is made of comes after it, in one short line.`);
  const first = i.lines[0] ? wordCount(i.lines[0].say ?? i.lines[0].text) : 0;
  const firstMax = forLang(old || puzzle || i.turns.start ? LADDER_FIRST_WORDS : LADDER_HOOK_WORDS, i.lang);
  if (!i.hook && first > firstMax) out.push(`The first line has ${first} spoken words: say ${old ? "the whole promise" : puzzle ? "the two things that seem not to fit" : "the moment and what goes wrong"} in ${firstMax} or fewer.`);
  if (i.hook && !old && !puzzle && at[0] !== undefined && at[0] > 0) {
    const seconds = spoken(at[0]);
    // A chosen hook may itself be longer than that: then the problem comes straight after it.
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
  // Soft notes were ignored, and a last line that line 1 cannot finish reached the owner (pressure-cooker film 529f4cdc).
  const noJoin = !!i.tease || !!i.turns.start || old;
  const lastLine = i.lines.at(-1);
  if (i.lang === "en" && !noJoin && lastLine && !endsOpen(i.lines)) out.push(`The last line (${lastLine.id}) must stop on a joining word (when, if, because), so line 1 finishes its sentence.`);
  if (i.lang === "en" && !noJoin && lastLine && /^(don't|do not|never)\b/i.test(lastLine.text.trim())) out.push(`The last line (${lastLine.id}) is advice: end on the join to line 1, not on what to do.`);
  if (i.lang === "en" && !noJoin && lastLine && RECAP.test(lastLine.text)) out.push(`The last line (${lastLine.id}) is a recap: end on the join to line 1, with no list of the parts.`);
  if (i.lang === "en" && !noJoin && open && ANECDOTE.test(open.text.trim())) out.push(`The first line (${open.id}) must happen to you: say what goes wrong for you, not a story about some other people.`);
  if (i.lang === "en" && !noJoin && lastLine && open && /\b(when|if|because)\W*$/i.test(lastLine.text.trim()) && ANECDOTE.test(open.text.trim())) out.push(`The last line (${lastLine.id}) and line 1 must make one grammatical sentence: after the joining word, line 1 has to read as the moment or the reason.`);
  const lastFixLine = i.lines[lastFix];
  const fromFix = lastFix >= 0 ? lastFix : i.lines.length;
  const toPay = named >= 0 ? named : i.lines.length - 1;
  if (i.lang === "en") for (const line of i.lines.slice(fromFix, toPay + 1)) if (ADVICE.test(line.text) || (lastFixLine && line.id === lastFixLine.id && /^(still uneven|many machines)\b/i.test(line.text.trim()))) out.push(`The last fix (${line.id}) is advice: end on a part the real thing has, not on what to do.`);
  out.push(...lineProblems(i.lines, i.lang, true), ...averageProblems(i.lines, i.lang));
  return out;
}
