import path from "node:path";
import { lstat } from "node:fs/promises";
import { KnownFailure } from "@/server/core/paid-call";
import { layObjectPage } from "./anything-renderer";
import { OBJECT_NAME } from "./model-file";
import type { ObjectSpec } from "./storyboard";

/** Three views, then three frames of each move (object-page.html reads the times so). */
export const objectTimes = (spec: ObjectSpec): number[] => Array.from({ length: 3 + 3 * spec.moves.length }, (_, i) => i);

/** One object drawn alone by the app's page: its pictures and the faults the page measured. */
export async function drawObject(a: { filmDir: string; dir: string; spec: ObjectSpec; cutawayAo?: boolean; draw: (dir: string, times: number[]) => Promise<{ files: string[]; lines: string[] }> }): Promise<{ files: string[]; faults: string[] }> {
  if (!OBJECT_NAME.test(a.spec.name)) throw new KnownFailure("The object name is not allowed.");
  const file = `objects/${a.spec.name}.js`;
  if (!(await lstat(path.join(a.filmDir, file)).catch(() => null))) throw new KnownFailure(`Write film/${file} first.`);
  await layObjectPage(a.dir, a.filmDir, a.spec, a.cutawayAo);
  const times = objectTimes(a.spec);
  const got = await a.draw(a.dir, times);
  if (got.files.length < times.length) throw new KnownFailure("The object's pictures were not all made.");
  return { files: got.files, faults: [...new Set(got.lines.flatMap((l) => /OBJECT [a-z0-9-]+: .*/.exec(l)?.[0] ?? []))] };
}
