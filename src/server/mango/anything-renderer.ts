import { createHash } from "node:crypto";
import { copyFile, cp, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { KnownFailure } from "@/server/core/paid-call";
import type { StageContext } from "@/server/core/stage-handler";
import type { ContainerRunner } from "@/server/providers/renderer/container-runner";
import { copyRegular, openRegular } from "@/server/storage/regular-file";
import { LINE_ID } from "./blender-jobs";
import { OBJECT_NAME } from "./model-file";
import { filmDirOf } from "./film-folder";
import type { MangoRequest } from "./jobs";
import { type Algo, parseAlgo } from "./algo";
import { stepsOf } from "./algo-board";
import { type AlgoRun, type AlgoStep, parseRun } from "./algo-run";
import { parseTurns } from "./ladder";
import { placeEntrySchema, type PlaceEntry } from "./place-library";
import { parseStoryboard, changes, strangers, processesThrough, type PlaceSpec, type Shot, type Storyboard } from "./storyboard";
import { MAX_ASSET_BYTES } from "./sync";
import { mangoRenderer, type Drawn, type Helper } from "./renderer";
import { layFlat } from "./algo-flat-lay";
import { spokenCaptions } from "./spoken-captions";
import { boardScales, buildScale, filmScales, type BoardScales } from "./scale";

// A free-form 3D film's drawer: the AI's own web page, drawn as every Mango film is, with the app's captions code and models
// (for a free drawing, the hero) put beside it and its captions made from the line starts the page gives.
// SECURITY CONTROL: app/ is written anew before every job, over whatever is there, and what the page says about itself
// (events.json) is checked before anything uses it.

const STARTER = path.resolve("engine-kit/anything-3d/starter");
const OPEN = path.resolve("engine-kit/anything-3d");
const REAL = path.join(OPEN, "starter-real");
export const REAL_PEOPLE = ["woman1", "woman2", "man1", "man2"];
/** The kit and guide of each version. 3 is the free drawing: the AI writes the whole page, only the captions code is put beside it.
 * Kits 1 and 2 are frozen: films made with them keep their look when redrawn or fixed. */
export type KitVersion = 1 | 2 | 3;
/** The Cutaway kit files every storyboard film gets in film/app/. */
export const CUTAWAY_KIT: readonly string[] = ["algo.js", "kit.js", "layout.js", "stage.js", "moves.js", "framing.js", "cards.js", "machine.js", "effects.js", "place-view.js", "reveal.js", "builds.js", "board.js", "paths.js", "soft.js", "flow-check.js", "scale.js", "scale-check.js", "shape.js", "noise.js", "paint.js", "blob.js", "screen.js", "looks.js", "shot.js"];
export const kitDirs = (version: KitVersion, real = false): { kit: string; guide: string } =>
  version === 3 ? { kit: path.join(OPEN, "kit"), guide: path.join(OPEN, real ? "GUIDE-real.md" : "GUIDE-free.md") } : version === 1 ? { kit: path.join(OPEN, "kit-v1"), guide: path.join(OPEN, "GUIDE-v1.md") } : { kit: path.join(OPEN, "kit"), guide: path.join(OPEN, "GUIDE.md") };
/** A film's kit version: a language version follows its main film; a film saved before versions existed is kit 1. */
export const kitVersionOf = (state: { kit?: 2 | 3 }, main: { kit?: 2 | 3 } | null): KitVersion => (main ?? state).kit ?? 1;
const LIBRARY = path.resolve("engine-kit/cartoon-world");
const MANGO = path.resolve("engine-kit/mango-world");
const PEOPLE = ["hero", "worker", "farmer", "grandmother", "shopkeeper", "child"];
const MAX_FILE = 512 * 1024;
const pageSchema = z.object({ dur: z.number().finite().positive().max(600), ev: z.array(z.record(z.string(), z.unknown())).max(2000), labels: z.record(z.string(), z.unknown()).optional() });
const LABEL_ID = /^[a-z0-9_-]{1,40}$/;

type Drawer = Pick<ReturnType<typeof mangoRenderer>, "run" | "finish">;

/** `pictures` off: the page is opened only to be read, so it neither measures its shots nor draws them (stage.js, kit.js). */
const renderConfig = (ao: boolean, pictures = true): string => `export default { ao: ${ao}${pictures ? "" : ", checks: false, draw: false"} };\n`;

/** Writes app/ anew beside the page. The AI's reading copy is made by the same code (seedsFor), so the two never differ. */
export async function lay(filmDir: string, version: KitVersion, real = false, cutaway = false, codeOnly = false, hideCaptions = false, cutawayAo = false): Promise<void> {
  const KIT = kitDirs(version).kit;
  const app = path.join(filmDir, "app");
  await rm(app, { recursive: true, force: true }); // a link in the way is removed, never written through
  await cp(path.join(STARTER, "captions.js"), path.join(app, "captions.js"));
  if (!codeOnly && hideCaptions) await writeFile(path.join(app, "captions-config.json"), JSON.stringify({ hidden: true }));
  if (real) {
    await cp(path.join(REAL, "people.js"), path.join(app, "people.js"));
    await cp(path.join(REAL, "captions.js"), path.join(app, "captions.js")); // over the usual one: these looks caption low
    if (!codeOnly) await cp(path.join(REAL, "room.hdr"), path.join(app, "room.hdr"));
    for (const f of ["look.js", "world.js", "flight.js", "card.js"]) await cp(path.join(REAL, f), path.join(app, f)); // materials, the open world, the camera, flat cards
    if (!codeOnly) for (const who of REAL_PEOPLE) await cp(path.join(REAL, "models", `${who}.glb`), path.join(app, "models", `${who}.glb`));
    return;
  }
  if (version === 3) {
    // The one thing a free drawing is given to draw with: the kit people, so no person is built from loose shapes.
    for (const f of ["hero.js", "limb.js"]) await cp(path.join(OPEN, "starter-free", f), path.join(app, f));
    if (!codeOnly) for (const who of PEOPLE) await cp(path.join(LIBRARY, "models", `person-${who}.glb`), path.join(app, "models", `person-${who}.glb`));
    if (cutaway) {
      await cp(path.join(REAL, "captions.js"), path.join(app, "captions.js")); // captions low: its labels stay above them
      for (const f of CUTAWAY_KIT) await cp(path.join(OPEN, "starter-cutaway", f), path.join(app, f));
      await cp(path.join(REAL, "card.js"), path.join(app, "card.js"));
      await writeFile(path.join(app, "render-config.js"), renderConfig(cutawayAo));
      const parts = path.join(OPEN, "parts");
      await cp(parts, path.join(app, "parts"), { recursive: true, filter: (from) => from === parts || from.endsWith(".js") || path.basename(from) === "index.json" });
      // An algorithm film alone gets its boy: his code, his model and its licence.
      if ((await lstat(path.join(filmDir, "ALGO.json")).catch(() => null))?.isFile()) {
        await cp(path.join(OPEN, "starter-cutaway", "coder.js"), path.join(app, "coder.js"));
        if (!codeOnly) await cp(path.join(OPEN, "starter-cutaway", "people"), path.join(app, "people"), { recursive: true });
      }
      await layPlaces(filmDir, app, codeOnly);
      await layBoard(filmDir, app);
    }
    return;
  }
  await cp(path.join(KIT, "real.js"), path.join(app, "real.js"));
  await cp(path.join(KIT, "sets.js"), path.join(app, "sets.js"));
  if (version === 2) for (const f of ["parts.js", "action.js", "labels.js"]) await cp(path.join(KIT, f), path.join(app, f));
  await cp(path.join(KIT, "assets"), path.join(app, "kit", "assets"), { recursive: true });
  await cp(path.join(LIBRARY, "models"), path.join(app, "models"), { recursive: true });
  await cp(path.join(LIBRARY, "catalog.json"), path.join(app, "catalog.json"));
}

type VoiceWords = Record<string, Array<{ word: string; startS: number; endS?: number }>>;
export type PageBoard = {
  processes: Array<{ name: string; through: string[] }>;
  shots: Record<string, { line: string; place?: string; flows?: Record<string, [number, number]>; word?: string; jump?: boolean; into?: string; on?: string; from?: string; framing?: string; hide?: string[]; changes?: { part: string; on?: string }[]; hook?: boolean }>;
  words: Record<string, Array<{ word: string; startS: number }>> | null;
  /** The size each object, place and shot is built at (scale.ts), and each object's largest real side in metres. */
  scales: BoardScales;
  /** An algorithm film only: the steps its code really took, and the code a card shows (algo.js draws them). */
  algo?: { start: AlgoRun["start"]; fast: AlgoStep[]; plain: AlgoStep[]; unit: string; code: Algo["code"]; /** The steps each shot shows: what the storyboard says stands above the shot's own file. */ runs: Record<string, NonNullable<Shot["run"]>>; /** a shot shows the film's boy (coder.js) */ hero?: true };
};

/** What the film page checks against (app/board.js): each process's way, each shot's line, place, flows, word, planned view, what belongs to other shots and whether
 *  it says time has passed, the voice's word times, and the build scales. Nothing else of the storyboard goes to the page.
 *  `opensOn`: the line a ladder film's first failure is on, or line 1 where a home thing is put to work; a first shot on it is the film's hook.
 *  `loops`: the script runs back into line 1, so the last shot ends on the first frame's view where the two share a place. */
export function pageBoard(board: Storyboard | null, words: VoiceWords | null, opensOn?: string, algo?: { run: AlgoRun; unit: string; code: Algo["code"] } | null, loops = false): PageBoard {
  const hide = (board?.shots ?? []).map((s) => strangers(board!, s));
  const changed = (board?.shots ?? []).map((s) => changes(board!, s));
  return {
    processes: (board?.processes ?? []).map((p) => ({ name: p.name, through: [...p.through] })),
    shots: Object.fromEntries((board?.shots ?? []).map((s, i) => [s.id, {
      line: s.line, ...(s.place && { place: s.place }), ...(s.flows && { flows: s.flows }), ...(s.word && { word: s.word }), ...(s.jump && { jump: true }), ...(s.into && { into: s.into }), ...(s.on && { on: s.on }), ...(s.from && { from: s.from }), ...(s.framing && { framing: s.framing }), ...(hide[i]!.length && { hide: hide[i] }), ...(changed[i]!.length && { changes: changed[i] }), ...(i === 0 && s.line === opensOn && { hook: true }), ...(loops && i > 0 && i === board!.shots.length - 1 && s.place && s.place === board!.shots[0]!.place && { loop: true }),
    }])),
    words: words ? Object.fromEntries(Object.entries(words).map(([line, list]) => [line, list.map((w) => ({ word: w.word, startS: w.startS }))])) : null,
    scales: boardScales(board),
    ...(algo && { algo: { start: algo.run.start, fast: algo.run.fast.steps, plain: algo.run.plain.steps, unit: algo.unit, code: algo.code, runs: Object.fromEntries((board?.shots ?? []).flatMap((s) => { const r = stepsOf(board!, s, algo.run); return r ? [[s.id, r]] : []; })), ...(board?.shots.some((s) => s.people) && { hero: true as const }) } }),
  };
}

const wordsSchema = z.record(z.string(), z.array(z.object({ word: z.string(), startS: z.number(), endS: z.number().optional() })));

/** An algorithm film's run and what its sheet says of it; null for any other film. */
async function ranFilm(filmDir: string): Promise<{ run: AlgoRun; unit: string; code: Algo["code"] } | null> {
  const read = async (name: string) => { const file = path.join(filmDir, name); return (await lstat(file).catch(() => null))?.isFile() ? ((await readText(file)) ?? "") : null; };
  const [sheet, saved] = [await read("ALGO.json"), await read("RUN.json")];
  const said = sheet !== null && saved !== null ? parseAlgo(sheet) : null, ran = said?.ok ? parseRun(saved!) : null;
  return said?.ok && ran?.ok ? { run: ran.run, unit: said.value.unit, code: said.value.code } : null;
}

/** app/board.js for this film: its storyboard and voice; a test voice's even word times are left out (voice/placeholder). */
async function layBoard(filmDir: string, app: string): Promise<void> {
  const isFile = async (p: string) => !!(await lstat(p).catch(() => null))?.isFile();
  const file = path.join(filmDir, "STORYBOARD.json"), voice = path.join(filmDir, "voice");
  const board = (await isFile(file)) ? parseStoryboard(await readText(file)) : null;
  let words: VoiceWords | null = null;
  if ((await isFile(path.join(voice, "words.json"))) && !(await isFile(path.join(voice, "placeholder")))) {
    try { words = wordsSchema.safeParse(JSON.parse((await readText(path.join(voice, "words.json"))) ?? "")).data ?? null; } catch { words = null; }
  }
  const turns = (await isFile(path.join(filmDir, "TURNS.json"))) ? parseTurns((await readText(path.join(filmDir, "TURNS.json"))) ?? "") : null;
  const opensOn = turns?.ok ? (turns.value.start ? board?.shots[0]?.line : turns.value.turns[0]?.line) : undefined;
  const algo = await ranFilm(filmDir);
  await writeFile(path.join(app, "board.js"), `export default ${JSON.stringify(pageBoard(board, words, opensOn, algo, !!turns?.ok && !turns.value.start && !turns.value.next))};\n`);
}

/** The library places this film's storyboard names, for places.js; a storyboard written before names none of them. */
async function layPlaces(filmDir: string, app: string, codeOnly: boolean): Promise<void> {
  const to = path.join(app, "places");
  await mkdir(to, { recursive: true });
  await cp(path.join(OPEN, "starter-cutaway", "places.js"), path.join(app, "places.js"));
  for (const f of ["models.js", "surfaces.js"]) await cp(path.join(MANGO, "kit", f), path.join(to, f));
  const index: Record<string, unknown> = await placesIndex();
  const file = path.join(filmDir, "STORYBOARD.json");
  const board = (await lstat(file).catch(() => null))?.isFile() ? parseStoryboard(await readText(file)) : null;
  const wanted = [...new Set([...(board?.shots.map((s) => s.place) ?? []), board?.place?.name])].filter((p): p is string => !!p);
  // The film's own places (a new one it asked for, or a kept one brought in): ready places like the kit's, never in place of one.
  const own = new Map<string, string>();
  for (const n of wanted.filter((x) => OBJECT_NAME.test(x) && !Object.hasOwn(index, x))) {
    const code = path.join(filmDir, "places", `${n}.js`), json = path.join(filmDir, "places", `${n}.json`);
    if (!(await lstat(code).catch(() => null))?.isFile() || !(await lstat(json).catch(() => null))?.isFile()) continue;
    let said;
    try { said = placeEntrySchema.safeParse(JSON.parse((await readText(json)) ?? "")); } catch { continue; }
    if (!said.success) continue;
    index[n] = { ...said.data, for: board?.place?.name === n ? board.place.about : said.data.about, ready: true };
    own.set(n, code);
  }
  await writeFile(path.join(to, "index.json"), JSON.stringify(index));
  const names = wanted.filter((p) => board?.shots.some((s) => s.place === p) && Object.hasOwn(index, p));
  await writeFile(path.join(to, "list.js"), `export default ${JSON.stringify(names)};\n`);
  // Places drawn by code (places.index.json: "ready") are their own file and need no model.
  const inCode = names.filter((n) => (index[n] as { ready?: boolean }).ready);
  for (const f of inCode.length ? ["kit", ...inCode] : []) await copyRegular(own.get(f) ?? path.join(OPEN, "starter-cutaway", "places", `ready-${f}.js`), path.join(to, `ready-${f}.js`), MAX_FILE);
  if (codeOnly || !names.length) return;
  const { objects } = JSON.parse(await readFile(path.join(LIBRARY, "catalog.json"), "utf8")) as { objects: Record<string, { file: string }> };
  for (const name of names.filter((n) => !inCode.includes(n))) {
    for (const ext of ["glb", "json"]) await cp(path.join(MANGO, "places", `${name}.${ext}`), path.join(to, `${name}.${ext}`));
    const { puts } = JSON.parse(await readFile(path.join(MANGO, "places", `${name}.json`), "utf8")) as { puts: Array<{ name: string }> };
    for (const put of new Set(puts.map((p) => p.name))) await cp(path.join(LIBRARY, "models", objects[put]!.file), path.join(to, "models", `${put}.glb`));
  }
}

async function readText(file: string): Promise<string | null> {
  const fh = await openRegular(file);
  try {
    return (await fh.stat()).size > MAX_FILE ? null : await fh.readFile("utf8");
  } finally {
    await fh.close();
  }
}

/** The subject's pieces page in `dir` (made anew): the kit-2 app, the pieces page as index.html, the model and its numbered pieces. */
export async function layPiecesPage(dir: string, glbFile: string, pieces: ReadonlyArray<{ n: number; node: number }>): Promise<void> {
  await rm(dir, { recursive: true, force: true });
  await lay(dir, 2);
  await cp(path.join(OPEN, "pieces", "index.html"), path.join(dir, "index.html"));
  await copyFile(glbFile, path.join(dir, "subject.glb"));
  await writeFile(path.join(dir, "pieces.json"), JSON.stringify(pieces.map((p) => ({ n: p.n, node: p.node }))));
}

/** places/index.json of the Cutaway kit: what each place is, its cameras and its parts' roles. */
export async function placesIndex(): Promise<Record<string, { for?: string; about?: string; ready?: boolean; camera?: { pos: number[]; look: number[] }; sides?: Record<string, { camera: { pos: number[]; look: number[] } }> }>> {
  return JSON.parse(await readFile(path.join(OPEN, "starter-cutaway", "places", "index.json"), "utf8"));
}

/** The film's look.js beside a page in `dir`, or the kit's when the film has none yet; a link or oversized one is refused. */
async function copyLook(dir: string, filmDir: string): Promise<void> {
  const cutaway = path.join(OPEN, "starter-cutaway");
  const look = path.join(dir, "look.js");
  try {
    await copyRegular(path.join(filmDir, "look.js"), look, MAX_FILE);
  } catch (err) {
    if (err instanceof KnownFailure) {
      // Fall back to starter look.js only when the film genuinely has no look.js yet; surface symlink or size violations.
      const st = await lstat(path.join(filmDir, "look.js")).catch(() => null);
      if (!st) await cp(path.join(cutaway, "look.js"), look);
      else throw err;
    } else if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      await cp(path.join(cutaway, "look.js"), look);
    } else {
      throw err;
    }
  }
}

