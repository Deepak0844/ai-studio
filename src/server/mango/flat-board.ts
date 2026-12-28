import { z } from "zod";
import type { ScriptShape } from "@/server/core/film-form";
import type { Turns } from "./ladder";
import type { FilmLine } from "./voice";

// The storyboard of a 2D film (film/STORYBOARD.json with "form": "flat"): who and what comes back, and what each picture
// shows, in words any drawn look can follow. Pure helpers. The Cutaway 3D storyboard (storyboard.ts) is another format: sizes,
// parts and cameras mean nothing on a whiteboard, so neither reader accepts the other's file.

export const FLAT_KINDS = ["scene", "diagram", "chart", "text"] as const;
export const FLAT_FRAMINGS = ["wide", "medium", "close-up"] as const;
/** The app draws at most 24 pictures in one job, and the owner looks at every one. */
export const FLAT_MAX_SHOTS = 24;
/** A 2D film can have 60 lines, so a shot may hold a few that happen in one picture. */
export const FLAT_MAX_LINES = 3;
const MAX_CAST = 6;
/** Where in a shot its picture is taken when the drawing did not say. */
const PICTURE_AT = 0.9;

/** The picture rules, given word for word to the AI that writes the storyboard, to its check and to the fix. */
export const FLAT_RULES = `- One shot is one clear idea in one place, seen from its start to its end, and something visibly changes on the way: what does it, to what, and what is different after.
- Whoever or whatever is in the cast looks the same in every shot: same shape, same colours, same one thing to know it by.
- The next shot starts where the last one ended, unless its jump says why time or place has changed.
- Cause and effect are both seen. A result is never only written as text, and a number is drawn as something a viewer can compare.
- Every shot can really be drawn in this look (ref/style/STYLE.md): its materials, its colours, how it moves, what it never does.
- Never the same framing three times in a row.
- Words on screen are few: a headline or a label names what is seen, it never explains instead of the picture.
- Never bend the real world to make a picture easier.`;

const SHAPE_RULES: Partial<Record<ScriptShape, string>> = {
  ladder: `This film is a ladder of problems and fixes (film/TURNS.json: "line" is where something breaks, "fixLine" where it is put right, "nameLine" where the part is only named):
- Each break is seen happening on the real thing, in a shot of its own, never as a card of words.
- Its fix starts from that same broken picture and puts it right in front of the viewer, in the next shot, with no jump between them.
- What was fixed stays fixed in every later shot. The first shot already shows something going wrong, or, where film/TURNS.json has a "start", that home thing already at work as the machine, and the last shows the real thing working.`,
  riddle: `This film is a riddle (film/RIDDLE.json: "reveal" is the answer's line):
- No shot before the answer's line shows, writes, colours or hints the answer outright. The clue shots make the viewer look closer.
- The answer's line starts a shot of its own, and that shot shows the answer large and at once, then why it is so.`,
  story: `This film is a children's story (film/STORY.json):
- The main character is the first of the cast. The problem is seen in the first shot, before any word explains it.
- Each shot shows what the character does and feels ("feeling"): face, body and hands, big enough for a small child to read.
- Nothing scary: no threat shown close, no sharp dark faces, no one hurt.
- The last shot shows the moral happening, not only its words.`,
  tale: `This film is a told story in one genre (film/STORY.json; the genre's own rules are in input/brief.md):
- The main character is the first of the cast. The first shot is the story's strongest moment.
- Each shot has one "feeling", shown by faces, light and what the frame leaves out; the genre's rules decide how the shots build and how the last one lands.
- No gore, no self-harm shown, no sexual content, no real person's likeness, no mocking of a religion or a group. What frightens is suggested, never shown wounded.`,
};
/** What a script type's pictures are held to beside FLAT_RULES; empty for an explainer. */
export const flatShapeRules = (shape?: ScriptShape): string => SHAPE_RULES[shape ?? "explain"] ?? "";

