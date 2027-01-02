import { z } from "zod";
import { startsAgain } from "./algo-board";
import { FLAT_SHOT } from "./flat-board";
import type { Turns } from "./ladder";
import { OBJECT_NAME } from "./model-file";

// What each spoken line of a 3D film shows, written before anything is drawn (film/STORYBOARD.json), and the checks code
// can make on it. The time rule here is the page's (starter-cutaway/layout.js shotAt): keep the two the same.

export const MOVES = ["push-in", "pull-out", "orbit", "follow", "flow", "grow", "cut-open", "highlight", "fade", "zoom-through", "none"] as const;
export const FRAMINGS = ["wide", "medium", "close-up", "macro", "cutaway-close"] as const;
/** The side a shot's camera looks from, seen from the thing's own front. */
export const FROM = ["front", "left", "right", "top"] as const;
/** At most one stills job (24 frames). */
/** One shot a line, so this is also the longest script that can be drawn (solar heater film dbde6497: 29 lines, and 24 failed it). */
export const MAX_SHOTS = 40;
/** The still is this far through its shot: every move has ended (0.85) and holds. */
const STILL_AT = 0.9;
/** Objects one film may build. Each costs a build and a check, and one that fails stops the film. */
export const MAX_NEW_OBJECTS = 2;
/** An object named or described as a person: people are ready made, a shape-built one looks wrong. */
const PERSON_NAME = /(^|-)(person|people|driver|passenger|man|woman|child|boy|girl|human|rider|pilot)$/;
const PERSON_WHAT = /ready person|people kit/i;

export const SHOT_KINDS = ["subject", "section", "place", "card"] as const;
/** A place a shot may name, from the Cutaway kit's places/index.json: what it is for, whether it is drawn in full, and its sides. */
export type PlaceChoice = { name: string; for: string; ready: boolean; sides: string[]; parts: string[] };
/** The places of the index, in its order. `for` falls back to `about`, then to "". */
export function placeChoices(index: Readonly<Record<string, { for?: string; about?: string; ready?: boolean; sides?: Record<string, unknown>; layers?: Record<string, unknown> }>>): PlaceChoice[] {
  return Object.entries(index).map(([name, p]) => ({ name, for: p.for ?? p.about ?? "", ready: !!p.ready, sides: Object.keys(p.sides ?? {}), parts: Object.keys(p.layers ?? {}) }));
}
export const CARD_LAYOUTS = ["steps", "compare", "number", "graph", "example"] as const;
/** What a part is like inside: it picks how the part is drawn and opened. */
export const PART_BUILDS = ["solid", "shell", "layered", "hollow", "fluid", "soft", "sheet", "tube", "particles"] as const;
/** How a part is held by its "on" part. A layer is a part held inside the one around it. */
export const PART_HOLDS = ["fixed", "hinge", "slide", "rests", "inside", "grown", "flexible"] as const;
/** The builds a part held inside another can sit in. */
const HOLDERS: ReadonlySet<string> = new Set(["shell", "layered", "hollow", "solid"]);
const KIND_LABEL = { subject: "3D subject", section: "3D cross-section", place: "3D place", card: "card" } as const;

/** For the check and the fix round: both had rewritten an approved ending to suit a picture (film e1e6cf64). */
export const KEEP_ENDS = "The words of the script's first and last lines stay as they are, unless a line is untrue: where a shot does not show what one of them says, its picture is changed, never the line. A small thing such a line names may stay just outside a close first or last shot: that is no fault.";

/** The picture rules of a storyboard, given word for word to the AI that writes it, to the check, to the fix round and to the
 *  check after the fix (2026-12-22: a check asked the fix to put two places in one picture, and the next check faulted it). */
export const SHOT_RULES = `- One shot is one continuous action in one place, seen from its start to its end: what does something, to what, and what changes. Movements that follow on from each other without a break are one continuous action, and the shot shows them in order (a key turns, the bolt slides back, the door swings open). Several separate moments are not: no cut, no jump in time, no split screen, no before and after inside a shot.
- A shot that moves keeps moving: never freeze or take out a movement the shot is there to teach.
- One place is one spot in the real world that one camera takes in at once. Built objects share a shot when they really sit together in that spot (a key in its lock, a tap and its basin): one place is not one object.
- Two things that sit apart in real life (a ship at sea and the lighthouse on the shore, a tap in the kitchen and the tank on the roof) are never brought into one picture to show how they are linked: no pull-back, pan or follow that carries the camera from one to the other, nothing set side by side. Shots in turn show it, one place each: the thing between them (water in a pipe, current in a wire, a pull on a cable) runs out of one picture at the frame's edge and into the next.
- The next shot that shows an object starts each move where the last one left it, unless jump says why time has passed.
- A state given for an object the shot does not show, whose move drives a move the shot shows, is how that drive is placed: it is not something moving out of sight.
- A thing that sits in a ready place stays in it when a shot is changed: a fix that cannot keep it in view from one side takes the place's other side or a closer camera there, never "plain".
- What a viewer could copy (how someone holds, presses, lifts or places a thing) is planned the way FACTS.md says it is done: the shot's words name the body, the hands, the direction and where each thing goes, seen from the side that shows it best.
- Shots that compare two ways (weak and strong, wrong and right, before and after) keep the same view and draw the difference so large that one still of each shows which is which without a label.
- Never bend the real world to make a picture easier.`;