/** The app's page that shows one new place alone (made anew): the Cutaway kit with the place laid as a ready place, the page as
 *  index.html, and place.json (the storyboard's place, its entry and the views to draw). The AI's code is only the place. */
export async function layPlacePage(dir: string, filmDir: string, spec: PlaceSpec, entry: PlaceEntry, views: ReadonlyArray<{ id: string }>, cutawayAo = false): Promise<void> {
  if (!OBJECT_NAME.test(spec.name)) throw new KnownFailure("The place name is not allowed.");
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "places"), { recursive: true });
  for (const ext of ["js", "json"]) await copyRegular(path.join(filmDir, "places", `${spec.name}.${ext}`), path.join(dir, "places", `${spec.name}.${ext}`), MAX_FILE);
  // A board of one shot in the place, so lay() brings it in as the film would.
  const shot = { id: "s01", line: "n01", place: spec.name, shows: spec.about, moves: ["none"], causes: "-", parts: [], headline: "", labels: [], learns: "-" };
  await writeFile(path.join(dir, "STORYBOARD.json"), JSON.stringify({ world: { who: "-", start: "-", end: "-", places: spec.about }, place: spec, shots: [shot] }));
  await lay(dir, 3, false, true, false, false, cutawayAo);
  const cutaway = path.join(OPEN, "starter-cutaway");
  await cp(path.join(cutaway, "place-check.js"), path.join(dir, "app", "place-check.js"));
  await cp(path.join(cutaway, "place-page.html"), path.join(dir, "index.html"));
  await copyLook(dir, filmDir);
  // The processes that pass through it: the page checks the paths its entry gives for them stay on its parts.
  const boardFile = path.join(filmDir, "STORYBOARD.json");
  const board = (await lstat(boardFile).catch(() => null))?.isFile() ? parseStoryboard(await readText(boardFile)) : null;
  const scale = buildScale(Math.max(...spec.size));
  await writeFile(path.join(dir, "place.json"), JSON.stringify({ spec, entry, views, processes: board ? processesThrough(board, spec.name) : [], ...(scale !== 1 && { scale }) }));
}