// Words the AI may give as a list are joined: a storyboard is not lost over that.
const words = z.preprocess((v) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v.join(", ") : v), z.string().trim().min(1).max(2000));
const castSchema = z.object({ name: z.string().trim().min(1).max(60), what: words, colors: words.optional(), keeps: words.optional() });
const shotSchema = z.object({
  id: z.string().regex(/^s\d{2}$/), lines: z.array(z.string().trim().min(1).max(40)).min(1).max(60), shows: words,
  kind: z.enum(FLAT_KINDS).optional(), framing: z.enum(FLAT_FRAMINGS).optional(),
  where: words.optional(), start: words.optional(), action: words.optional(), end: words.optional(), why: words.optional(),
  cast: z.array(z.string().trim().min(1).max(60)).default([]),
  /** The one spoken word the shot's action lands on. */
  word: z.string().trim().regex(/^[\p{L}\p{M}\p{N}'’-]{1,40}$/u).optional(),
  /** A story's shot: what it makes the viewer feel. */
  feeling: words.optional(),
  /** Why this shot does not start where the last one ended. */
  jump: words.optional(),
  headline: z.string().trim().max(200).default(""), labels: z.array(z.string().trim().min(1).max(200)).default([]), learns: words.optional(),
});
/** A 2D shot's fields, for what a correction may not take out of it (storyboard.ts keepShotFields). */
export const FLAT_SHOT: Record<string, z.ZodType> = shotSchema.shape;
const boardSchema = z.object({ form: z.literal("flat"), faults: z.array(z.string()).optional(), topic: words.optional(), cast: z.array(castSchema).default([]), shots: z.array(shotSchema).min(1).max(120) });
export type FlatBoard = z.infer<typeof boardSchema>;
export type FlatShot = z.infer<typeof shotSchema>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 60) ?? String(v);
const blank = (v: unknown): boolean => v === null || (typeof v === "string" && !v.trim());
const fold = (s: string): string => s.normalize("NFC").toLowerCase();

/** Drops every optional field of `o` its schema refuses, with a note; one written but empty is only not given. */
function tidy(o: Record<string, unknown>, shape: Record<string, z.ZodType>, where: string, notes: string[]): void {
  for (const [key, field] of Object.entries(shape)) {
    if (o[key] === undefined || !field.safeParse(undefined).success || (!blank(o[key]) && field.safeParse(o[key]).success)) continue;
    if (!blank(o[key])) notes.push(`${where} ${key} is ${shown(o[key])}, which cannot be read: left out`);
    delete o[key];
  }
}

function read(text: string | null): { board: FlatBoard } | { why: string } {
  if (!text) return { why: "the file is missing" };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { why: "it is not valid JSON" }; }
  if (!isObj(raw)) return { why: 'it is not {"form": "flat", "cast": [...], "shots": [...]}' };
  const notes = Array.isArray(raw.faults) ? raw.faults.filter((f): f is string => typeof f === "string") : [];
  delete raw.faults;
  if (raw.cast === null) delete raw.cast;
  for (const c of Array.isArray(raw.cast) ? raw.cast : []) if (isObj(c)) tidy(c, castSchema.shape, String(c.name), notes);
  for (const s of Array.isArray(raw.shots) ? raw.shots : []) {
    if (!isObj(s)) continue;
    if (typeof s.lines === "string") s.lines = [s.lines];
    if (Array.isArray(s.labels)) s.labels = s.labels.filter((l) => !blank(l)).slice(0, 3);
    tidy(s, shotSchema.shape, String(s.id), notes);
  }
  const said = boardSchema.safeParse(raw);
  if (!said.success) return { why: said.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  const board = said.data;
  const known = new Map(board.cast.map((c) => [fold(c.name), c.name]));
  for (const s of board.shots) s.cast = s.cast.flatMap((n) => {
    const name = known.get(fold(n));
    if (!name) notes.push(`${s.id} names ${n}, who is not in the cast: add them there or leave them out`);
    return name ? [name] : [];
  });
  const faults = [...new Set(notes)];
  return { board: faults.length ? { ...board, faults } : board };
}

export function parseFlatBoard(text: string | null): FlatBoard | null {
  const r = read(text);
  return "board" in r ? r.board : null;
}

/** The words of a text, so that "ice" is not found in "nice". */
const tokens = (s: string): string => ` ${fold(s).replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()} `;

/** What makes a storyboard unusable: the film stops on any of these left after its fix. Empty = it can be drawn. */
export function flatProblems(text: string | null, lineIds: readonly string[], o: { riddle?: { reveal: string; answer: string } | null } = {}): string[] {
  const r = read(text);
  if ("why" in r) return [`film/STORYBOARD.json cannot be read: ${r.why}.`];
  const { shots } = r.board, out: string[] = [];
  if (shots.length > FLAT_MAX_SHOTS) out.push(`film/STORYBOARD.json has ${shots.length} shots: at most ${FLAT_MAX_SHOTS}. Put lines that happen in the same picture in one shot.`);
  for (const id of new Set(shots.map((s) => s.id).filter((id, i, all) => all.indexOf(id) !== i))) out.push(`film/STORYBOARD.json: two shots are called ${id}.`);
  const all = shots.flatMap((s) => s.lines);
  for (const s of shots) {
    if (s.lines.length > FLAT_MAX_LINES) out.push(`film/STORYBOARD.json: ${s.id} holds ${s.lines.length} lines: at most ${FLAT_MAX_LINES}.`);
    for (const l of s.lines) if (!lineIds.includes(l)) out.push(`film/STORYBOARD.json: ${s.id} names line ${l}, which is not in film/lines.json.`);
  }
  for (const l of lineIds) {
    const n = all.filter((x) => x === l).length;
    if (!n) out.push(`film/STORYBOARD.json: line ${l} has no shot.`);
    else if (n > 1) out.push(`film/STORYBOARD.json: line ${l} is in ${n} shots: each line belongs to one shot.`);
  }
  if (!out.length && all.some((l, i) => l !== lineIds[i])) out.push("film/STORYBOARD.json: the shots' lines are not in the order of film/lines.json.");
  const at = o.riddle ? lineIds.indexOf(o.riddle.reveal) : -1;
  if (o.riddle && at >= 0) for (const s of shots) {
    const first = lineIds.indexOf(s.lines[0]!);
    if (first < 0 || first >= at) continue;
    if (s.lines.includes(o.riddle.reveal)) out.push(`film/STORYBOARD.json: ${s.id} holds the answer line ${o.riddle.reveal} with a line before it: the answer starts a shot of its own.`);
    if ([s.headline, ...s.labels].some((t) => tokens(t).includes(tokens(o.riddle!.answer)))) out.push(`film/STORYBOARD.json: ${s.id} writes the answer ("${o.riddle.answer}") before line ${o.riddle.reveal} says it: take it off the screen.`);
  }
  return out;
}

/** What the one fix round is also told: never a failed film. */
export function flatNotes(board: FlatBoard, lines: readonly FilmLine[], o: { shape?: ScriptShape; turns?: Turns | null } = {}): string[] {
  const { shots } = board, out = [...(board.faults ?? [])];
  const said = new Map(lines.map((l) => [l.id, `${l.text} ${l.say ?? ""}`]));
  if (board.cast.length > MAX_CAST) out.push(`the cast has ${board.cast.length} names: keep the ${MAX_CAST} that come back most, and describe the rest in their shots`);
  if ((o.shape === "story" || o.shape === "tale") && !board.cast.length) out.push("the cast is empty: a story's main character is its first entry");
  shots.forEach((s, i) => {
    if (!s.action || !s.end) out.push(`${s.id} does not say what changes: give its action and its end`);
    if (s.framing && s.framing === shots[i - 1]?.framing && s.framing === shots[i - 2]?.framing) out.push(`${s.id} is the third ${s.framing} shot in a row: change the distance`);
    if (s.word && !tokens(s.lines.map((l) => said.get(l) ?? "").join(" ")).includes(tokens(s.word))) out.push(`${s.id}'s word "${s.word}" is not said in its lines: give the spoken word its action lands on`);
  });
  const of = (line?: string) => shots.findIndex((s) => line !== undefined && s.lines.includes(line));
  for (const t of o.shape === "ladder" ? (o.turns?.turns ?? []) : []) {
    const from = of(t.line), to = of(t.fixLine), broke = shots[from], fix = shots[to];
    if (broke?.kind === "text") out.push(`${broke.id} shows the break (line ${t.line}) as words: draw the real thing going wrong`);
    if (fix?.kind === "text") out.push(`${fix.id} shows the fix (line ${t.fixLine}) as words: draw the broken thing being put right`);
    if (broke && broke === fix) out.push(`${broke.id} holds the break (line ${t.line}) and its fix (line ${t.fixLine}): give each its own shot, so both are seen`);
    for (const s of broke && fix ? shots.slice(from + 1, to + 1) : []) if (s.jump) out.push(`${s.id} jumps between the break (${broke!.id}) and its fix (${fix!.id}): start it from the broken picture`);
  }
  if (o.shape === "ladder" && shots.at(-1)?.kind === "text") out.push(`${shots.at(-1)!.id} ends the film on words: end on the real thing working`);
  return out;
}

const round = (t: number): number => Math.round(t * 100) / 100;

/** When each line starts: from the page's own events, or, when it does not give every line, the voice laid end to end. */
export function flatLineStarts(events: unknown, order: readonly string[], durations: Record<string, number>): { starts: Record<string, number>; given: boolean } {
  const ev = isObj(events) && Array.isArray(events.ev) ? events.ev.filter(isObj) : [];
  const starts: Record<string, number> = {};
  for (const e of ev) if (e.type === "line" && typeof e.id === "string" && typeof e.t === "number" && e.t >= 0 && order.includes(e.id)) starts[e.id] ??= e.t;
  if (order.every((id) => starts[id] !== undefined)) return { starts, given: true };
  let t = 0;
  return { starts: Object.fromEntries(order.map((id) => { const at = round(t); t += durations[id] ?? 0; return [id, at]; })), given: false };
}

/** The moment of each shot's picture, in the shots' order, and what the page or film/FRAMES.json got wrong, by shot. The
 *  drawing picks the moment, as some looks draw themselves stroke by stroke; the app only holds it to the shot's own lines. */
export function flatTimes(board: FlatBoard, frames: unknown, starts: Record<string, number>, dur: number): { times: number[]; faults: string[] } {
  const faults: string[] = [];
  const times = board.shots.map((s, i) => {
    const from = starts[s.lines[0]!] ?? 0, to = starts[board.shots[i + 1]?.lines[0] ?? ""] ?? dur;
    const t = isObj(frames) ? frames[s.id] : undefined;
    if (typeof t === "number" && t >= from && t < to) return round(t);
    faults.push(typeof t === "number" ? `SHOT ${s.id}: film/FRAMES.json gives ${round(t)} s, which is outside this shot's lines (${round(from)} to ${round(to)} s)` : `SHOT ${s.id}: film/FRAMES.json gives no time for this shot`);
    return round(from + (to - from) * PICTURE_AT);
  });
  return { times, faults };
}

/** flatTimes from what the page says of itself. A page that does not give every line's start cannot say where a shot's lines
 *  are, so the drawing's own moments are kept when they run in order inside the film, and the page is reported. */
export function flatPictures(board: FlatBoard, frames: unknown, events: unknown, durations: Record<string, number>): { times: number[]; faults: string[] } {
  const dur = isObj(events) && typeof events.dur === "number" ? events.dur : 0;
  const { starts, given } = flatLineStarts(events, board.shots.flatMap((s) => s.lines), durations);
  const got = flatTimes(board, frames, starts, dur);
  if (given) return got;
  const own = board.shots.map((s) => (isObj(frames) ? frames[s.id] : undefined));
  const usable = own.every((t, i): t is number => typeof t === "number" && t >= 0 && t < dur && (i === 0 || t > (own[i - 1] as number)));
  return { times: usable ? (own as number[]).map(round) : got.times, faults: [`SHOT ${board.shots[0]!.id}: window.EV does not give {type: "line", id, t} for the start of every line of film/lines.json: add them`, ...(usable ? [] : got.faults)] };
}

/** How long each shot lasts by the voice, and the longest text that can be read in it (readcheck.mjs: characters / 15 + 1.5 s). */
export function flatLimits(board: FlatBoard, durations: Record<string, number>): { id: string; lines: string[]; seconds: number; maxChars: number }[] {
  return board.shots.map((s) => {
    const seconds = round(s.lines.reduce((n, l) => n + (durations[l] ?? 0), 0));
    return { id: s.id, lines: s.lines, seconds, maxChars: Math.max(0, Math.floor((seconds - 1.5) * 15)) };
  });
}
