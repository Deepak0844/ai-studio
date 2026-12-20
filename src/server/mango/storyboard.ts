import { z } from "zod";

// What each spoken line of a 3D film shows, written before anything is drawn (film/STORYBOARD.json), and the checks code
// can make on it. The time rule here is the page's (starter-cutaway/layout.js shotAt): keep the two the same.

export const MOVES = ["push-in", "pull-out", "orbit", "follow", "flow", "grow", "cut-open", "highlight", "fade", "zoom-through", "none"] as const;
/** At most one stills job (24 frames). */
const MAX_SHOTS = 24;
/** The still is this far through its shot: every move has ended (0.85) and holds. */
const STILL_AT = 0.9;

const words = z.string().trim().min(1).max(300);
const shotSchema = z.object({
  id: z.string().regex(/^s\d{2}$/), line: words, type: z.enum(["cutaway", "build-up", "journey", "people", "card"]),
  place: words, shows: words, moves: z.array(z.enum(MOVES)).min(1).max(6), causes: words,
  parts: z.array(words).max(20), newParts: z.array(words).max(20),
  headline: z.string().max(100), labels: z.array(words).max(3), learns: words,
});
const boardSchema = z.object({ world: z.object({ who: words, start: words, end: words, places: words }), shots: z.array(shotSchema).min(1).max(MAX_SHOTS) });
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

export function storyboardProblems(text: string | null, lineIds: readonly string[], parts: readonly string[]): string[] {
  const say = (why: string) => `film/STORYBOARD.json: ${why}`;
  const r = read(text);
  if (!("board" in r)) return [say(r.why)];
  const { shots } = r.board;
  const out: string[] = [];
  const known = new Set([...parts, ...shots.flatMap((s) => s.newParts)]);
  const seen = new Set<string>();
  let at = 0;
  for (const s of shots) {
    if (seen.has(s.id)) out.push(say(`the id ${s.id} is used twice`));
    seen.add(s.id);
    const n = lineIds.indexOf(s.line);
    if (n < 0) out.push(say(`${s.id} is for line ${s.line}, which lines.json does not have`));
    else if (n < at) out.push(say(`${s.id} is out of order: shots follow the lines' order`));
    else at = n;
    for (const p of s.parts) if (!known.has(p)) out.push(say(`${s.id} uses the part "${p}", which is not in parts/index.json; list it in newParts if it is to be built`));
  }
  for (const id of lineIds) if (!shots.some((s) => s.line === id)) out.push(say(`line ${id} has no shot`));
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
