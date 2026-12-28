import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { openRegular } from "@/server/storage/regular-file";

// What a free-form 3D film downloaded: each file under film/assets/ should be listed in film/assets.json with where it came
// from and its licence, checked against the sites the box really visited. A problem never fails the film: the owner is told
// before publishing. assets.json is the AI's, so it is read small, checked, and printed as plain text.

const ALLOWED = new Set(["CC0", "CC-BY"]);
const MAX_FILE = 256 * 1024;
const field = z.string().max(500);
const listSchema = z.array(z.object({ file: field, url: field, license: field, author: field })).max(100);

const plain = (s: string) => s.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 200);
const hostOf = (url: string): string => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.hostname : "";
  } catch {
    return "";
  }
};

async function readSmall(file: string): Promise<unknown> {
  const fh = await openRegular(file).catch(() => null);
  if (!fh) return null;
  try {
    return (await fh.stat()).size > MAX_FILE ? null : (JSON.parse(await fh.readFile("utf8")) as unknown);
  } catch {
    return null;
  } finally {
    await fh.close();
  }
}

async function filesUnder(dir: string, rel: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => [])) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await filesUnder(dir, r)));
    else out.push(r);
  }
  return out.sort();
}

const usedSchema = z.array(z.object({ id: field, file: field, name: field, author: field, licence: z.enum(["CC0", "CC-BY", "public domain"]), url: field })).max(50);
export type ModelUsed = z.infer<typeof usedSchema>[number];
const usedFile = (filmDir: string) => path.join(path.dirname(filmDir), "models-used.json");
const LICENCE_TEXT: Record<ModelUsed["licence"], string> = { "CC0": "CC0", "CC-BY": "CC BY 4.0", "public domain": "public domain" };

const MAX_HEADER = 4 * 1024 * 1024;
/** A model Sculta built here: a binary glTF that says so and carries no pictures. Such a file is the film's own work, not a download. */
export async function builtHere(file: string): Promise<boolean> {
  const fh = await openRegular(file).catch(() => null);
  if (!fh) return false;
  try {
    const head = Buffer.alloc(20);
    await fh.read(head, 0, 20, 0);
    const length = head.readUInt32LE(12);
    if (head.toString("latin1", 0, 4) !== "glTF" || head.toString("latin1", 16, 20) !== "JSON" || length > MAX_HEADER) return false;
    const json = Buffer.alloc(length);
    await fh.read(json, 0, length, 20);
    const g = JSON.parse(json.toString("utf8")) as { asset?: { generator?: unknown }; images?: unknown; buffers?: Array<{ uri?: unknown }> };
    return typeof g.asset?.generator === "string" && g.asset.generator.startsWith("sculta") && g.images === undefined && !g.buffers?.some((b) => b.uri !== undefined);
  } catch {
    return false;
  } finally {
    await fh.close();
  }
}

/** The models get_model put in this film: kept beside the film folder, where the AI cannot write. */
export async function modelsUsed(filmDir: string): Promise<ModelUsed[]> {
  const parsed = usedSchema.safeParse(await readSmall(usedFile(filmDir)));
  return parsed.success ? parsed.data : [];
}

export async function rememberModel(filmDir: string, m: ModelUsed): Promise<void> {
  // Cut long fields so one odd name cannot make the whole list fail its check (and lose every credit).
  const cut = (v: string) => v.slice(0, 500);
  const one = { ...m, id: cut(m.id), file: cut(m.file), name: cut(m.name), author: cut(m.author), url: cut(m.url) };
  const all = [...(await modelsUsed(filmDir)).filter((x) => x.id !== one.id), one];
  await writeFile(usedFile(filmDir), JSON.stringify(all, null, 1));
}

const REF_PHOTO = /^assets\/ref-[^/]+$/;
/** True when the film's own code names a ref- photo. Those are only looked at before drawing, so one no code names is not in
 *  the film, and where it came from cannot stop the owner from publishing. */
async function showsRefPhotos(filmDir: string): Promise<boolean> {
  const code = (await filesUnder(filmDir, "")).filter((f) => /\.(html|js|css|py)$/i.test(f));
  for (const f of code) if (/\bref-/.test(await readFile(path.join(filmDir, f), "utf8"))) return true;
  return false;
}

const SNOW = "Character: Snow Rig (CC) Blender Foundation | studio.blender.org (CC-BY; clothes, skin, hair and glasses changed)";
/** An algorithm film whose storyboard has a person in it shows the app's own boy (starter-cutaway/coder.js): his licence asks for his name. */
async function showsBoy(filmDir: string): Promise<boolean> {
  if ((await readSmall(path.join(filmDir, "ALGO.json"))) === null) return false;
  const board = (await readSmall(path.join(filmDir, "STORYBOARD.json"))) as { shots?: unknown } | null;
  return Array.isArray(board?.shots) && board.shots.some((s: unknown) => (s as { people?: unknown } | null)?.people === true);
}

export async function checkAssets(filmDir: string, hosts: readonly string[]): Promise<{ credits: string[]; warnings: string[] }> {
  const files = await filesUnder(filmDir, "assets");
  const fetched = new Map((await modelsUsed(filmDir)).map((m) => [m.file, m]));
  const parsed = listSchema.safeParse(await readSmall(path.join(filmDir, "assets.json")));
  // The AI often lists a file by its bare name.
  const listed = new Map((parsed.success ? parsed.data : []).map((e) => [e.file.includes("/") ? e.file : `assets/${e.file}`, e]));
  const unseen = files.some((f) => REF_PHOTO.test(f)) && !(await showsRefPhotos(filmDir));
  const credits: string[] = (await showsBoy(filmDir)) ? [SNOW] : [];
  const warnings: string[] = [];
  for (const file of files) {
    const m = fetched.get(file); // the app's own record wins over anything the AI wrote
    if (m) {
      credits.push(`Model: ${plain(m.name)} by ${plain(m.author)} (${LICENCE_TEXT[m.licence]}, modified), ${plain(m.url)}`);
      continue;
    }
    if (await builtHere(path.join(filmDir, file))) continue;
    const e = listed.get(file);
    const name = plain(file);
    if (unseen && REF_PHOTO.test(file)) {
      if (e) credits.push(`${name} (looked at, not shown) by ${plain(e.author)} (${plain(e.license)}) ${plain(e.url)}`);
      continue;
    }
    if (!e) {
      warnings.push(`${name}: no source given. Check it before publishing.`);
      continue;
    }
    const host = hostOf(e.url);
    if (!ALLOWED.has(e.license)) warnings.push(`${name}: licence "${plain(e.license)}" is not CC0 or CC-BY. Check it before publishing.`);
    if (!hosts.includes(host)) warnings.push(`${name}: it was not downloaded from ${plain(host) || "the address given"}. Check its source before publishing.`);
    credits.push(`${name} by ${plain(e.author)} (${plain(e.license)}) ${plain(e.url)}`);
  }
  return { credits, warnings };
}

/** The sites a film's boxes have visited, over all its runs: kept beside the film folder, where the AI cannot write. */
export async function rememberHosts(filmDir: string, seen: readonly string[]): Promise<string[]> {
  const file = path.join(path.dirname(filmDir), "box-hosts.json");
  const before = z.array(z.string()).safeParse(await readSmall(file));
  const all = [...new Set([...(before.success ? before.data : []), ...seen])].slice(0, 2000).sort();
  if (seen.length) await writeFile(file, JSON.stringify(all));
  return all;
}
