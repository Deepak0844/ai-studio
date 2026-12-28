import { cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { KnownFailure } from "@/server/core/paid-call";
import { parseAlgo } from "./algo";
import { flatData, type FlatData } from "./algo-flat";
import { parseRun } from "./algo-run";
import { parseLines } from "./voice";

const PAGE = path.resolve("engine-kit/algo/flat");
const CAPTIONS = path.resolve("engine-kit/anything-3d/starter-real/captions.js");

/** The film's own data for the 2D page, from its folder: the sheet, the real run, the lines and how long each is spoken. */
export async function readFlat(filmDir: string): Promise<FlatData> {
  const read = (f: string) => readFile(path.join(filmDir, f), "utf8");
  const algo = parseAlgo(await read("ALGO.json")), run = parseRun(await read("RUN.json"));
  if (!algo.ok || !run.ok) throw new KnownFailure(algo.ok ? "film/RUN.json is not there or cannot be read." : algo.problem);
  return flatData({ algo: algo.value, run: run.run, lines: parseLines(await read("lines.json")), durations: JSON.parse(await read("voice/dur.json")) as Record<string, number> });
}

/** Writes the app's page and its app/ folder anew: nothing of an earlier try, or of the AI's, is in them. */
export async function layFlat(filmDir: string, hideCaptions = false): Promise<void> {
  const app = path.join(filmDir, "app"), page = path.join(filmDir, "index.html");
  await rm(app, { recursive: true, force: true }); // a link in the way is removed, never written through
  await rm(page, { recursive: true, force: true });
  await cp(path.join(PAGE, "index.html"), page);
  await cp(path.join(PAGE, "flat.js"), path.join(app, "flat.js"));
  await cp(CAPTIONS, path.join(app, "captions.js"));
  if (hideCaptions) await writeFile(path.join(app, "captions-config.json"), JSON.stringify({ hidden: true }));
  await writeFile(path.join(app, "algo2d.json"), JSON.stringify(await readFlat(filmDir)));
}
