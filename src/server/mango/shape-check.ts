import { algoProblems, parseAlgo } from "./algo";
import type { AlgoResult } from "./algo-run";
import { ANSWER_FROM, ladderProblems, parseTurns } from "./ladder";
import { parseRiddle, riddleProblems } from "./riddle";
import { parseStory, storyProblems } from "./story";
import { taleProblems } from "./tale";
import type { FilmHook } from "./prompts";
import type { FilmLine } from "./voice";
import type { Lang } from "@/server/core/lang";

/** The file the AI writes beside lines.json for each script shape that has one. */
export const SIDECAR = { ladder: "film/TURNS.json", story: "film/STORY.json", tale: "film/STORY.json", riddle: "film/RIDDLE.json", algorithm: "film/ALGO.json" } as const;

/** The file an explainer's writer puts beside lines.json: which line answers the hook. */
export const ANSWER_FILE = "film/ANSWER.json";

/** An explainer that answers its hook early is a list of parts for the rest of the film, so it gets the ladder's late-answer check. */
export function answerProblems(raw: string | null, lines: readonly FilmLine[]): string[] {
  let answer: unknown;
  try {
    answer = (JSON.parse(raw ?? "") as { answer?: unknown } | null)?.answer;
  } catch {
    answer = undefined;
  }
  const at = lines.findIndex((l) => l.id === answer);
  if (at < 0) return [`${ANSWER_FILE} must be {"answer": "<id>"}, the id of the line in lines.json that answers the hook.`];
  if ((at + 1) / lines.length < ANSWER_FROM) return [`The hook is answered on line "${String(answer)}", too early: the viewer can leave there. Move the answer to the second half, let each step before it open the next question, and update ${ANSWER_FILE}.`];
  return [];
}

/** Problems with a shape's sidecar file against the narration; empty = it passes. A missing file is a problem the repair run can fix. */
/** What the shape checks need from the brief. tease is only read for a ladder, algo (the app's own run) for an algorithm. */
export interface ShapeCheckOptions { lang: Lang; hook?: FilmHook; minTurns?: number; tease?: boolean; algo?: { result: AlgoResult; code: string; facts: string } }

export function shapeProblems(shape: keyof typeof SIDECAR, raw: string | null, lines: readonly FilmLine[], o: ShapeCheckOptions = { lang: "en" }): string[] {
  if (!raw) return [`${SIDECAR[shape]} is missing: write it beside lines.json.`];
  if (shape === "ladder") {
    const t = parseTurns(raw);
    return t.ok ? ladderProblems({ turns: t.value, lines, lang: o.lang, ...(o.hook && { hook: o.hook }), ...(o.minTurns && { minTurns: o.minTurns }), ...(o.tease && { tease: o.tease }) }) : [t.problem];
  }
  if (shape === "algorithm") {
    const a = parseAlgo(raw);
    if (!a.ok) return [a.problem];
    if (!o.algo) return ["The algorithm was not run, so its script cannot be checked."];
    const { result, code, facts } = o.algo;
    return result.ok ? algoProblems({ algo: a.value, run: result.run, code, lines, facts, lang: o.lang, ...(o.hook && { ownHook: true }) }) : [result.problem];
  }
  if (shape === "tale") return taleProblems(raw, lines);
  if (shape === "riddle") {
    const r = parseRiddle(raw);
    return r.ok ? riddleProblems({ riddle: r.value, lines }) : [r.problem];
  }
  const s = parseStory(raw);
  return s.ok ? storyProblems({ story: s.value, lines }) : [s.problem];
}
