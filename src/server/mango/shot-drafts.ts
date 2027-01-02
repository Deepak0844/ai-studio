import type { Algo } from "./algo";
import { actorOf, moodOf, stepsOf } from "./algo-board";
import type { AlgoRun } from "./algo-run";
import { strangers, type ObjectSpec, type Shot, type Storyboard } from "./storyboard";

// The first version of a storyboard film's shots, written by the app: the storyboard already says each shot's place, objects,
// states, flows, words and framing, so the AI is given files that draw, and corrects them (starter-cutaway/shot.js draws them).

const PAGE_START = 0.2, GAP = 0.3, TAIL = 0.4;
/** The pause at each end of a film whose last line runs into line 1: both together stay under the pause between two lines. */
export const JOIN_S = 0.05;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const js = (v: unknown): string => JSON.stringify(v);
const varOf = (name: string): string => name.replace(/-+([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const SMALL = new Set(["the", "and", "your", "its", "with", "for", "from", "into", "this", "that"]);
const words = (t: string): Set<string> => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !SMALL.has(w)).map((w) => w.replace(/s$/, "")));
/** What a part is, without what the text goes on to say of it: "small round chamber, thin wall" is a chamber, not a wall. */
const headOf = (shape: string): string => shape.split(/[,;(]|\b(?:with|round the|matching|that|which)\b/)[0]!;

/** The part each label names: one that shares its words by name, by what it is and where it sits, or by where a process of the
 *  film goes ("To the bucket" is the last part on the way there). Each label takes a part of its own while there is one. */
function labelParts(shot: Shot, objects: readonly ObjectSpec[], processes: Storyboard["processes"]): Record<string, string | null> {
  const taken = new Set<string>(), out: Record<string, string | null> = {};
  for (const label of shot.labels) {
    const said = words(label), hits = (t: string) => [...words(t)].filter((w) => said.has(w)).length;
    let best: { part: string; score: number } | null = null;
    const offer = (part: string, score: number) => {
      const s = score + (shot.parts.includes(part) ? 0.5 : 0) - (taken.has(part) ? 3 : 0);
      if (score >= 1 && (!best || s > best.score)) best = { part, score: s };
    };
    for (const o of objects) {
      if (hits(o.name)) offer(o.name, 4);
      for (const p of o.parts) offer(`${o.name}/${p.name}`, 4 * hits(p.name) + (hits(headOf(p.shape)) ? hits(headOf(p.shape)) + hits(p.at ?? "") : 0));
    }
    for (const p of processes ?? []) {
      const end = [...p.through].reverse().find((x) => objects.some((o) => x.startsWith(`${o.name}/`)));
      if (end && /^(to|from|out)\b/i.test(label) && hits(p.what)) offer(end, 3 * hits(p.what));
    }
    const part = (best as { part: string } | null)?.part ?? null;
    if (part) taken.add(part);
    out[label] = part;
  }
  return out;
}

const CAMERA_MOVES = new Set(["push-in", "pull-out", "orbit"]);

/** One shot's file, and what the storyboard asks of it that a file made without looking cannot give. */
function shotFile(board: Storyboard, shot: Shot, sidesOf: (place: string) => readonly string[], readyParts: readonly string[], ran?: { algo: Algo; run: AlgoRun }, fixes?: ReadonlySet<string>): { text: string; todo: string[] } {
  const i = board.shots.indexOf(shot), todo: string[] = [];
  const head = "// Written by the app from the storyboard; ../app/shot.js lists every option.\n";
  if (shot.card) {
    // Behind a card stands the place of the shot before it, or of the first one after.
    const place = [...board.shots.slice(0, i).reverse(), ...board.shots.slice(i)].find((x) => x.place && !x.card)?.place;
    return { text: `${head}import { shot } from "../app/shot.js";\n\nexport const place = (s) => shot(s, ${js({ id: shot.id, ...(place && { place }), card: shot.card.layout === "code" ? { layout: "code" } : shot.card })});\n`, todo };
  }
  const owners = new Set([...shot.parts.map((p) => p.split("/")[0]!), ...Object.keys(shot.state ?? {})]);
  const objects = board.objects.filter((o) => owners.has(o.name));
  const shown = objects.filter((o) => shot.parts.some((p) => p === o.name || p.startsWith(`${o.name}/`)));
  const drawn = shown.length ? shown : objects;
  const lines = [`  id: ${js(shot.id)},`];
  if (shot.place) lines.push(`  place: ${js(shot.place)},`);
  if (drawn.length) {
    lines.push("  objects: {");
    for (const o of drawn) {
      const runs = o.moves.filter((m) => m.runs && shot.state?.[o.name]?.[m.name]).map((m) => m.name);
      const state = Object.fromEntries(Object.entries(shot.state?.[o.name] ?? {}).filter(([m]) => o.moves.some((x) => x.name === m)));
      lines.push(`    ${js(o.name)}: { make: ${varOf(o.name)}.make, state: ${js(state)}${runs.length ? `, runs: ${js(runs)}` : ""} },`);
    }
    lines.push("  },");
  }
  if (Object.values(shot.flows ?? {}).some(([a, b]) => a > 0 || b > 0)) lines.push(`  flows: ${js(shot.flows)},`);
  const focus = shot.parts.filter((p) => drawn.some((o) => p === o.name || p.startsWith(`${o.name}/`)) || (shot.place && p.startsWith(`${shot.place}/`)));
  const on = shot.on && focus.includes(shot.on) ? [shot.on] : focus;
  if (on.length) lines.push(`  focus: ${js(on)},`);
  if (shot.from) lines.push(`  from: ${js(shot.from)},`);
  const hide = strangers(board, shot);
  if (hide.length) lines.push(`  hide: ${js(hide)},`);
  // A fix is shown in the view its break had (the storyboard's rule), so the repeated-view check must let this cut be.
  const prev = board.shots[i - 1];
  if (fixes?.has(shot.line) && prev?.on && prev.on === shot.on && prev.from === shot.from && prev.framing === shot.framing && prev.place === shot.place) lines.push("  holds: true,");
  if (shot.framing) lines.push(`  framing: ${js(shot.framing)},`);
  const side = shot.place ? sidesOf(shot.place).find((x) => new RegExp(`\\b${x}\\b`, "i").test(`${shot.shows} ${shot.action ?? ""}`)) : undefined;
  if (side) lines.push(`  side: ${js(side)},`);
  lines.push(`  headline: ${js(shot.headline)},`);
  const steps = ran ? stepsOf(board, shot, ran.run) : null;
  if (steps) lines.push(`  run: ${js(steps)},`);
  // Between the two copies of a race too, once he is in the film's opening: the app's own choice, no line of the storyboard.
  if (ran && (shot.people || (steps?.way === "both" && board.shots[0]?.people))) lines.push(`  hero: ${js({ mood: moodOf(board, shot, ran.algo) })},`);
  if (shot.steps?.length) lines.push(`  steps: ${js(shot.steps)},`);
  if (shot.labels.length) {
    // The race names its two copies of the thing: the plain way first.
    const actor = steps?.way === "both" && shot.labels.length === 2 ? actorOf(board)?.name : undefined;
    const to = actor ? Object.fromEntries(shot.labels.map((l, n) => [l, `${actor}/${n ? "fast" : "plain"}`])) : labelParts(shot, drawn, board.processes);
    for (const [l, part] of Object.entries(to)) if (!part) todo.push(`${shot.id}: the label "${l}" names no part, so it points at the middle: point it at what it names`);
    lines.push(`  labels: ${js(to)},`);
  }
  const move = shot.moves.find((m) => CAMERA_MOVES.has(m));
  if (move) lines.push(`  move: ${js(move)},`);
  lines.push("  still: true,");
  if (!ran && (shot.people || shot.parts.includes("person"))) todo.push(`${shot.id}: add the person the storyboard asks for, in extra (./app/hero.js; the main person is always who: "hero", outfit: "everyday")`);
  for (const p of shot.parts) if (p !== "person" && readyParts.includes(p)) todo.push(`${shot.id}: add the ready part ${p}, in extra (app/parts/index.json)`);
  if (drawn.length > 1) todo.push(`${shot.id}: ${drawn.map((o) => o.name).join(" and ")} stand side by side: put each where it is in life (at, turn)`);
  if (!shot.place || shot.place === "plain") todo.push(`${shot.id}: it has no ready place behind it: build its real place`);
  const imports = drawn.map((o) => `import * as ${varOf(o.name)} from "../objects/${o.name}.js";\n`).join("");
  return { text: `${head}import { shot } from "../app/shot.js";\n${imports}\nexport const place = (s) => shot(s, {\n${lines.join("\n")}\n});\n`, todo };
}

const FLOW_COLORS = ["#ffb03a", "#4fc3f7", "#ff6b5e", "#8be36b", "#d59bff"];
/** Each process keeps one colour through the film: that of the part it is made of when the storyboard draws one. */
function lookFile(board: Storyboard): string {
  const parts = board.objects.flatMap((o) => o.parts);
  const flows = Object.fromEntries((board.processes ?? []).map((p, i) => [p.name, parts.find((x) => x.name === p.name)?.color ?? FLOW_COLORS[i % FLOW_COLORS.length]!]));
  return `// The film's look, in one place: every shot takes its colours from here.
export default {
  fov: 30,
  blur: 1, // the ready places read at 1 or less
  sky: ["#bfe0ea", "#e8d9ae"],
  mats: { main: "#128577", accent: "#f2b51f", alert: "#d2352c", ground: "#c9a86a", water: "#2f7f99" },
  flows: ${js(flows)}, // what each process looks like
};
`;
}

/** The page's two lines of time: when each spoken line starts, ${GAP} s after the one before it ends, and the film's length. */
function pageTimes(durations: Record<string, number>, openEnd: boolean): string {
  let t = openEnd ? JOIN_S : PAGE_START;
  const starts: Record<string, number> = {};
  for (const [line, d] of Object.entries(durations)) { starts[line] = r3(t); t += d + GAP; }
  return `const starts = ${js(starts)}; // each line starts ${GAP} s after the one before it ends
window.DUR = ${r3(t - GAP + (openEnd ? JOIN_S : TAIL))};`;
}

/** A page the app wrote, following a new voice; null when its times are not the app's own two lines. */
export function retimed(page: string, durations: Record<string, number>): string | null {
  const times = /^const starts = \{.*\};.*\nwindow\.DUR = [\d.]+;/m;
  const openEnd = new RegExp(`^const starts = \\{"[^"]*":${JOIN_S}[,}]`, "m").test(page); // as the page was drafted
  return times.test(page) ? page.replace(times, () => pageTimes(durations, openEnd)) : null;
}

/** The page that joins the shots. */
function indexPage(shots: readonly Shot[], durations: Record<string, number>, openEnd: boolean): string {
  return `<!doctype html><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
// Written by the app: it only joins the shots (app/stage.js). Sound events go into EV.
import { drawCaption } from "./app/captions.js";
import { createFilm } from "./app/kit.js";
import { stage } from "./app/stage.js";
import look from "./look.js";
${shots.map((s) => `import * as ${s.id} from "./shots/${s.id}.js";`).join("\n")}

${pageTimes(durations, openEnd)}

const f = createFilm({ fov: look.fov, sky: look.sky, blur: look.blur });
const render = stage(f, [
${shots.map((s) => `  { id: "${s.id}", line: ${js(s.line)}, place: ${s.id}.place },`).join("\n")}
], starts, window.DUR, {}, look);
window.EV = Object.entries(starts).map(([id, t]) => ({ type: "line", id, t }));
window.render = (t) => { render(t); drawCaption(t); };
window.render(0);
window.READY = true;
</script>
`;
}

export type ShotDrafts = { files: Record<string, string>; todo: string[] };

/** The film's page, look and shots as the storyboard says them, by their path in the work folder, and what is left to do by
 *  eye. durations: each spoken line's seconds, in the order they are said. */
export function draftShots(board: Storyboard, durations: Record<string, number>, o: { sides?: Record<string, readonly string[]>; readyParts?: readonly string[]; algo?: { algo: Algo; run: AlgoRun }; openEnd?: boolean; fixes?: ReadonlySet<string> } = {}): ShotDrafts {
  const made = board.shots.map((s) => ({ id: s.id, ...shotFile(board, s, (p) => o.sides?.[p] ?? [], o.readyParts ?? [], o.algo, o.fixes) }));
  return {
    files: { "film/look.js": lookFile(board), ...Object.fromEntries(made.map((m) => [`film/shots/${m.id}.js`, m.text])), "film/index.html": indexPage(board.shots, durations, !!o.openEnd) },
    todo: made.flatMap((m) => m.todo),
  };
}

const FOUND = /^SHOT (s\d{2}): camera found (\{.*\})$/;
/** The cameras the page found for shots that had none, and its other faults. */
export function foundCameras(faults: readonly string[]): { cameras: Record<string, string>; faults: string[] } {
  const cameras: Record<string, string> = {}, rest: string[] = [];
  for (const f of faults) {
    const m = FOUND.exec(f);
    if (m) cameras[m[1]!] = m[2]!; else rest.push(f);
  }
  return { cameras, faults: rest };
}

/** The shot's file with this camera written down, so the page never looks for it again and the AI can change it. */
export const withCamera = (text: string, camera: string): string => text.replace(/^ {2}still: true,$/m, (still) => `  camera: ${camera},\n${still}`);

/** Writes the drafts, has the page draw them once (look: its SHOT lines, null when it did not draw) and writes down the cameras
 *  it found. Null, with nothing left behind, when the page does not draw: the AI then starts from nothing, as before. */
export async function placeDrafts(d: ShotDrafts, io: { write(rel: string, text: string): Promise<void>; remove(rel: string): Promise<void>; look(): Promise<string[] | null> }): Promise<{ faults: string[]; todo: string[] } | null> {
  for (const [rel, text] of Object.entries(d.files)) await io.write(rel, text);
  const said = await io.look();
  if (!said) {
    for (const rel of Object.keys(d.files)) await io.remove(rel);
    return null;
  }
  const { cameras, faults } = foundCameras(said);
  for (const [id, camera] of Object.entries(cameras)) {
    const rel = `film/shots/${id}.js`, text = d.files[rel];
    if (text) await io.write(rel, withCamera(text, camera));
  }
  return { faults, todo: d.todo };
}

/** Whether a shot is still made with the kit's shot(): that one moves by itself. */
export const usesShot = (text: string): boolean => /from "\.\.\/app\/shot\.js"/.test(text);

/** The approved stills' shots, moving: every shot still made for a still loses that line. Null when there is none. */
export const moving = (text: string): string | null => (usesShot(text) && /^\s*still: true,.*\n/m.test(text) ? text.replace(/^\s*still: true,.*\n/m, "") : null);
