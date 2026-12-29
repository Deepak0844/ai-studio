import type { Algo } from "./algo";
import type { AlgoRun } from "./algo-run";
import { endsOpen } from "./script-lines";
import { JOIN_S } from "./shot-drafts";
import type { FilmLine } from "./voice";

// An algorithm film drawn by the app in 2D (engine-kit/algo/flat): which steps of the real run each voice line shows. No AI
// plans or draws it. Pure: no IO.

/** The pause after a line, and what stays on screen after the last. */
const GAP = 0.2, TAIL = 1.2;
const MAX_PICTURES = 16;
type Way = "plain" | "fast";
export type FlatShot = { line: string; t0: number; t1: number; say: string; head: string; named: boolean; way: Way | "both" | "code" | "done"; from: number; to: number };
export type FlatData = {
  dur: number; layout: "cells" | "rows" | "chain" | "spots"; unit: string; name: string;
  start: AlgoRun["start"]; fast: AlgoRun["fast"]["steps"]; plain: AlgoRun["plain"]["steps"];
  code: Algo["code"]; shots: FlatShot[]; scene: NonNullable<Algo["scene"]> | "cards";
};
export type FlatFilm = { algo: Algo; run: AlgoRun; lines: readonly FilmLine[]; durations: Record<string, number> };

function layoutOf(run: AlgoRun): FlatData["layout"] {
  const steps = [...run.fast.steps, ...run.plain.steps];
  if (Object.keys(run.start.at).length) return "spots";
  if (Object.keys(run.start.link).length || steps.some((s) => s.link)) return "chain";
  // A few items with names of their own are a list to read; many, or numbered places, are a wall of cells.
  return run.start.items.length <= 16 && !run.start.items.some((i) => Object.hasOwn(run.start.value, i)) ? "rows" : "cells";
}

/** A scene is used only for a thing of its own shape: doors in rows, coaches on links, joints in places. */
const SUITS = { lockers: ["cells", "rows"], train: ["chain"], pipes: ["spots"] } as const;
const sceneOf = (algo: Algo, layout: FlatData["layout"]): FlatData["scene"] => (algo.scene && (SUITS[algo.scene] as readonly string[]).includes(layout) ? algo.scene : "cards");

/** The number of steps after which this many have counted. */
function stepsFor(steps: AlgoRun["fast"]["steps"], count: number): number {
  let n = 0;
  for (const [i, s] of steps.entries()) if ((n += s.count) >= count) return i + 1;
  return steps.length;
}

export function flatData({ algo, run, lines, durations }: FlatFilm): FlatData {
  const at = (id?: string) => (id ? lines.findIndex((l) => l.id === id) : -1);
  const clue = at(algo.parts.clue), trick = at(algo.parts.trick), answer = at(algo.answer), race = at(algo.parts.race), code = at(algo.parts.code);
  let t = 0;
  const shots: FlatShot[] = lines.map((l, i) => {
    const t0 = t;
    t += (durations[l.id] ?? 2) + GAP;
    const way = i === code ? "code" : race >= 0 && i >= race && (code < race || i < code) ? "both" : i < clue ? "plain" : i <= answer ? "fast" : "done";
    return { line: l.id, t0, t1: t, say: l.text, head: algo.heads?.[l.id] ?? (i === 0 ? (l.headline ?? "") : ""), named: i > answer, way, from: 0, to: 0 };
  });

  // Each way's steps are shared out over its lines by their length; a line that says a count ends on that very step.
  const share = (way: Way, own: FlatShot[], start = 0) => {
    const steps = run[way].steps, total = steps.length;
    if (!own.length) return;
    const ends = new Map<number, number>([[own.length - 1, total]]);
    for (const c of algo.counts) {
      const i = own.findIndex((s) => s.line === c.line);
      if (i >= 0 && c.way === way) ends.set(i, c.upTo === undefined ? total : stepsFor(steps, c.upTo));
    }
    let from = start, first = 0;
    for (const [i, end] of [...ends].sort((a, b) => a[0] - b[0])) {
      const part = own.slice(first, i + 1), all = part.reduce((a, s) => a + s.t1 - s.t0, 0), to = Math.max(from, end);
      let passed = 0, done = from;
      for (const s of part) {
        passed += s.t1 - s.t0;
        s.from = done;
        s.to = done = s === part.at(-1) ? to : Math.round(from + ((to - from) * passed) / all);
      }
      from = to;
      first = i + 1;
    }
  };
  share("plain", shots.filter((s) => s.way === "plain"));
  // The clue's lines show the thing whole, with what the trick takes in before its first counted step (the order in a first row).
  const counted = run.fast.steps.findIndex((s) => s.count), seen = counted > 0 ? counted : 0;
  for (const [i, s] of shots.entries()) if (s.way === "fast" && i < trick) s.to = seen;
  share("fast", shots.filter((s, i) => s.way === "fast" && i >= trick && trick >= 0), seen);

  // An open last line: the film stops as the voice does, so line 1 (which starts at 0) follows at once.
  const dur = endsOpen(lines) ? t - GAP + JOIN_S : t + TAIL;
  if (endsOpen(lines) && shots.length) shots.at(-1)!.t1 = dur;

  const layout = layoutOf(run);
  return { dur, layout, scene: sceneOf(algo, layout), unit: algo.unit, name: algo.name ?? "", start: run.start, fast: run.fast.steps, plain: run.plain.steps, code: algo.code, shots };
}

/** When the test pictures are taken: near the end of a line, spread over the film when it has many. */
export function flatTimes(d: FlatData): number[] {
  const n = Math.min(d.shots.length, MAX_PICTURES);
  return Array.from({ length: n }, (_, i) => d.shots[Math.floor((i * d.shots.length) / n)]!).map((s) => Math.round((s.t0 + (s.t1 - s.t0) * 0.85) * 100) / 100);
}