/** The app's page that shows one object alone (made anew): the Cutaway kit, the page as index.html, the object's one file
 * and what the storyboard says it is. The AI's code is only the object file. */
export async function layObjectPage(dir: string, filmDir: string, spec: { name: string }, cutawayAo = false): Promise<void> {
  if (!OBJECT_NAME.test(spec.name)) throw new KnownFailure("The object name is not allowed.");
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "objects"), { recursive: true });
  await lay(dir, 3, false, true, false, false, cutawayAo);
  // The processes that pass through it: the page checks the paths make() gives for them stay on its parts.
  const boardFile = path.join(filmDir, "STORYBOARD.json");
  const board = (await lstat(boardFile).catch(() => null))?.isFile() ? parseStoryboard(await readText(boardFile)) : null;
  const processes = board ? processesThrough(board, spec.name) : [];
  const cutaway = path.join(OPEN, "starter-cutaway");
  await cp(path.join(cutaway, "object-check.js"), path.join(dir, "app", "object-check.js"));
  await cp(path.join(cutaway, "object-page.html"), path.join(dir, "index.html"));
  await copyLook(dir, filmDir);
  const file = `${spec.name}.js`;
  await copyRegular(path.join(filmDir, "objects", file), path.join(dir, "objects", file), MAX_FILE);
  // An object may load a model the AI built (../assets/<file>.glb). A link or an oversized file is left out.
  const assets = path.join(filmDir, "assets");
  if ((await lstat(assets).catch(() => null))?.isDirectory()) {
    await mkdir(path.join(dir, "assets"), { recursive: true });
    for (const name of (await readdir(assets)).filter((n) => n.endsWith(".glb"))) {
      await copyRegular(path.join(assets, name), path.join(dir, "assets", name), MAX_ASSET_BYTES).catch((e: unknown) => {
        if (!(e instanceof KnownFailure)) throw e;
      });
    }
  }
  // Built at scale (scale.ts): the page measures it back in real metres.
  const scale = board?.objects.find((o) => o.name === spec.name) ? filmScales(board).objects[spec.name]! : 1;
  const acts = board?.objects.find((o) => o.name === spec.name)?.acts ? await ranFilm(filmDir) : null;
  await writeFile(path.join(dir, "object.json"), JSON.stringify({ ...spec, ...(acts && { run: { start: acts.run.start, steps: acts.run.fast.steps } }), ...(processes.length && { processes }), ...(scale !== 1 && { scale }) }));
}

