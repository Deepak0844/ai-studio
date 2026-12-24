import path from "node:path";
import { copyFile, lstat, mkdir, rm } from "node:fs/promises";
import { KnownFailure } from "@/server/core/paid-call";
import { layObjectPage } from "./anything-renderer";
import { OBJECT_NAME } from "./model-file";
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

/** The most pictures one drawing job takes (jobs.ts: a "stills" job's times). */
const JOB_PICTURES = 24;
/** Three views, three frames of each move, then one picture from each camera of each shot view, as many as the job has room
 *  for (object-page.html reads the times so). The page measures every view whether or not its picture fits. */
export const objectTimes = (spec: ObjectSpec, views: readonly ObjectView[] = []): number[] => {
  const base = 3 + 3 * spec.moves.length, looks = views.reduce((n, v) => n + v.from.length, 0);
  return Array.from({ length: base + Math.min(looks, Math.max(0, JOB_PICTURES - base)) }, (_, i) => i);
};

/** One object drawn alone by the app's page: its pictures and the faults the page measured. */
export async function drawObject(a: { filmDir: string; dir: string; spec: ObjectSpec; views?: ObjectView[]; cutawayAo?: boolean; draw: (dir: string, times: number[]) => Promise<{ files: string[]; lines: string[] }> }): Promise<{ files: string[]; faults: string[] }> {
  if (!OBJECT_NAME.test(a.spec.name)) throw new KnownFailure("The object name is not allowed.");
  const file = `objects/${a.spec.name}.js`;
  if (!(await lstat(path.join(a.filmDir, file)).catch(() => null))) throw new KnownFailure(`Write film/${file} first.`);
  await layObjectPage(a.dir, a.filmDir, a.views?.length ? Object.assign({}, a.spec, { views: a.views }) : a.spec, a.cutawayAo);
  const times = objectTimes(a.spec, a.views);
  // One job takes at most JOB_PICTURES; an object with more (many moves) is drawn in several, and each job starts from an
  // empty stills folder, so the pictures of all but the last are kept aside first.
  const files: string[] = [], lines: string[] = [];
  const kept = path.join(a.dir, "kept");
  if (times.length > JOB_PICTURES) {
    await rm(kept, { recursive: true, force: true });
    await mkdir(kept, { recursive: true });
  }
  for (let from = 0; from < times.length; from += JOB_PICTURES) {
    const batch = times.slice(from, from + JOB_PICTURES);
    const got = await a.draw(a.dir, batch);
    if (got.files.length < batch.length) throw new KnownFailure("The object's pictures were not all made.");
    lines.push(...got.lines);
    if (times.length <= JOB_PICTURES) files.push(...got.files);
    else for (const f of got.files) {
      const to = path.join(kept, path.basename(f));
      await copyFile(f, to);
      files.push(to);
    }
  }
  return { files, faults: [...new Set(lines.flatMap((l) => /OBJECT [a-z0-9-]+: .*/.exec(l)?.[0] ?? []))] };
}
