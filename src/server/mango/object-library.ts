import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { copyRegular, openRegular } from "@/server/storage/regular-file";
import { OBJECT_NAME } from "./model-file";
import { objectSchema, type ObjectSpec } from "./storyboard";

// Objects the app built, that passed their check and whose film's pictures the owner kept: `<root>/objects-kept/<name>/`
// holds object.js and meta.json (the storyboard's description). Later films reuse them without paying to build them.
// Some ship with the app, in BUILT_IN, with the same two files; a kept object never takes a built-in name.
const MAX_CODE = 1024 * 1024;
const MAX_META = 64 * 1024;
const MAX_OFFERED = 40; // shortcut: the newest descriptions only; search by name when the library outgrows a prompt

const BUILT_IN = path.resolve("engine-kit/anything-3d/starter-cutaway/objects");

const dirOf = (root: string, name: string): string => path.join(root, "objects-kept", name);

export async function readRegularText(file: string, maxBytes: number): Promise<string | null> {
  const fh = await openRegular(file).catch(() => null);
  if (!fh) return null;
  try {
    if ((await fh.stat()).size > maxBytes) return null;
    return await fh.readFile("utf8");
  } finally {
    await fh.close();
  }
}

const metaIn = async (dir: string): Promise<ObjectSpec | null> => {
  try {
    const raw = await readRegularText(path.join(dir, "meta.json"), MAX_META);
    if (!raw) return null;
    const said = objectSchema.safeParse(JSON.parse(raw));
    return said.success ? said.data : null;
  } catch {
    return null;
  }
};

export async function savedObjects(root: string): Promise<ObjectSpec[]> {
  const shipped = await Promise.all((await readdir(BUILT_IN)).filter((n) => OBJECT_NAME.test(n)).map((n) => metaIn(path.join(BUILT_IN, n))));
  const names = (await readdir(path.join(root, "objects-kept")).catch(() => [])).filter((n) => OBJECT_NAME.test(n));
  const withTime = await Promise.all(names.map(async (n) => {
    const [spec, st] = await Promise.all([metaIn(dirOf(root, n)), stat(path.join(dirOf(root, n), "meta.json")).catch(() => null)]);
    return spec && st ? { spec, mtimeMs: st.mtimeMs } : null;
  }));
  const kept = withTime.filter((x): x is { spec: ObjectSpec; mtimeMs: number } => x !== null).sort((a, b) => a.mtimeMs - b.mtimeMs).slice(-MAX_OFFERED).map((x) => x.spec);
  return [...shipped.filter((s): s is ObjectSpec => s !== null), ...kept];
}

/** Saves each object of the film; a different object under a taken name gets the name with -2, -3 ... */
export async function saveObjects(root: string, filmDir: string, specs: readonly ObjectSpec[]): Promise<void> {
  for (const spec of specs) {
    if (!OBJECT_NAME.test(spec.name)) continue;
    const from = path.join(filmDir, "objects", `${spec.name}.js`);
    const code = await readRegularText(from, MAX_CODE);
    if (code === null) continue;
    for (let n = 1; n < 50; n++) {
      const name = n === 1 ? spec.name : `${spec.name.slice(0, 27)}-${n}`;
      if (!OBJECT_NAME.test(name)) continue;
      const targetDir = dirOf(root, name);
      const targetCode = path.join(targetDir, "object.js");
      const targetMeta = path.join(targetDir, "meta.json");
      const has = (await readRegularText(path.join(BUILT_IN, name, "object.js"), MAX_CODE)) ?? (await readRegularText(targetCode, MAX_CODE));
      if (has === code) break;
      if (has !== null) continue;
      await mkdir(targetDir, { recursive: true });
      const tmpMeta = `${targetMeta}.${randomUUID().slice(0, 8)}.tmp`;
      let copied = false;
      try {
        await copyRegular(from, targetCode, MAX_CODE);
        copied = true;
        await writeFile(tmpMeta, JSON.stringify({ ...spec, name }), "utf8");
        await rename(tmpMeta, targetMeta);
      } catch (err) {
        await rm(tmpMeta, { force: true }).catch(() => undefined);
        if (copied) await rm(targetCode, { force: true }).catch(() => undefined);
        throw err;
      }
      break;
    }
  }
}

/** Puts a saved object's code into the film folder `filmDir` as objects/<name>.js; returns its description, or null. */
export async function copySaved(root: string, name: string, filmDir: string): Promise<ObjectSpec | null> {
  if (!OBJECT_NAME.test(name)) return null;
  const shipped = await metaIn(path.join(BUILT_IN, name));
  const dir = shipped ? path.join(BUILT_IN, name) : dirOf(root, name);
  const spec = shipped ?? (await metaIn(dir));
  if (!spec) return null;
  const to = path.join(filmDir, "objects", `${name}.js`);
  await mkdir(path.dirname(to), { recursive: true });
  await rm(to, { force: true });
  await copyRegular(path.join(dir, "object.js"), to, MAX_CODE);
  return spec;
}