async function write(filmDir: string, name: string, body: unknown): Promise<void> {
  await rm(path.join(filmDir, name), { recursive: true, force: true });
  await writeFile(path.join(filmDir, name), JSON.stringify(body), { flag: "wx" });
}

/** What the page said, checked; then events.json, words.json and cues.json written from it. Returns the page's own answer. */
async function describe(filmDir: string): Promise<string> {
  const wrong = (why: string) => new KnownFailure(`The page's DUR, EV or LINES are not right: ${why}`.slice(0, 500));
  const fh = await openRegular(path.join(filmDir, "events.json"));
  let text: string;
  try {
    if ((await fh.stat()).size > MAX_FILE) throw wrong("window.EV is too big");
    text = await fh.readFile("utf8");
  } finally {
    await fh.close();
  }
  const said = pageSchema.safeParse(JSON.parse(text));
  if (!said.success) throw wrong("window.DUR must be the film's length in seconds (at most 600) and window.EV a list");
  const { dur } = said.data;
  const lines: Record<string, number> = {};
  const sounds: unknown[] = [];
  for (const e of said.data.ev) {
    if (e.type !== "line") sounds.push(e);
    else if (typeof e.id !== "string" || !LINE_ID.test(e.id) || typeof e.t !== "number" || !(e.t >= 0)) throw wrong('a LINES entry is {type:"line", id, t}: id in small letters, numbers, - and _, t in seconds');
    else lines[e.id] = e.t;
  }
  if (!Object.keys(lines).length) throw wrong('window.EV gives no LINES: add {type:"line", id, t} for the second each voice line starts');
  const spoken = await spokenCaptions(filmDir, dur, lines, "the page", 1, true).catch((e: Error) => { throw new KnownFailure(e.message.slice(0, 500)); });
  // The part names the page gave through label(): a language version translates these.
  const texts: Array<{ id: string; text: string }> = [];
  for (const [id, text] of Object.entries(said.data.labels ?? {}).slice(0, 200)) {
    if (!LABEL_ID.test(id) || typeof text !== "string" || !text.trim() || text.length > 200) throw wrong("a part name from label(id, words) needs an id in small letters, numbers, - and _ and at most 200 characters of words");
    texts.push({ id, text });
  }
  await write(filmDir, "events.json", { dur, ev: sounds, lines, texts });
  await write(filmDir, "words.json", spoken.words);
  await write(filmDir, "cues.json", spoken.cues);
  return text;
}

