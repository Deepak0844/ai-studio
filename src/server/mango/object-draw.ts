import path from "node:path";
import { lstat } from "node:fs/promises";
import { KnownFailure } from "@/server/core/paid-call";
import { layObjectPage } from "./anything-renderer";
import { OBJECT_NAME } from "./model-file";
import { readEntry } from "./place-draw";
import type { ObjectSpec } from "./storyboard";

/** One shot that names parts of the object, seen the way its ready place's camera looks (from: unit directions from the
 *  object towards the camera, one for each side of the place), with the object's moves at the shot's end. */
export type ObjectView = { id: string; place: string; parts: string[]; from: number[][]; state: Record<string, number> };
type PlaceCamera = { pos: number[]; look: number[] };
type PlaceInfo = { ready?: boolean; camera?: PlaceCamera; sides?: Record<string, { camera: PlaceCamera }> };
type ViewShot = { id: string; kind?: string; place?: string; parts: readonly string[]; state?: Record<string, Record<string, readonly [number, number]>> };

const towards = ({ pos, look }: PlaceCamera): number[] => {
  const d = pos.map((v, i) => v - (look[i] ?? 0)), n = Math.hypot(...d) || 1;
  return d.map((v) => Math.round((v / n) * 1000) / 1000 || 0);
};

/** The shots that name a part of this object ("caliper/piston") and stand in a ready place whose camera is known: the app's
 *  object page looks at the object from there, so a part those shots must show is checked before any still is drawn. */
export function objectViews(board: { shots: readonly ViewShot[] }, name: string, places: Record<string, PlaceInfo>): ObjectView[] {
  const out: ObjectView[] = [];
  for (const s of board.shots) {
    const parts = s.parts.filter((p) => p.startsWith(`${name}/`)).map((p) => p.slice(name.length + 1));
    const place = s.place ? places[s.place] : undefined;
    if (s.kind === "card" || !parts.length || !place?.ready || !place.camera) continue;
    const cams = place.sides ? Object.values(place.sides).map((x) => x.camera) : [place.camera];
    const state = Object.fromEntries(Object.entries(s.state?.[name] ?? {}).map(([move, [, end]]) => [move, end]));
    out.push({ id: s.id, place: s.place!, parts, from: cams.map(towards), state });
  }
  return out;
}

/** The places a film's shots may stand in: the ready ones and the film's own new place, once film/places/<own>.json reads. */
export async function filmPlaces(filmDir: string, own: string | undefined, ready: Record<string, PlaceInfo>): Promise<Record<string, PlaceInfo>> {
  if (!own || !OBJECT_NAME.test(own)) return ready;
  const said = await readEntry(filmDir, own);
  return "entry" in said ? { ...ready, [own]: { ...said.entry, ready: true } } : ready;
}

/** The most pictures one drawing job takes (jobs.ts), and the most close pictures that stay large on one sheet. */
const MAX_PICTURES = 32, MAX_CLOSE = 12;
/** Three views, three frames of each move, the first, middle and last step of one that acts out a run, then one close picture from each camera of each shot view (object-page.html reads
 *  the times so). When they do not all fit, those that show a part no picture before them shows come first: skybridge film
 *  398c78d4 had 8 moves and so no close picture at all, and its cup was drawn wrong four times by an AI that could not see
 *  it. The page measures every view whether or not its picture fits. */
const ownPictures = (spec: ObjectSpec): number => 3 + 3 * spec.moves.length + (spec.acts ? 3 : 0);
export const objectTimes = (spec: ObjectSpec, views: readonly ObjectView[] = []): number[] => {
  const base = ownPictures(spec), shown = new Set<string>();
  const looks = views.flatMap((v) => v.from.map(() => v.parts)).map((parts, i) => {
    const fresh = parts.some((p) => !shown.has(p));
    for (const p of parts) shown.add(p);
    return { t: base + i, fresh };
  });
  const close = [...looks.filter((l) => l.fresh), ...looks.filter((l) => !l.fresh)].slice(0, Math.min(MAX_CLOSE, MAX_PICTURES - base));
  return [...Array.from({ length: base }, (_, i) => i), ...close.map((l) => l.t).sort((a, b) => a - b)];
};

/** One object drawn alone by the app's page: its pictures, the faults the page measured, and where its parts are as built. */
export async function drawObject(a: { filmDir: string; dir: string; spec: ObjectSpec; views?: ObjectView[]; cutawayAo?: boolean; draw: (dir: string, times: number[]) => Promise<{ files: string[]; lines: string[] }> }): Promise<{ files: string[]; close: string[]; faults: string[]; built: string[] }> {
  if (!OBJECT_NAME.test(a.spec.name)) throw new KnownFailure("The object name is not allowed.");
  const file = `objects/${a.spec.name}.js`;
  if (!(await lstat(path.join(a.filmDir, file)).catch(() => null))) throw new KnownFailure(`Write film/${file} first.`);
  await layObjectPage(a.dir, a.filmDir, a.views?.length ? Object.assign({}, a.spec, { views: a.views }) : a.spec, a.cutawayAo);
  const times = objectTimes(a.spec, a.views);
  const { files, lines } = await a.draw(a.dir, times);
  if (files.length < times.length) throw new KnownFailure("The object's pictures were not all made.");
  const own = ownPictures(a.spec);
  const said = [...new Set(lines.flatMap((l) => /OBJECT [a-z0-9-]+: .*/.exec(l)?.[0] ?? []))], card = `OBJECT ${a.spec.name}: built `;
  return { files: files.slice(0, own), close: files.slice(own), faults: said.filter((l) => !l.startsWith(card)), built: said.flatMap((l) => (l.startsWith(card) ? l.slice(card.length).split("; ") : [])) };
}
