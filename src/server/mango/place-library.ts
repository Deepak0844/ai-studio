import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OBJECT_NAME } from "./model-file";
import { readRegularText } from "./object-library";
import { placeSpecSchema, type PlaceSpec } from "./storyboard";

// Places the app built for a film, that passed their check and whose film's pictures the owner kept:
// `<root>/places-kept/<name>/` holds place.js and meta.json ({ spec, entry }). Later films stand in them without paying to
// build them. The ready places of the Cutaway kit are the built-in ones; a kept place never takes a built-in name.
const MAX_CODE = 1024 * 1024;
const MAX_META = 64 * 1024;
/** shortcut: the newest only; search by name when the library outgrows a prompt. */
const MAX_KEPT_PLACES = 20;
const INDEX = path.resolve("engine-kit/anything-3d/starter-cutaway/places/index.json");

const n = z.number().finite();
const vec3 = z.tuple([n, n, n]);
const view = z.object({ pos: vec3, look: vec3 });
/** film/places/<name>.json, as a ready place's entry in places/index.json (the app adds "for" and "ready"). */
export const placeEntrySchema = z.object({
  stand: vec3, camera: view, about: z.string().trim().min(1).max(4000),
  anchors: z.record(z.string(), vec3).default({}),
  layers: z.record(z.string(), z.enum(["mount", "cover", "context"])),
  sides: z.record(z.string(), z.object({ camera: view })).optional(),
  /** Where each process the place carries runs, in its own frame like the anchors (app/places.js place.path). */
  paths: z.record(z.string(), z.array(vec3).min(2).max(64)).optional(),
});
export type PlaceEntry = z.infer<typeof placeEntrySchema>;
/** at: when it was kept (ms), 0 for a built-in. A built-in has no subject size: size is a placeholder. */
export type SavedPlace = PlaceSpec & { builtIn?: true; at: number };

const dirOf = (root: string, name: string): string => path.join(root, "places-kept", name);
const metaSchema = z.object({ spec: placeSpecSchema, entry: placeEntrySchema });

async function builtIns(): Promise<SavedPlace[]> {
  const index = JSON.parse(await readFile(INDEX, "utf8")) as Record<string, { ready?: boolean; for?: string; about?: string; layers?: Record<string, string>; anchors?: Record<string, unknown> }>;
  return Object.entries(index).filter(([, e]) => e.ready).map(([name, e]) => {
    const role = (r: string) => Object.entries(e.layers ?? {}).filter(([, x]) => x === r).map(([p]) => p);
    return { name, about: e.for ?? e.about ?? "", mounts: role("mount"), covers: role("cover"), context: role("context"), anchors: Object.keys(e.anchors ?? {}), size: [1, 1, 1], builtIn: true, at: 0 };
  });
}

async function metaIn(dir: string): Promise<z.infer<typeof metaSchema> | null> {
  try {
    const raw = await readRegularText(path.join(dir, "meta.json"), MAX_META);
    if (!raw) return null;
    const said = metaSchema.safeParse(JSON.parse(raw));
    return said.success ? said.data : null;
  } catch {
    return null;
  }
}

/** The kept places, newest first (at most MAX_KEPT_PLACES), then the built-in ones. */
export async function savedPlaces(root: string): Promise<SavedPlace[]> {
  const names = (await readdir(path.join(root, "places-kept")).catch(() => [])).filter((x) => OBJECT_NAME.test(x));
  const kept = await Promise.all(names.map(async (x) => {
    const [meta, st] = await Promise.all([metaIn(dirOf(root, x)), stat(path.join(dirOf(root, x), "meta.json")).catch(() => null)]);
    return meta && st ? { ...meta.spec, at: st.mtimeMs } : null;
  }));
  const newest = kept.filter((p): p is SavedPlace => p !== null).sort((a, b) => b.at - a.at).slice(0, MAX_KEPT_PLACES);
  return [...newest, ...(await builtIns())];
}

/** Saves the film's place `spec` (film places/<name>.js and .json). A different place under a taken or built-in name gets the
 *  name with -2, -3 ...; the same code under its name is saved once. Returns the name it is kept under, or null when the
 *  film has no readable code or entry for it. */
export async function savePlace(root: string, filmDir: string, spec: PlaceSpec): Promise<string | null> {
  if (!OBJECT_NAME.test(spec.name)) return null;
  const code = await readRegularText(path.join(filmDir, "places", `${spec.name}.js`), MAX_CODE);
  const rawEntry = await readRegularText(path.join(filmDir, "places", `${spec.name}.json`), MAX_META);
  if (code === null || rawEntry === null) return null;
  let entry: PlaceEntry;
  try {
    const said = placeEntrySchema.safeParse(JSON.parse(rawEntry));
    if (!said.success) return null;
    entry = said.data;
  } catch {
    return null;
  }
  const taken = new Set((await builtIns()).map((p) => p.name));
  for (let i = 1; i < 50; i++) {
    const name = i === 1 ? spec.name : `${spec.name.slice(0, 27)}-${i}`;
    if (!OBJECT_NAME.test(name) || taken.has(name)) continue;
    const dir = dirOf(root, name);
    const has = await readRegularText(path.join(dir, "place.js"), MAX_CODE);
    if (has === code) return name;
    if (has !== null) continue;
    await mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `meta.json.${randomUUID().slice(0, 8)}.tmp`);
    try {
      await writeFile(path.join(dir, "place.js"), code, { flag: "wx" });
      await writeFile(tmp, JSON.stringify({ spec: { ...spec, name }, entry }), "utf8");
      await rename(tmp, path.join(dir, "meta.json"));
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => undefined);
      await rm(path.join(dir, "place.js"), { force: true }).catch(() => undefined);
      throw err;
    }
    return name;
  }
  return null;
}

/** Puts a kept place into the film folder `filmDir` as places/<name>.js and .json, never over a file there; returns it, or
 *  null (no such kept place, a built-in one, or the film already has the files). */
export async function copySavedPlace(root: string, name: string, filmDir: string): Promise<{ spec: PlaceSpec; entry: PlaceEntry } | null> {
  if (!OBJECT_NAME.test(name)) return null;
  const meta = await metaIn(dirOf(root, name));
  const code = meta && (await readRegularText(path.join(dirOf(root, name), "place.js"), MAX_CODE));
  if (!meta || code === null || code === undefined) return null;
  const to = path.join(filmDir, "places");
  for (const ext of ["js", "json"]) if (await lstat(path.join(to, `${name}.${ext}`)).catch(() => null)) return null;
  await mkdir(to, { recursive: true });
  await writeFile(path.join(to, `${name}.js`), code, { flag: "wx" });
  await writeFile(path.join(to, `${name}.json`), JSON.stringify(meta.entry), { flag: "wx" });
  return meta;
}

/** A kept place serves the storyboard's new place only when it has every mount, cover and anchor asked for. */
export function placeFits(kept: Pick<PlaceSpec, "mounts" | "covers" | "anchors">, wanted: Pick<PlaceSpec, "mounts" | "covers" | "anchors">): boolean {
  const has = (have: readonly string[], want: readonly string[]) => want.every((x) => have.includes(x));
  return has(kept.mounts, wanted.mounts) && has(kept.covers, wanted.covers) && has(kept.anchors, wanted.anchors);
}