/** The files the captions are made from and the ones made: the same while none of them changed. */
async function captionFiles(filmDir: string): Promise<string> {
  const files = ["lines.json", "voice/dur.json", "voice/words.json", "events.json", "words.json", "cues.json"];
  return JSON.stringify([filmDir, ...(await Promise.all(files.map((f) => readText(path.join(filmDir, f)).catch(() => null))))]);
}

export function anythingRenderer(deps: { root: string; helper: Helper | null; runner: ContainerRunner; workerId?: string; inner?: Drawer; kitVersion?: KitVersion; real?: boolean; cutaway?: boolean; hideCaptions?: boolean; cutawayAo?: boolean; /** an algorithm film the app draws itself in 2D */ appDrawn?: boolean }) {
  const inner: Drawer = deps.inner ?? mangoRenderer({ root: deps.root, helper: deps.helper, runner: deps.runner, ...(deps.workerId !== undefined && { workerId: deps.workerId }) });
  /** The captions as last made, and the page's times they were made for. */
  let made: { files: string; timing: string } | null = null;
  return {
    async run(ctx: StageContext, req: MangoRequest): Promise<Drawn> {
      const filmDir = await filmDirOf(deps.root, req.videoId);
      if (deps.appDrawn) await layFlat(filmDir, deps.hideCaptions);
      else await lay(filmDir, deps.kitVersion ?? 1, deps.real, deps.cutaway, false, deps.hideCaptions, deps.cutawayAo);
      // Opening the page builds the whole film. Pictures are drawn in one opening while the captions still fit: the still tool says the
      // page's times in the same opening (still.mjs TIMING), and pictures of any other time are drawn again below.
      if (req.job.kind === "stills" && made && made.files === (await captionFiles(filmDir))) {
        const drawn = await inner.run(ctx, req);
        if (drawn.lines.includes(`TIMING ${made.timing}`)) return drawn;
      }
      made = null;
      // The openings for times and texts only read the page: nobody sees its pictures there, or reads what its checks say.
      const pictures = async (on: boolean) => { if (deps.cutaway) await writeFile(path.join(filmDir, "app", "render-config.js"), renderConfig(!!deps.cutawayAo, on)); };
      await pictures(false);
      // the page reads it as it opens: an earlier version's words must not be in it
      await rm(path.join(filmDir, "words.json"), { recursive: true, force: true });
      const events = await inner.run(ctx, { ...req, job: { kind: "events" } });
      const timing = createHash("sha256").update(await describe(filmDir)).digest("hex").slice(0, 16); // as still.mjs names it (page.mjs timingOf)
      made = { files: await captionFiles(filmDir), timing };
      if (req.job.kind === "events") return events;
      if (req.job.kind !== "readcheck") await pictures(true);
      return inner.run(ctx, req);
    },
    async finish(ctx: StageContext, videoId: string, o: { fps: 24 | 30; grain: number }) {
      const filmDir = await filmDirOf(deps.root, videoId);
      await rm(path.join(filmDir, "mix.py"), { force: true });
      await cp(path.join(STARTER, "mix.py"), path.join(filmDir, "mix.py"));
      return inner.finish(ctx, videoId, o);
    },
  };
}

/** Copies the real photos the storyboard step downloaded beside the object's pictures, for the checker to compare with. */
export async function copyRefPhotos(filmDir: string, reviewDir: string, object: string): Promise<void> {
  const assets = path.join(filmDir, "assets");
  const names = (await readdir(assets).catch(() => [])).filter((n) => /^ref-.*\.jpg$/.test(n)).sort((a, b) => Number(b.includes(object)) - Number(a.includes(object)) || a.localeCompare(b));
  let n = 0;
  for (const name of names) {
    if (n === 4) return;
    // A link or an oversized file is left out.
    if (await copyRegular(path.join(assets, name), path.join(reviewDir, `photo-${n + 1}.jpg`), MAX_FILE).then(() => true, () => false)) n++;
  }
}
