import path from "node:path";
import { lstat } from "node:fs/promises";
import { KnownFailure } from "@/server/core/paid-call";
import { layPlacePage } from "./anything-renderer";
import { OBJECT_NAME } from "./model-file";
import { readRegularText } from "./object-library";
import { placeEntrySchema, type PlaceEntry } from "./place-library";
import type { PlaceSpec } from "./storyboard";

type Camera = PlaceEntry["camera"];
/** A page line the place check wrote: "PLACE name: ..." or "PLACE name (view v): ...". */
const PLACE_LINE = /PLACE [a-z0-9-]+(?: \(view [^)]+\))?: .*/;

/** The cameras a new place is drawn from: its own, then each side's (a wall seen from both faces). */
export function placeViews(entry: PlaceEntry): Array<{ id: string; camera: Camera }> {
  return [{ id: "camera", camera: entry.camera }, ...Object.entries(entry.sides ?? {}).map(([id, s]) => ({ id, camera: s.camera }))];
}

/** film/places/<name>.json read, or what is wrong with it, said as the place check says a fault. */
export async function readEntry(filmDir: string, name: string): Promise<{ entry: PlaceEntry } | { fault: string }> {
  const say = (why: string) => ({ fault: `PLACE ${name}: film/places/${name}.json cannot be read: ${why}` });
  const text = await readRegularText(path.join(filmDir, "places", `${name}.json`), 64 * 1024);
  if (text === null) return say("it is missing");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return say("it is not valid JSON"); }
  const said = placeEntrySchema.safeParse(raw);
  return said.success ? { entry: said.data } : say(said.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
}

/** One new place drawn alone by the app's page, with a box the size of the subject at its stand point: one picture a view,
 *  and the faults the page measured. An entry that cannot be read is a fault, and nothing is drawn. */
export async function drawPlace(a: { filmDir: string; dir: string; spec: PlaceSpec; cutawayAo?: boolean; draw: (dir: string, times: number[]) => Promise<{ files: string[]; lines: string[] }> }): Promise<{ files: string[]; faults: string[] }> {
  if (!OBJECT_NAME.test(a.spec.name)) throw new KnownFailure("The place name is not allowed.");
  const file = `places/${a.spec.name}.js`;
  if (!(await lstat(path.join(a.filmDir, file)).catch(() => null))) throw new KnownFailure(`Write film/${file} first.`);
  const read = await readEntry(a.filmDir, a.spec.name);
  if ("fault" in read) return { files: [], faults: [read.fault] };
  const views = placeViews(read.entry);
  await layPlacePage(a.dir, a.filmDir, a.spec, read.entry, views, a.cutawayAo);
  const times = views.map((_, i) => i);
  const got = await a.draw(a.dir, times);
  if (got.files.length < times.length) throw new KnownFailure("The place's pictures were not all made.");
  return { files: got.files, faults: [...new Set(got.lines.flatMap((l) => PLACE_LINE.exec(l)?.[0] ?? []))] };
}