const words = z.string().trim().min(1).max(2000); // only stops a runaway file: the AI is not told a length
const name = z.string().regex(OBJECT_NAME);
const side = z.number().positive().max(10_000);
const u = z.number().min(0).max(1); // tidy() leaves out a value outside 0 to 1, with a note
/** One object the app builds in code: what a viewer must recognise, what its parts are joined to, and how it moves. */
/** A machine that filters, pumps and stores has many small parts (water purifier film ffbb2239: 31, and the 30 then allowed failed it). */
export const MAX_PARTS = 40;
export const objectSchema = z.object({
  name, what: words, size: z.tuple([side, side, side]), free: z.boolean().optional(),
  /** An algorithm film's thing that draws the run's steps: its code returns step(a, b, k) and spot(id). */
  acts: z.boolean().optional(),
  // at: where on its holder the part sits ("over the top rim at the back"), so the builder does not guess.
  parts: z.array(z.object({ name, on: name, at: z.string().trim().max(2000).optional(), shape: words, material: z.string().trim().max(2000).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), build: z.enum(PART_BUILDS).optional(), held: z.enum(PART_HOLDS).optional() })).min(1).max(MAX_PARTS),
  // runs: a move that keeps going (a wheel spinning): its state is its speed, 0 stopped to 1 full, not where it stands.
  // follows: the move that drives this one (a float rises because the water does); set(leader, u) moves it too. Another
  // object's move is object/move. Its fields never make a storyboard unreadable: blueprintNotes says what is wrong.
  moves: z.array(z.object({ name, part: name, how: z.string().trim().min(1).max(200).optional(), follows: z.string().trim().max(300).optional(), runs: z.boolean().optional(), direction: z.string().trim().min(1).max(300).optional(), what: z.string().max(2000) })).max(8).default([]),
  /** Details guessed, not taken from a photo or FACTS.md: shown to the owner. */
  unsure: z.array(words).transform((a) => a.slice(0, 12)).optional(),
});
const SHOT_WORD = /^[\p{L}\p{N}'-]{1,40}$/u;
const shotSchema = z.object({
  id: z.string().regex(/^s\d{2}$/), line: words, type: z.enum(["cutaway", "build-up", "journey", "people", "card"]).optional(),
  kind: z.enum(SHOT_KINDS).optional(),
  people: z.boolean().optional(),
  steps: z.array(words).max(10).optional(), // 2 or 3: checked in code, which can say so
  card: z.object({ layout: z.enum([...CARD_LAYOUTS, "code"]), items: z.array(z.string().trim().min(1).max(60)).min(1).max(6) }).optional(),
  framing: z.enum(FRAMINGS).optional(),
  /** The camera, planned here and computed by the app: the one part the viewer looks at, and the side it is seen from. */
  on: z.string().trim().min(1).max(200).optional(), from: z.enum(FROM).optional(),
  place: words.optional(), shows: words, // v2: a place of the index or plain, and none on a card
  startState: z.string().trim().max(2000).optional(),
  action: z.string().trim().max(2000).optional(),
  endState: z.string().trim().max(2000).optional(),
  effect: z.string().trim().max(500).optional(),
  /** Each built object's moves at the shot's start and end ({"tank": {"fill": [0.2, 0.6]}}): the still is the end. */
  state: z.record(z.string(), z.record(z.string(), z.tuple([u, u]))).optional(),
  /** How much of each process passes at the shot's start and end ({"supply": [0, 1]}), 0 nothing to 1 full. */
  flows: z.record(z.string(), z.tuple([u, u])).optional(),
  /** An algorithm film: which steps of the run the acting object takes here, from the first `from` done to the first `to` done. */
  run: z.object({ way: z.enum(["fast", "plain", "both"]), from: z.number().int().min(0).default(0), to: z.number().int().min(0).default(0) }).optional(),
  /** Why this shot starts an object somewhere other than where the shot before left it (time has passed). */
  jump: z.string().trim().max(2000).optional(),
  /** The one word of the shot's line that names its main action: the page times that action to when the voice says it. */
  word: z.string().trim().regex(SHOT_WORD).optional(),
  /** A part this shot pushes into at its end, at another size: the next shot shows its inside and starts wide (5.3). */
  into: z.string().trim().min(1).max(200).optional(),
  moves: z.array(z.enum(MOVES)).min(1).max(6), causes: words,
  parts: z.array(words).max(20),
  headline: z.string().max(100), labels: z.array(words).max(3), learns: words,
});
/** Something that passes through the subject (water, current, heat, a message, money): what passes, what it passes through
 *  in order ("object/part", a place or "place/part"), what drives it ("object/move" or words) and which way. */
const processSchema = z.object({
  name, what: words, through: z.array(words).min(1).max(12),
  driver: z.string().trim().min(1).max(300).optional(), direction: z.string().trim().min(1).max(300).optional(),
  unsure: z.array(words).transform((a) => a.slice(0, 6)).optional(),
});
/** A film over 90 seconds that explains each part names many (solar heater film dbde6497: 20, and the 6 then allowed failed it). */
export const MAX_PROCESSES = 24;
/** Real sizes, from a grain of dust to a building: the app picks the size each thing is built at (scale.ts). */
const metres = side;
/** The one new place a film may ask for, when no ready place is where the thing really is: built by the app before the
 *  objects. mounts hold the subject, covers may open for a view, context stands round it; anchors are points the subject
 *  fixes to; size is the subject's width, height and depth in metres (the stand-in box the place is checked with). */
export const placeSpecSchema = z.object({
  name, about: words, mounts: z.array(name).min(1).max(8), covers: z.array(name).max(8).default([]), context: z.array(name).max(12).default([]),
  anchors: z.array(name).max(6).default([]), size: z.tuple([metres, metres, metres]),
});
export type PlaceSpec = z.infer<typeof placeSpecSchema>;
export type PlaceRole = "mount" | "cover" | "context";
/** Each part of a new place with its role, as a place's index entry gives its layers. */
export function placeLayers(p: Pick<PlaceSpec, "mounts" | "covers" | "context">): Record<string, PlaceRole> {
  return Object.fromEntries([...p.context.map((n) => [n, "context"] as const), ...p.covers.map((n) => [n, "cover"] as const), ...p.mounts.map((n) => [n, "mount"] as const)]);
}
// faults: what tidy() left out or read another way, kept with the board so the plan page shows the same notes.
const boardSchema = z.object({ faults: z.array(z.string()).optional(), topic: z.string().trim().min(1).max(200).optional(), world: z.object({ who: words, start: words, end: words, places: words }), objects: z.array(objectSchema).max(12).default([]), processes: z.array(processSchema).max(MAX_PROCESSES).optional(), place: placeSpecSchema.optional(), shots: z.array(shotSchema).min(1).max(MAX_SHOTS) });
export type ObjectSpec = z.infer<typeof objectSchema>;
export type Shot = z.infer<typeof shotSchema>;
export type Storyboard = z.infer<typeof boardSchema>;
export type Process = z.infer<typeof processSchema>;

/** What of its objects belongs to other shots only, as "object/part": an object may hold a thing of its own beside the main
 *  one (car wash film e82b4cb3: the brush and, for one comparison, a mop in a bucket), which would stand in every shot. Two
 *  things on the ground are one thing where a shot or a process names both; one no shot names stays. */
export function strangers(board: Pick<Storyboard, "objects" | "shots" | "processes">, shot: Pick<Shot, "parts">): string[] {
  return board.objects.flatMap((o) => {
    const of = (list: readonly string[]) => list.some((p) => p === o.name) ? o.parts : o.parts.filter((p) => list.includes(`${o.name}/${p.name}`));
    const footOf = (p: ObjectSpec["parts"][number]): string => {
      const seen = new Set<string>();
      for (let at = p; ; ) { const under = o.parts.find((x) => x.name === at.on); if (!under || seen.has(at.name)) return at.name; seen.add(at.name); at = under; }
    };
    const feet = new Map(o.parts.map((p) => [p.name, footOf(p)])), group = new Map([...feet.values()].map((f) => [f, f]));
    if (group.size < 2) return [];
    const join = (names: readonly string[]) => { const to = names.map((n) => group.get(feet.get(n)!)!); for (const [f, g] of group) if (to.includes(g)) group.set(f, to[0]!); };
    const groupOf = (n: string) => group.get(feet.get(n)!)!;
    for (const list of [...board.shots.map((s) => s.parts), ...(board.processes ?? []).map((p) => p.through)]) { const names = of(list).map((p) => p.name); if (names.length) join(names); }
    const here = new Set(of(shot.parts).map((p) => groupOf(p.name))), shown = new Set(board.shots.flatMap((s) => of(s.parts).map((p) => groupOf(p.name))));
    return here.size ? o.parts.filter((p) => !here.has(groupOf(p.name)) && shown.has(groupOf(p.name))).map((p) => `${o.name}/${p.name}`) : [];
  });
}

/** The parts this shot takes all the way from one state to the other (a mirror that breaks off), with what each is on: the page
 *  holds them to being seen as they change. One that goes part of its way only helps what the shot is about. */
export function changes(board: Pick<Storyboard, "objects">, shot: Pick<Shot, "parts" | "state">): { part: string; on?: string }[] {
  return board.objects.flatMap((o) => o.parts.filter((p) => shot.parts.includes(`${o.name}/${p.name}`) && o.moves.some((m) => {
    const state = shot.state?.[o.name]?.[m.name];
    return m.part === p.name && !m.runs && !!state && Math.abs(state[1] - state[0]) >= 0.9;
  })).map((p) => ({ part: `${o.name}/${p.name}`, ...(o.parts.some((x) => x.name === p.on) && { on: `${o.name}/${p.on}` }) })));
}

/** The fields each part of a storyboard may leave out, read from its schema. */
const mayLeaveOut = (schema: z.ZodObject): ReadonlySet<string> => new Set(Object.entries(schema.shape).filter(([, f]) => (f as z.ZodType).safeParse(undefined).success).map(([k]) => k));
const MAY = {
  board: mayLeaveOut(boardSchema), object: mayLeaveOut(objectSchema), shot: mayLeaveOut(shotSchema),
  part: mayLeaveOut(objectSchema.shape.parts.element), move: mayLeaveOut(objectSchema.shape.moves.unwrap().element), process: mayLeaveOut(processSchema),
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 60) ?? String(v);
const inRange = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
/** Null or text with nothing in it: a field written but not given. */
const blank = (v: unknown): boolean => v === null || (typeof v === "string" && !v.trim());

/** One move's state as the AI wrote it: [start, end] from 0 to 1; one number is a move held there (said in a note). */
function tidyValue(v: unknown, where: string, notes: string[]): [number, number] | null {
  const bad = (why: string) => { notes.push(`${where} as ${shown(v)}, which ${why}: left out`); return null; };
  const pair: unknown = typeof v === "number" ? [v, v] : v;
  if (!Array.isArray(pair) || pair.length !== 2 || !inRange(pair[0]) || !inRange(pair[1])) return bad("is not [start, end] from 0 to 1");
  const [a, b] = pair as [number, number];
  if ([a, b].some((n) => n < 0 || n > 1)) return bad("is outside 0 to 1");
  if (typeof v === "number") notes.push(`${where} one number (${v}): read as held at ${v} for the whole shot; give [start, end] if it moves`);
  return [a, b];
}

/** The blueprint fields are optional: one in the wrong form is left out with a note (blueprintNotes shows it), so it never
 *  makes the whole storyboard unreadable. Nothing is guessed: only one number becomes a held move, and that is said too. */
/** Why a new place was left out, naming it when it has a name, so a shot that stands in it hears the real reason. */
function placeLeftOut(p: unknown): string {
  const n = isObj(p) && typeof p.name === "string" && OBJECT_NAME.test(p.name) ? p.name : null;
  if (!n || !isObj(p)) return "the new place is not {name, about, mounts, size}: left out";
  for (const k of ["mounts", "covers", "context", "anchors"] as const) {
    const v = Array.isArray(p[k]) ? p[k].find((x: unknown) => typeof x === "string" && !OBJECT_NAME.test(x)) : undefined;
    if (v !== undefined) return `the new place ${n} is left out: ${k} "${String(v).slice(0, 60)}" is not a name: give each part and point a short name in lower case with hyphens, like back-wall`;
  }
  const size = p.size;
  if (size !== undefined && !z.tuple([metres, metres, metres]).safeParse(size).success) return `the new place ${n} is left out: its size ${shown(size)} is not width, height and depth in metres, each above 0 and at most 10000`;
  return `the new place ${n} is not {name, about, mounts, size}: left out`;
}
const LEFT_OUT = /^the new place ([a-z][a-z0-9-]*) (?:is left out|is not \{)/;

function tidy(raw: unknown): string[] {
  const notes: string[] = [];
  if (!isObj(raw)) return notes;
  // A null in a field that may be left out is that field not given (the brake film wrote "card": null in every shot, and
  // the whole storyboard went unread). A null where a field must be given still fails, by its name.
  const unset = (o: unknown, may: ReadonlySet<string>) => { if (isObj(o)) for (const k of Object.keys(o)) if (o[k] === null && may.has(k)) delete o[k]; };
  unset(raw, MAY.board);
  for (const o of Array.isArray(raw.objects) ? raw.objects : []) {
    unset(o, MAY.object);
    if (isObj(o)) for (const p of Array.isArray(o.parts) ? o.parts : []) unset(p, MAY.part);
    if (isObj(o)) for (const m of Array.isArray(o.moves) ? o.moves : []) unset(m, MAY.move);
  }
  for (const sh of Array.isArray(raw.shots) ? raw.shots : []) unset(sh, MAY.shot);
  // A list a little too long is cut, with a note: it used to fail the whole storyboard.
  const cut = (o: unknown, key: string, max: number, where: string) => {
    const v = isObj(o) ? o[key] : undefined;
    if (!isObj(o) || !(Array.isArray(v) || typeof v === "string") || v.length <= max) return;
    notes.push(`${where} ${key} has ${v.length}, at most ${max}: the rest was left out`);
    o[key] = v.slice(0, max);
  };
  for (const sh of Array.isArray(raw.shots) ? raw.shots : []) {
    const where = isObj(sh) ? String(sh.id) : "a shot";
    cut(sh, "parts", 20, where); cut(sh, "moves", 6, where); cut(sh, "labels", 3, where); cut(sh, "headline", 100, where);
  }
  for (const o of Array.isArray(raw.objects) ? raw.objects : []) cut(o, "moves", 8, isObj(o) ? String(o.name) : "an object");
  cut(raw, "objects", 12, "the storyboard");
  for (const pr of Array.isArray(raw.processes) ? raw.processes : []) unset(pr, MAY.process);
  /** Drops `o[key]` unless `ok`. Absent, null or blank text is simply not given (the tank film wrote "jump": "" in every
   *  shot): only a value that says something in the wrong form gets a note. */
  const keep = (o: Record<string, unknown>, key: string, ok: (v: unknown) => boolean, where: string, form: string) => {
    if (o[key] === undefined) return;
    if (!blank(o[key]) && ok(o[key])) return;
    if (!blank(o[key])) notes.push(`${where} ${key} is ${shown(o[key])}, not ${form}: left out`);
    delete o[key];
  };
  const text = (max: number) => (v: unknown) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  keep(raw, "topic", text(200), "the storyboard", "what the subject is, in words");
  for (const o of Array.isArray(raw.objects) ? raw.objects : []) {
    if (!isObj(o)) continue;
    const name = String(o.name);
    for (const p of Array.isArray(o.parts) ? o.parts : []) {
      if (!isObj(p)) continue;
      keep(p, "at", text(2000), `${name}: ${String(p.name)}`, "a spot in words");
      keep(p, "material", text(2000), `${name}: ${String(p.name)}`, "a material in words");
      keep(p, "build", (v) => (PART_BUILDS as readonly unknown[]).includes(v), `${name}: ${String(p.name)}`, `one of ${PART_BUILDS.join(", ")}`);
      keep(p, "held", (v) => (PART_HOLDS as readonly unknown[]).includes(v), `${name}: ${String(p.name)}`, `one of ${PART_HOLDS.join(", ")}`);
    }
    for (const m of Array.isArray(o.moves) ? o.moves : []) {
      if (!isObj(m)) continue;
      keep(m, "how", text(200), `${name}: ${String(m.name)}`, "a few words for the move");
      keep(m, "follows", text(300), `${name}: ${String(m.name)}`, "the name of a move");
      keep(m, "runs", (v) => typeof v === "boolean", `${name}: ${String(m.name)}`, "true or false");
      keep(m, "direction", text(300), `${name}: ${String(m.name)}`, "a direction in words");
    }
    keep(o, "unsure", Array.isArray, name, "a list of guesses");
    if (Array.isArray(o.unsure)) {
      const good = o.unsure.filter(text(2000));
      const bad = o.unsure.filter((v) => !blank(v) && !text(2000)(v)).length;
      if (bad) notes.push(`${name} unsure: ${bad} guess(es) not in words: left out`);
      o.unsure = good.slice(0, 12);
      if (!good.length) delete o.unsure;
    }
  }
  if (raw.place !== undefined && !placeSpecSchema.safeParse(raw.place).success) {
    if (!blank(raw.place)) notes.push(placeLeftOut(raw.place));
    delete raw.place;
  }
  if (raw.processes !== undefined && !Array.isArray(raw.processes)) {
    if (!blank(raw.processes)) notes.push("processes is not a list of processes: left out");
    delete raw.processes;
  }
  if (Array.isArray(raw.processes)) {
    for (const pr of raw.processes) {
      if (!isObj(pr)) continue;
      const where = `process ${shown(pr.name)}`;
      keep(pr, "driver", text(300), where, "a driver in words or object/move");
      keep(pr, "direction", text(300), where, "a direction in words");
      keep(pr, "unsure", Array.isArray, where, "a list of guesses");
      if (Array.isArray(pr.unsure)) {
        const good = pr.unsure.filter(text(2000));
        pr.unsure = good.slice(0, 6);
        if (!good.length) delete pr.unsure;
      }
    }
    const good = raw.processes.filter((pr) => processSchema.safeParse(pr).success);
    for (const pr of raw.processes) if (!processSchema.safeParse(pr).success) notes.push(`process ${shown(isObj(pr) ? pr.name : pr)} is not {name, what, through}: left out`);
    if (good.length > MAX_PROCESSES) notes.push(`${good.length} processes; the first ${MAX_PROCESSES} are kept`);
    const kept = good.slice(0, MAX_PROCESSES);
    // A shot's flow for a process left out here goes with it, or the storyboard check fails the film over our own cut.
    const named = (list: unknown[]) => list.flatMap((pr) => (isObj(pr) && typeof pr.name === "string" ? [pr.name.trim()] : []));
    const left = new Set(named(raw.processes));
    for (const n of named(kept)) left.delete(n);
    for (const sh of Array.isArray(raw.shots) ? raw.shots : []) if (isObj(sh) && isObj(sh.flows)) for (const n of left) delete sh.flows[n];
    raw.processes = kept;
  }
  const shotList: unknown[] = Array.isArray(raw.shots) ? raw.shots : [];
  for (const [at, s] of shotList.entries()) {
    if (!isObj(s)) continue;
    const id = String(s.id);
    keep(s, "jump", text(2000), id, "a reason in words");
    if (s.into !== undefined) {
      const next = shotList[at + 1];
      const shows = typeof s.into === "string" && Array.isArray(s.parts) && s.parts.includes(s.into.trim());
      const inside = isObj(next) && next.kind !== "card" && next.type !== "card" && next.card === undefined;
      if (!shows || !inside) {
        if (!blank(s.into)) notes.push(`${id} into is ${shown(s.into)}: into must name a part this shot shows, and the next shot must be a 3D shot inside it: left out`);
        delete s.into;
      }
    }
    keep(s, "word", (v) => typeof v === "string" && SHOT_WORD.test(v.trim()), id, "one word of its line that names its main action");
    if (s.flows !== undefined && !isObj(s.flows)) { notes.push(`${id} gives its flows as ${shown(s.flows)}, which is not {"process": [start, end]}: left out`); delete s.flows; }
    if (isObj(s.flows)) for (const [k, v] of Object.entries(s.flows)) {
      if (v === null) { delete s.flows[k]; continue; }
      const pair = tidyValue(v, `${id} gives flow ${k}`, notes);
      if (pair) s.flows[k] = pair;
      else delete s.flows[k];
    }
    if (s.state === undefined || s.state === null) { delete s.state; continue; }
    if (!isObj(s.state)) { notes.push(`${id} gives its state as ${shown(s.state)}, which is not {"object": {"move": [start, end]}}: left out`); delete s.state; continue; }
    for (const [obj, moves] of Object.entries(s.state)) {
      if (moves === null) { delete s.state[obj]; continue; }
      if (!isObj(moves)) { notes.push(`${id} gives ${obj} as ${shown(moves)}, which is not {"move": [start, end]}: left out`); delete s.state[obj]; continue; }
      for (const [move, v] of Object.entries(moves)) {
        if (v === null) { delete moves[move]; continue; }
        const pair = tidyValue(v, `${id} gives ${obj} ${move}`, notes);
        if (pair) moves[move] = pair;
        else delete moves[move];
      }
    }
  }
  return notes;
}

function read(text: string | null): { board: Storyboard } | { why: string } {
  if (!text) return { why: "the file is missing" };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { why: "it is not valid JSON" }; }
  const before = isObj(raw) && Array.isArray(raw.faults) ? raw.faults.filter((f): f is string => typeof f === "string") : [];
  if (isObj(raw)) delete raw.faults;
  const faults = [...new Set([...before, ...tidy(raw)])];
  const said = boardSchema.safeParse(raw);
  if (said.success) return { board: faults.length ? { ...said.data, faults } : said.data };
  return { why: said.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

export function parseStoryboard(text: string | null): Storyboard | null {
  const r = read(text);
  return "board" in r ? r.board : null;
}

/** The storyboard of these shots only: them and the shot on each side of them, with the objects they show, for a run that
 *  corrects a few shots. Whole, it was read again about 14 times a film, at 12,000 tokens each (2026-12-28). */
export function boardFor(board: Storyboard, ids: readonly string[]): Storyboard {
  const at = new Set(board.shots.flatMap((x, i) => (ids.includes(x.id) ? [i - 1, i, i + 1] : [])));
  const shots = board.shots.filter((_, i) => at.has(i));
  const used = new Set(shots.flatMap((x) => [...x.parts.map((p) => p.split("/")[0]!), ...Object.keys(x.state ?? {})]));
  return { ...board, faults: undefined, objects: board.objects.filter((o) => used.has(o.name)), shots };
}

/** What storyboardProblems asks of a shot though its schema lets it be left out, so that it can say which is missing. */
const SHOT_ASKED = ["kind", "startState", "action", "endState"] as const;

/** The storyboard after its correction, with each field a shot must have that the correction deleted or broke put back from
 *  before it, and a note on each for the owner. Null when nothing is to put back. Only for the same shot of the same line.
 *  Reads both formats: Cutaway's, and a 2D film's (flat-board.ts). */
export function keepShotFields(before: string, after: string | null): string | null {
  const raw = (text: string | null): unknown => { try { return JSON.parse(text ?? ""); } catch { return null; } };
  const was = raw(before), now = raw(after);
  if (!isObj(was) || !isObj(now) || !Array.isArray(was.shots) || !Array.isArray(now.shots)) return null;
  const flat = now.form === "flat", fields: Record<string, z.ZodType> = flat ? FLAT_SHOT : shotSchema.shape;
  const must = Object.keys(fields).filter((k) => !fields[k]!.safeParse(undefined).success);
  const linesOf = (s: Record<string, unknown>) => JSON.stringify([s.line ?? s.lines].flat());
  const good = (k: string, v: unknown): boolean => fields[k]!.safeParse(v).success && (must.includes(k) || (v !== undefined && !blank(v)));
  const notes: string[] = [];
  for (const s of now.shots) {
    const old: unknown = isObj(s) && was.shots.find((o) => isObj(o) && o.id === s.id && linesOf(o) === linesOf(s));
    if (!isObj(s) || !isObj(old)) continue;
    const kind = good("kind", s.kind) ? s.kind : old.kind;
    const asked = flat ? ["action", "end"] : [...SHOT_ASKED, kind === "card" ? "card" : "place"];
    for (const k of [...asked, ...must]) {
      if (good(k, s[k]) || !good(k, old[k])) continue;
      s[k] = old[k];
      notes.push(`${String(s.id)} lost its ${k} in the correction: the one from before it was put back`);
    }
  }
  if (!notes.length) return null;
  return JSON.stringify({ ...now, faults: [...(Array.isArray(now.faults) ? now.faults : []), ...notes] }, null, 1);
}

/** A board written to the v2 rules: it gives a topic, or any shot gives a kind. An older board gets none of those rules. */
/** The processes that pass through an object or a place: those whose way names it, or one of its parts as name/part. */
export function processesThrough(board: { processes?: ReadonlyArray<{ name: string; through: readonly string[] }> }, name: string): Array<{ name: string; through: string[] }> {
  return (board.processes ?? []).filter((p) => p.through.some((t) => t === name || t.startsWith(`${name}/`))).map((p) => ({ name: p.name, through: [...p.through] }));
}

export function isNewBoard(board: Storyboard): boolean {
  return !!board.topic || board.shots.some((s) => !!s.kind);
}

type Move = ObjectSpec["moves"][number];
/** A move of the board, as "object/move". */
const keyOf = (o: string, m: string): string => `${o}/${m}`;
const split = (key: string): [string, string] => { const i = key.indexOf("/"); return [key.slice(0, i), key.slice(i + 1)]; };

/** Whether `m` names itself as what drives it, by its own name or as object/move. */
const followsItself = (o: ObjectSpec, m: Move): boolean => m.follows === m.name || m.follows === keyOf(o.name, m.name);

/** What drives `m`, as "object/move": one of its object's own moves (by name, or as object/move with its own object's
 *  name), or another listed object's. Null when nothing does, or when follows names itself or a move nobody has
 *  (blueprintNotes says so): such a move moves on its own. */
function drivenBy(board: Storyboard, o: ObjectSpec, m: Move): string | null {
  if (!m.follows || followsItself(o, m)) return null;
  if (o.moves.some((x) => x.name === m.follows)) return keyOf(o.name, m.follows);
  const [other, move] = m.follows.includes("/") ? split(m.follows) : ["", ""];
  return board.objects.some((x) => x.name === other && x.moves.some((y) => y.name === move)) ? keyOf(other, move) : null;
}

/** `key`'s chain of drives: the moves from it up to the one that leads it, which nothing drives. `back` is the move the
 *  chain came back to when it runs in a circle (then nothing leads it). Every rule on drives below walks this one chain. */
function chainOf(board: Storyboard, key: string): { path: string[]; back: string | null } {
  const path: string[] = [];
  let at: string | null = key;
  while (at !== null && !path.includes(at)) {
    path.push(at);
    const [on, name] = split(at);
    const o = board.objects.find((x) => x.name === on);
    const m = o?.moves.find((x) => x.name === name);
    at = o && m ? drivenBy(board, o, m) : null;
  }
  return { path, back: at };
}

/** The move that leads `key`'s chain; null when the chain runs in a circle. */
function leadOf(board: Storyboard, key: string): string | null {
  const { path, back } = chainOf(board, key);
  return back === null ? (path[path.length - 1] ?? null) : null;
}

/** The last move up `m`'s chain that is still in its own object: the one whose set() moves `m` too. */
function leader(board: Storyboard, o: ObjectSpec, m: Move): string {
  let at = m.name;
  for (const k of chainOf(board, keyOf(o.name, m.name)).path.slice(1)) {
    const [on, name] = split(k);
    if (on !== o.name) break;
    at = name;
  }
  return at;
}

/** A shot's [start, end] in words, and which way it goes (0: holds). Within 0.05 is holding, as the cut rule takes it. */
const way = ([a, b]: readonly [number, number]): number => (Math.abs(b - a) <= 0.05 ? 0 : Math.sign(b - a));
const said = (v: readonly [number, number]): string => (way(v) ? `goes ${v[0]} → ${v[1]}` : `holds at ${v[0]}`);

/** What is wrong with the objects' list: every part must be held by another, down to the ground. */
function objectProblems(objects: readonly ObjectSpec[], ready: readonly string[]): string[] {
  const out: string[] = [];
  const names = new Set<string>();
  for (const o of objects) {
    if (names.has(o.name)) out.push(`the object ${o.name} is listed twice`);
    if (ready.includes(o.name)) out.push(`the object ${o.name} has the name of a ready part the app already has, which is closed and cannot be opened: to show it opened up, keep your object and rename it (for example ${o.name}-open) and use that name in every shot's parts; to show it closed, delete your object and use the ready part`);
    else if (PERSON_NAME.test(o.name) || PERSON_WHAT.test(o.what)) out.push(`the object ${o.name} is a person: never build one; write "person" in the shot's parts and leave it out of objects`);
    names.add(o.name);
    const on = new Map(o.parts.map((p) => [p.name, p.on]));
    if (on.size !== o.parts.length) out.push(`${o.name} lists a part twice`);
    for (const p of o.parts) {
      let at = p.name;
      const seen = new Set<string>();
      while (at !== "ground" && on.has(at) && !seen.has(at)) { seen.add(at); at = on.get(at)!; }
      if (at !== "ground") out.push(seen.has(at) ? `${o.name}: ${p.name} never reaches the ground: the parts hold each other in a circle` : `${o.name}: ${p.name} is joined to "${at}", which is not one of its parts or "ground"`);
    }
    for (const m of o.moves) if (!on.has(m.part)) out.push(`${o.name}: the move ${m.name} is of "${m.part}", which is not one of its parts`);
  }
  return out;
}

/** `places`: the names a shot may use; when it is empty, names are not checked. A new board has no "plain". */
function shotV2Problems(s: Shot, places: readonly string[]): string[] {
  const out: string[] = [];
  if (!s.kind) out.push(`${s.id} has no kind: give one of ${SHOT_KINDS.join(", ")}`);
  if (s.kind === "card") {
    if (!s.card) out.push(`${s.id} is a card shot with no card`);
  } else if (!s.place || s.place === "plain") out.push(`${s.id} has no place: pick one from the list, or describe a new one in "place"`);
  else if (places.length && !places.includes(s.place)) out.push(`${s.id} is in "${s.place}", which is not a place: give one of ${places.join(", ")}`);
  if (s.steps?.length && (s.steps.length < 2 || s.steps.length > 3)) out.push(`${s.id} has ${s.steps.length} steps: give 2 or 3`);
  return out;
}

/** A shot in one line, for the owner. */
export function shotSummary(s: Shot): string {
  const label = s.kind ? KIND_LABEL[s.kind] : (s.type ?? "shot");
  if (s.kind === "card") return `${label} · ${s.card?.items.join(" → ") ?? s.shows}`;
  return `${label} · ${s.place ?? "plain"} · ${s.shows}${s.steps?.length ? `; ${s.steps.join(" → ")}` : ""}`;
}

/** `soft`: also the gaps of blueprintNotes, which a fix round is asked to close but which never fail a film. `places`: the
 *  names a shot may use; when it is empty, names are not checked. `placeParts`: "place/part" names a process may pass
 *  through. `keptPlaces`: the kept places among `places`, which the board's new place may name to have one reused. */
export function storyboardProblems(text: string | null, lineIds: readonly string[], parts: readonly string[], saved: readonly string[] = [], soft = true, places: readonly string[] = [], placeParts: readonly string[] = [], keptPlaces: readonly string[] = []): string[] {
  const say = (why: string) => `film/STORYBOARD.json: ${why}`;
  const r = read(text);
  if (!("board" in r)) return [say(r.why)];
  const { shots, objects, place: own } = r.board;
  const newBoard = isNewBoard(r.board);
  const out: string[] = objectProblems(objects, parts).map(say);
  const ownParts = own ? Object.keys(placeLayers(own)).map((p) => `${own.name}/${p}`) : [];
  if (own) {
    if (places.includes(own.name) && !keptPlaces.includes(own.name)) out.push(say(`place ${own.name} is already a ready place: use it in the shots, or give the new place its own name`));
    const all = [...own.mounts, ...own.covers, ...own.context];
    for (const p of new Set(all.filter((x, i) => all.indexOf(x) !== i))) out.push(say(`place ${own.name} names ${p} twice: give each part one role`));
    if (places.length && !places.includes(own.name)) places = [...places, own.name];
    placeParts = [...placeParts, ...ownParts];
  }
  // A new place left out by the reader: a shot standing in it hears why, not that the name is unknown.
  for (const f of r.board.faults ?? []) {
    const left = LEFT_OUT.exec(f)?.[1];
    if (!left || own || !shots.some((s) => s.place === left)) continue;
    out.push(say(f));
    if (places.length) places = [...places, left];
  }
  const fresh = objects.filter((o) => !saved.includes(o.name)).length;
  if (fresh > MAX_NEW_OBJECTS) out.push(say(`${fresh} objects to build; at most ${MAX_NEW_OBJECTS}: keep only what the story cannot be told without, and make small things parts of another object`));
  const known = new Set([...parts, ...ownParts, ...objects.flatMap((o) => [o.name, ...o.parts.map((p) => `${o.name}/${p.name}`)])]);
  const seen = new Set<string>();
  let at = 0;
  let sameFraming = 0;
  let prevFraming: string | undefined;
  for (const s of shots) {
    if (seen.has(s.id)) out.push(say(`the id ${s.id} is used twice`));
    seen.add(s.id);
    const n = lineIds.indexOf(s.line);
    if (n < 0) out.push(say(`${s.id} is for line ${s.line}, which lines.json does not have`));
    else if (n < at) out.push(say(`${s.id} is out of order: shots follow the lines' order`));
    else at = n;
    if (newBoard) out.push(...shotV2Problems(s, places).map(say));
    else if (!s.place) out.push(say(`${s.id} has no place`));
    for (const p of s.parts) {
      if (known.has(p)) continue;
      const whole = own && ownParts.includes(`${own.name}/${p}`) ? `: name the new place's part as ${own.name}/${p}` : "";
      out.push(say(`${s.id} uses the part "${p}", which is not in objects (or a ready part)${whole}`));
    }
    for (const field of ["startState", "action", "endState"] as const) {
      if (!s[field]?.trim()) out.push(say(`${s.id} is missing ${field}: describe how the frame starts, changes and ends so mute-first motion reads clearly`));
    }
    if (s.framing) {
      sameFraming = s.framing === prevFraming ? sameFraming + 1 : 1;
      prevFraming = s.framing;
      if (sameFraming === 3) out.push(say(`${s.id} repeats "${s.framing}" framing 3 times in a row: vary wide, medium and close-up angles`));
    } else {
      sameFraming = 0;
      prevFraming = undefined;
    }
  }
  // A view planned over and over is caught here, before any picture is drawn.
  const views = new Map<string, string[]>();
  for (const s of shots) if (s.on && !s.card) {
    const key = `${s.on} from the ${s.from ?? "front"}, ${s.framing ?? "medium"}`;
    views.set(key, [...(views.get(key) ?? []), s.id]);
    if (!s.parts.includes(s.on)) out.push(say(`${s.id} looks at "${s.on}", which is not in its parts`));
  }
  for (const [view, ids] of views) if (ids.length > 3) out.push(say(`${ids.join(", ")} all show ${view}: at most 3 shots share one view, so give the others another part, side or distance`));
  // Asked for in the fix round only: one side view short of the count never fails a film.
  const aimed = soft ? shots.filter((s) => s.on && !s.card) : [], turned = aimed.filter((s) => s.from && s.from !== "front").length;
  if (aimed.length >= 6 && turned < Math.floor(aimed.length / 4)) out.push(say(`${turned} of ${aimed.length} shots look from left, right or top: give at least ${Math.floor(aimed.length / 4)} shots the side that shows their part best, so the film is not all one view`));
  if (/(^|[-/])(back-wall|wall|floor|room|ground)$/.test(shots[0]?.on ?? "")) out.push(say(`${shots[0]!.id} looks at "${shots[0]!.on}": the first picture is close on the thing line 1 is about, never a wall, a floor or a room`));
  if (newBoard) out.push(...processProblems(r.board, known, parts, places, placeParts).map(say));
  if (newBoard && !objects.length && shots.some((s) => s.kind === "subject" || s.kind === "section")) out.push(say("no object is built for the subject shots: list the main subject in objects"));
  for (const id of lineIds) {
    const mine = shots.filter((s) => s.line === id).length;
    if (mine !== 1) out.push(say(mine ? `line ${id} has ${mine} shots: give each line one shot, a viewer cannot follow faster` : `line ${id} has no shot`));
  }
  if (soft) out.push(...blueprintNotes(r.board, saved).map(say));
  return out;
}

/** Broken names in the processes: what a process passes through, and a driver that names an object's move. With no place
 *  list, a name that starts with no object or ready part is not checked. */
function processProblems(board: Storyboard, known: ReadonlySet<string>, parts: readonly string[], places: readonly string[], placeParts: readonly string[]): string[] {
  const out: string[] = [];
  const objectNames = new Set(board.objects.map((o) => o.name));
  const placeNames = new Set(places.filter((p) => p !== "plain"));
  const first = (t: string) => t.split("/")[0]!;
  const knownWay = (t: string) => known.has(t) || placeNames.has(t) || placeParts.includes(t) || (!places.length && !objectNames.has(first(t)) && !parts.includes(first(t)));
  for (const p of board.processes ?? []) {
    for (const t of p.through) if (!knownWay(t)) out.push(`process ${p.name} passes through "${t}", which is not an object, an object's part, a ready part, a place or a place's part`);
    // A driver in words may begin with object/move ("cloud/updraft lifts the vapour; then gravity…"): only that first word is checked.
    const lead = p.driver?.trim().split(/\s/)[0]!.replace(/[,;:.]+$/, "");
    const o = lead?.includes("/") ? board.objects.find((x) => x.name === first(lead)) : undefined;
    if (o && !o.moves.some((m) => `${o.name}/${m.name}` === lead)) out.push(`process ${p.name} is driven by "${lead}", which is not a move of ${o.name}: name the move as object/move, or say the driver in words`);
  }
  const processNames = new Set((board.processes ?? []).map((p) => p.name));
  for (const s of board.shots) for (const k of Object.keys(s.flows ?? {})) if (!processNames.has(k)) out.push(`${s.id} gives a flow for "${k}", which is not a process`);
  return out;
}

const shows = (s: Shot, o: ObjectSpec) => s.parts.some((p) => p === o.name || p.startsWith(`${o.name}/`));

/** What the blueprint fields (at, follows, state, jump) leave unclear: a fix round is asked to close it, and what is left is
 *  shown to the owner, never a failed film. The spots and states are asked of v2 storyboards only (kept objects are built).
 *  A move another object drives needs no state of its own: the state of the move that leads its chain places it too. */
export function blueprintNotes(board: Storyboard, saved: readonly string[] = []): string[] {
  const out: string[] = [...(board.faults ?? [])];
  const circles = new Set<string>();
  for (const o of board.objects) {
    for (const m of o.moves) {
      if (!m.follows) continue;
      if (followsItself(o, m)) out.push(`${o.name}: ${m.name} follows itself`);
      else if (!drivenBy(board, o, m)) out.push(`${o.name}: ${m.name} follows "${m.follows}": give the name of one of its own moves, or object/move for a move of another listed object`);
    }
    for (const m of o.moves) {
      // A move whose chain of drives comes back to it: the chain is that loop.
      const { path: loop, back } = chainOf(board, keyOf(o.name, m.name));
      if (back !== keyOf(o.name, m.name)) continue;
      const id = [...loop].sort().join();
      if (circles.has(id)) continue;
      circles.add(id);
      // In the board's order of objects and moves, as written.
      const order = board.objects.flatMap((x) => x.moves.map((y) => keyOf(x.name, y.name)));
      loop.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const one = loop.every((k) => split(k)[0] === o.name);
      out.push(`${one ? `${o.name}: ${loop.map((k) => split(k)[1]).join(", ")}` : loop.join(", ")} drive each other in a circle: one of them must be moved by nothing else`);
    }
  }
  const value = (s: Shot, key: string) => { const [on, name] = split(key); return s.state?.[on]?.[name]; };
  /** The objects whose moves drive a move of an object the shot shows: a shot may give their state without showing them. */
  const drivers = (s: Shot): Set<string> => new Set(board.objects.filter((o) => shows(s, o)).flatMap((o) => o.moves.flatMap((m) => chainOf(board, keyOf(o.name, m.name)).path.slice(1).map((k) => split(k)[0]))));
  for (const s of board.shots) for (const [name, given] of Object.entries(s.state ?? {})) {
    const o = board.objects.find((x) => x.name === name);
    if (!o) { out.push(`${s.id} gives a state for ${name}, which is not in objects`); continue; }
    if (!shows(s, o) && !drivers(s).has(name)) out.push(`${s.id} gives a state for ${name}, which it does not show (its parts do not name it)`);
    for (const move of Object.keys(given)) {
      const m = o.moves.find((x) => x.name === move);
      const by = m && drivenBy(board, o, m);
      if (!m) out.push(`${s.id} gives a state for "${move}", which is not a move of ${name}`);
      else if (by && split(by)[0] === o.name) { if (leadOf(board, by)) out.push(`${s.id}: ${move} follows ${leader(board, o, m)}: give only ${leader(board, o, m)}'s state, which moves it too`); }
      else if (by && leadOf(board, by)) {
        // Another object drives it and the shot gives both: the driven move moves with its nearest given driver, the same way.
        const up = chainOf(board, keyOf(name, move)).path.slice(1).find((k) => value(s, k));
        const own = given[move], theirs = up ? value(s, up) : undefined;
        if (up && own && theirs && way(own) !== way(theirs)) out.push(`${s.id}: ${name} ${move} ${said(own)} while ${split(up).join(" ")}, which drives it, ${said(theirs)}: a driven move moves only with what drives it, the same way; give only ${split(up).join(" ")}'s state, or make them agree`);
      }
    }
  }
  if (board.place && !board.shots.some((s) => s.place === board.place!.name)) out.push(`the new place ${board.place.name} is described but no shot stands in it`);
  if (!isNewBoard(board)) return out;
  if (!board.topic) out.push("the storyboard gives no topic: write what the subject is, in a few words");
  for (const o of board.objects) if (!saved.includes(o.name)) for (const p of o.parts) if (p.on !== "ground" && !p.at) out.push(`${o.name}: ${p.name} is on ${p.on} but does not say where (at): give the spot on ${p.on} it is fixed to`);
  for (const o of board.objects) if (!saved.includes(o.name)) for (const p of o.parts) {
    const holder = p.held === "inside" ? o.parts.find((q) => q.name === p.on) : undefined;
    if (holder?.build && !HOLDERS.has(holder.build)) out.push(`${o.name}: ${p.name} is held inside ${holder.name}, whose build is ${holder.build}: give ${holder.name} a build that can hold it (shell, layered, hollow or solid), or hold ${p.name} another way`);
  }
  /** Where each flow was left: the process -> the shot and its end value. A flow is seen through a part or place it passes. */
  const flowLeft = new Map<string, { id: string; u: number }>();
  for (const s of board.shots) for (const [k, given] of Object.entries(s.flows ?? {})) {
    const p = board.processes?.find((x) => x.name === k);
    if (!p) continue;
    const seen = (t: string) => s.parts.includes(t) || s.parts.includes(t.split("/")[0]!) || t === s.place || (!!s.place && t.startsWith(`${s.place}/`));
    if (!p.through.some(seen)) out.push(`${s.id} has the flow ${k} but shows none of what it passes through (${p.through.join(", ")}) nor its place: add one to its parts`);
    const was = flowLeft.get(k);
    if (was && Math.abs(given[0] - was.u) > 0.05 && !s.jump) out.push(`${s.id} starts the flow ${k} at ${given[0]}, but ${was.id} left it at ${was.u}: start it there, or say in jump why time has passed`);
    flowLeft.set(k, { id: s.id, u: given[1] });
  }
  /** Where each move was left: "tank/fill" -> the shot and its end value. */
  const left = new Map<string, { id: string; u: number }>();
  /** A move's start against where the shot before left it. */
  const carries = (s: Shot, key: string, given: readonly [number, number]) => {
    const was = left.get(key);
    if (was && Math.abs(given[0] - was.u) > 0.05 && !s.jump) out.push(`${s.id} starts ${split(key).join(" ")} at ${given[0]}, but ${was.id} left it at ${was.u}: start it there, or say in jump why time has passed`);
  };
  for (const s of board.shots) {
    const placed = new Set<string>();
    for (const o of board.objects) {
      if (!shows(s, o)) continue;
      // The moves this shot must place: those nothing drives, and those another object drives (its lead's state places them
      // as well). A move driven inside its object moves with its leader's set().
      const first = o.moves.flatMap((m): Array<{ m: Move; lead: string | null }> => {
        const by = drivenBy(board, o, m);
        if (!by) return [{ m, lead: null }];
        if (split(by)[0] === o.name) return [];
        const lead = leadOf(board, by);
        return lead ? [{ m, lead }] : []; // a circle has its own note
      });
      const placedBy = (x: (typeof first)[number]) => value(s, keyOf(o.name, x.m.name)) ?? (x.lead ? value(s, x.lead) : undefined);
      for (const x of first) {
        const key = keyOf(o.name, x.m.name);
        const own = value(s, key);
        const was = left.get(key), leadWas = x.lead ? left.get(x.lead) : undefined;
        if (!placedBy(x) && was) out.push(`${s.id} shows ${o.name} but gives no state for ${x.m.name}, which ${was.id} left at ${was.u}`);
        else if (!placedBy(x) && x.lead && leadWas) out.push(`${s.id} shows ${o.name} but gives no state for ${x.m.name} or for ${split(x.lead).join(" ")}, which drives it: ${leadWas.id} left ${split(x.lead).join(" ")} at ${leadWas.u}`);
        if (own) {
          carries(s, key, own);
          placed.add(key);
          const d = Math.round(Math.abs(own[1] - own[0]) * 100) / 100; // 1 - 0.8 is 0.19999...: a change of 0.2 is 0.2
          if (d > 0 && d < 0.2 && !x.m.runs) out.push(`${s.id}: ${o.name} ${x.m.name} changes only ${d} (${own[0]} to ${own[1]}), too small to see: give it a change of 0.2 or more, or hold it still`);
          left.set(key, { id: s.id, u: own[1] });
        } else if (x.lead && value(s, x.lead)) left.delete(key); // placed by its lead from here on
      }
      const placedHere = first.some((x) => placedBy(x));
      const leftBefore = first.some((x) => left.has(keyOf(o.name, x.m.name)) || (x.lead && left.has(x.lead)));
      if (s.kind !== "card" && first.length && !placedHere && !leftBefore) out.push(`${s.id} shows ${o.name} but gives no state: give ${first.map((x) => (x.lead ? `${x.m.name} (or ${split(x.lead).join(" ")}, which drives it)` : x.m.name)).join(", ")} at the shot's start and end (0 is rest, 1 is done)`);
    }
    // A leading move given for an object the shot does not show (it drives one it does) carries on from shot to shot too.
    for (const [on, moves] of Object.entries(s.state ?? {})) for (const [name, given] of Object.entries(moves)) {
      const key = keyOf(on, name);
      const o = board.objects.find((x) => x.name === on);
      const m = o?.moves.find((x) => x.name === name);
      if (!o || !m || placed.has(key) || shows(s, o) || drivenBy(board, o, m)) continue;
      carries(s, key, given);
      left.set(key, { id: s.id, u: given[1] });
    }
  }
  return out;
}

const round = (t: number): number => Math.round(t * 100) / 100;

/** What a ladder film's pictures leave unseen of its turns (film/TURNS.json): each break and its fix must be seen on the real
 *  thing. For the fix round only, never a failed film. A line with no shot has its own problem in storyboardProblems. */
export function turnNotes(board: Storyboard, turns: Turns): string[] {
  const { shots } = board;
  const out: string[] = [];
  const at = (line: string | undefined) => shots.findIndex((s) => s.line === line);
  for (const t of turns.turns) {
    const from = at(t.line), to = at(t.fixLine);
    const broke = shots[from], fix = shots[to];
    if (!broke) continue;
    // A running move's pair is its speed, so one that slows down is a change too. The limit is blueprintNotes' own.
    const pairs = [...Object.values(broke.state ?? {}).flatMap((moves) => Object.values(moves)), ...Object.values(broke.flows ?? {})];
    if (broke.kind === "card") out.push(`${broke.id} shows the break (line ${t.line}) on a card: make it a 3D shot, with its place and state, where the real thing is seen going wrong`);
    else if (pairs.length && pairs.every(([a, b]) => round(Math.abs(b - a)) < 0.2)) out.push(`${broke.id} is where something breaks (line ${t.line}), but nothing in it changes: from where the shot before left it, give the move or flow that goes wrong, or what it does to the things round it, a change of 0.2 or more`);
    if (!fix) continue;
    if (fix.kind === "card") out.push(`${fix.id} shows the fix (line ${t.fixLine}) on a card: make it a 3D shot, with its place and state, where the real broken thing is seen put right`);
    for (const s of shots.slice(from + 1, to + 1)) if (s.jump) out.push(`${s.id} jumps between the break (${broke.id}) and its fix (${fix.id}), so the viewer may not see the broken thing put right: start each move where the shot before left it and drop the jump; or, where a part is swapped or the moment is played again, keep the jump and say in startState and shows what the viewer sees of it (the new part going in, or the same view set back to just before the break)`);
  }
  const last = shots.at(-1);
  if (last?.kind === "card") out.push(`${last.id} ends the film on a card: end on the real thing working, in a 3D shot with its place and state; a number or comparison goes in its headline or labels`);
  return out;
}

/** Each shot's still, in the shots' order. A line runs from its start to the next line's start (the last to `dur`);
 * the shots of one line split that evenly. */
export function shotTimes(shots: readonly Shot[], starts: Record<string, number>, dur: number, at: number = STILL_AT): number[] {
  const begins = Object.values(starts).sort((a, b) => a - b);
  return shots.map((s) => {
    const from = starts[s.line] ?? 0;
    const to = begins.find((t) => t > from) ?? dur;
    const mine = shots.filter((x) => x.line === s.line);
    const each = (to - from) / mine.length;
    return round(from + each * (mine.indexOf(s) + at));
  });
}

/** How long each shot lasts by the voice alone, and the longest headline or label that can be read in that time
 * (readcheck.mjs: characters / 15 + 1.5 s, spaces not counted). */
export function textLimits(shots: readonly Shot[], durations: Record<string, number>): { id: string; seconds: number; maxChars: number }[] {
  return shots.map((s) => {
    const seconds = (durations[s.line] ?? 0) / shots.filter((x) => x.line === s.line).length;
    return { id: s.id, seconds: round(seconds), maxChars: Math.max(0, Math.floor((seconds - 1.5) * 15)) };
  });
}

/** The page's measured faults movement is held to: the jumps at its cuts (not where the storyboard says time has passed, nor of
 *  an object still running then) and what is wrong at a moving shot's start or middle (stage.js, framing.js judgeMoving). The
 *  framing of a shot's end is the stills' to judge: movement starts away from the approved pose. */
export function motionMeasured(faults: readonly string[], shots: readonly Shot[], objects: readonly ObjectSpec[]): string[] {
  return faults.filter((f) => /^SHOT s\d{2}: (at the start of the shot |in the middle of the shot |as it moves, |the opening is calm: )/.test(f) || (f.includes(": at the cut from ") && !shots.find((x) => f.startsWith(`SHOT ${x.id}:`) && (x.jump || startsAgain(shots, x.id))) && !runsThroughCut(f, shots, objects)));
}

/** A page's cut fault (stage.js "SHOT s03: at the cut from s02, wheel jumps ...") about an object that was still running (a
 *  wheel spinning) when the shot before ended: its spinning parts are somewhere else every frame, so that is no jump.
 *  shortcut: the whole object is let through then; name the jumping part in the fault if that hides real jumps. */
export function runsThroughCut(fault: string, shots: readonly Shot[], objects: readonly ObjectSpec[]): boolean {
  const [, before, name] = /^SHOT s\d{2}: at the cut from (s\d{2}), (\S+) jumps/.exec(fault) ?? [];
  const o = objects.find((x) => x.name === name);
  return !!o && o.moves.some((m) => m.runs && (shots.find((x) => x.id === before)?.state?.[o.name]?.[m.name]?.[1] ?? 0) > 0);
}
