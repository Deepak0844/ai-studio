import { z } from "zod";
import { OBJECT_NAME } from "./model-file";

// What each spoken line of a 3D film shows, written before anything is drawn (film/STORYBOARD.json), and the checks code
// can make on it. The time rule here is the page's (starter-cutaway/layout.js shotAt): keep the two the same.

export const MOVES = ["push-in", "pull-out", "orbit", "follow", "flow", "grow", "cut-open", "highlight", "fade", "zoom-through", "none"] as const;
export const FRAMINGS = ["wide", "medium", "close-up", "macro", "cutaway-close"] as const;
/** At most one stills job (24 frames). */
const MAX_SHOTS = 24;
/** The still is this far through its shot: every move has ended (0.85) and holds. */
const STILL_AT = 0.9;
/** Objects one film may build. Each costs a build and a check, and one that fails stops the film. */
export const MAX_NEW_OBJECTS = 2;
/** An object named or described as a person: people are ready made, a shape-built one looks wrong. */
const PERSON_NAME = /(^|-)(person|people|driver|passenger|man|woman|child|boy|girl|human|rider|pilot)$/;
const PERSON_WHAT = /ready person|people kit/i;

/** What a storyboard is about. Set on a v2 storyboard only: the v2 rules below apply when it is there. */
export const TOPIC_KINDS = ["machine", "system", "body", "money"] as const;
export const SHOT_KINDS = ["subject", "section", "place", "card"] as const;
export const PLACES = ["home", "street", "village", "city", "datacentre", "space", "underwater", "beach", "rooftop", "kitchen", "bathroom", "plain"] as const;
export const CARD_LAYOUTS = ["steps", "compare", "number", "graph", "example"] as const;
const KIND_LABEL = { subject: "3D subject", section: "3D cross-section", place: "3D place", card: "card" } as const;

const words = z.string().trim().min(1).max(2000); // only stops a runaway file: the AI is not told a length
const name = z.string().regex(OBJECT_NAME);
const side = z.number().positive().max(10_000);
/** One object the app builds in code: what a viewer must recognise, what its parts are joined to, and how it moves. */
export const objectSchema = z.object({
  name, what: words, size: z.tuple([side, side, side]), free: z.boolean().optional(),
  parts: z.array(z.object({ name, on: name, shape: words, color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() })).min(1).max(30),
  moves: z.array(z.object({ name, part: name, how: z.enum(["turn", "slide", "unfold", "grow", "glow"]), direction: z.string().trim().min(1).max(300).optional(), what: z.string().max(2000) })).max(8).default([]),
});
const shotSchema = z.object({
  id: z.string().regex(/^s\d{2}$/), line: words, type: z.enum(["cutaway", "build-up", "journey", "people", "card"]).optional(),
  kind: z.enum(SHOT_KINDS).optional(),
  people: z.boolean().optional(),
  steps: z.array(words).max(10).optional(), // 2 or 3: checked in code, which can say so
  card: z.object({ layout: z.enum(CARD_LAYOUTS), items: z.array(z.string().trim().min(1).max(60)).min(1).max(6) }).optional(),
  framing: z.enum(FRAMINGS).optional(),
  place: words.optional(), shows: words, // v2: one of PLACES, and none on a card
  startState: z.string().trim().max(2000).optional(),
  action: z.string().trim().max(2000).optional(),
  endState: z.string().trim().max(2000).optional(),
  effect: z.string().trim().max(500).optional(),
  moves: z.array(z.enum(MOVES)).min(1).max(6), causes: words,
  parts: z.array(words).max(20),
  headline: z.string().max(100), labels: z.array(words).max(3), learns: words,
});
const boardSchema = z.object({ topic: z.enum(TOPIC_KINDS).optional(), world: z.object({ who: words, start: words, end: words, places: words }), objects: z.array(objectSchema).max(12).default([]), shots: z.array(shotSchema).min(1).max(MAX_SHOTS) });
export type ObjectSpec = z.infer<typeof objectSchema>;
export type Shot = z.infer<typeof shotSchema>;
export type Storyboard = z.infer<typeof boardSchema>;

function read(text: string | null): { board: Storyboard } | { why: string } {
  if (!text) return { why: "the file is missing" };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { why: "it is not valid JSON" }; }
  const said = boardSchema.safeParse(raw);
  if (said.success) return { board: said.data };
  return { why: said.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

export function parseStoryboard(text: string | null): Storyboard | null {
  const r = read(text);
  return "board" in r ? r.board : null;
}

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

function shotV2Problems(s: Shot): string[] {
  const out: string[] = [];
  if (!s.kind) out.push(`${s.id} has no kind: give one of ${SHOT_KINDS.join(", ")}`);
  if (s.kind === "card") {
    if (!s.card) out.push(`${s.id} is a card shot with no card`);
  } else if (!s.place) out.push(`${s.id} has no place`);
  else if (!(PLACES as readonly string[]).includes(s.place)) out.push(`${s.id} is in "${s.place}", which is not a place: give one of ${PLACES.join(", ")}`);
  if (s.steps?.length && (s.steps.length < 2 || s.steps.length > 3)) out.push(`${s.id} has ${s.steps.length} steps: give 2 or 3`);
  return out;
}

/** A shot in one line, for the owner. */
export function shotSummary(s: Shot): string {
  const label = s.kind ? KIND_LABEL[s.kind] : (s.type ?? "shot");
  if (s.kind === "card") return `${label} · ${s.card?.items.join(" → ") ?? s.shows}`;
  return `${label} · ${s.place ?? "plain"} · ${s.shows}${s.steps?.length ? `; ${s.steps.join(" → ")}` : ""}`;
}

export function storyboardProblems(text: string | null, lineIds: readonly string[], parts: readonly string[], saved: readonly string[] = []): string[] {
  const say = (why: string) => `film/STORYBOARD.json: ${why}`;
  const r = read(text);
  if (!("board" in r)) return [say(r.why)];
  const { shots, objects, topic } = r.board;
  const out: string[] = objectProblems(objects, parts).map(say);
  const fresh = objects.filter((o) => !saved.includes(o.name)).length;
  if (fresh > MAX_NEW_OBJECTS) out.push(say(`${fresh} objects to build; at most ${MAX_NEW_OBJECTS}: keep only what the story cannot be told without, and make small things parts of another object`));
  const known = new Set([...parts, ...objects.map((o) => o.name)]);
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
    if (topic) out.push(...shotV2Problems(s).map(say));
    else if (!s.place) out.push(say(`${s.id} has no place`));
    for (const p of s.parts) if (!known.has(p)) out.push(say(`${s.id} uses the part "${p}", which is not in objects (or a ready part)`));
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
  if (topic && !objects.length && shots.some((s) => s.kind === "subject" || s.kind === "section")) out.push(say("no object is built for the subject shots: list the main subject in objects"));
  for (const id of lineIds) {
    const mine = shots.filter((s) => s.line === id).length;
    if (mine !== 1) out.push(say(mine ? `line ${id} has ${mine} shots: give each line one shot, a viewer cannot follow faster` : `line ${id} has no shot`));
  }
  return out;
}

const round = (t: number): number => Math.round(t * 100) / 100;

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
