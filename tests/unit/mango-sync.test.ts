import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, readdirSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANYTHING_SYNC, dropUnused, syncFilm } from "@/server/mango/sync";

// SECURITY CONTROL: the only way a file the AI wrote reaches the folder the renderers read.
let root: string;
let work: string;
let film: string;
const put = (rel: string, body = "x") => {
  const p = path.join(work, "film", rel);
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, body);
};
beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "msync-")));
  work = path.join(root, "work");
  film = path.join(root, "film");
  mkdirSync(path.join(work, "film"), { recursive: true });
  mkdirSync(film, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

// Brake film 2a450fe0: a drawing run (no shell, no delete) left shots/_fix.js twice, and the copy refused the film for it.
describe("dropUnused", () => {
  it("removes a file the copy would refuse by name when no film file names it, and nothing else", async () => {
    put("shots/_fix.js", 'export * from "./fixes.js";'); put("shots/fixes.js", "f"); put("shots/s01.js", 'import { wall } from "./fixes.js";');
    expect(await dropUnused(work)).toEqual(["shots/_fix.js"]);
    expect(readdirSync(path.join(work, "film", "shots")).sort()).toEqual(["fixes.js", "s01.js"]);
    expect(await syncFilm(work, film)).toMatchObject({ files: 2 });
  });
  it("keeps one a film file still names, so the copy refuses it and the AI is told", async () => {
    put("shots/_fix.js", "f"); put("shots/s01.js", 'import { wall } from "./_fix.js";');
    expect(await dropUnused(work)).toEqual([]);
    await expect(syncFilm(work, film)).rejects.toThrow("shots/_fix.js has a name that is not allowed");
  });
  // Skybridge film 398c78d4: a test file the AI emptied, having no way to delete it, stopped the film.
  it("removes an unused file of a type the copy refuses, and keeps an allowed or a named one", async () => {
    put("check_skybridge.mjs", "// Unused scratch file; safe to delete."); put("objects/skybridge.js", "export function make() {}"); put("CREDITS", "c"); put("assets/a.glb", "g");
    expect(await dropUnused(work, ANYTHING_SYNC)).toEqual(["check_skybridge.mjs"]);
    expect(await syncFilm(work, film, ANYTHING_SYNC)).toMatchObject({ files: 3 });
    put("part.mjs", "p"); put("objects/skybridge.js", 'import "../part.mjs";');
    expect(await dropUnused(work, ANYTHING_SYNC)).toEqual([]);
    await expect(syncFilm(work, film, ANYTHING_SYNC)).rejects.toThrow("part.mjs has a file type that is not allowed");
  });
  it("never follows a link or removes a folder", async () => {
    put("_old/a.js", "a"); symlinkSync(path.join(root, "film"), path.join(work, "film", "_link"));
    expect(await dropUnused(work)).toEqual([]);
    expect(existsSync(path.join(work, "film", "_old", "a.js"))).toBe(true);
    expect(lstatSync(path.join(work, "film", "_link")).isSymbolicLink()).toBe(true);
  });
});

describe("syncFilm", () => {
  it("copies the film's plain files, sub-folders and CREDITS", async () => {
    put("index.html", "<p>"); put("film.js", "draw()"); put("mix.py"); put("CREDITS", "c"); put("lib/engine.js", "e"); put("TREATMENT.md");
    expect(await syncFilm(work, film)).toEqual({ files: 6, bytes: 3 + 6 + 1 + 1 + 1 + 1 });
    expect(readFileSync(path.join(film, "lib/engine.js"), "utf8")).toBe("e");
  });

  it("removes what the AI deleted or renamed, and keeps what the app made", async () => {
    put("a.js"); put("old/b.js");
    await syncFilm(work, film);
    for (const [rel, body] of [["voice/l1.wav", "v"], ["fonts/Jost.woff2", "f"], ["video.mp4", "m"], ["events.json", "{}"], ["stills/t_1.jpg", "s"]] as const) {
      mkdirSync(path.dirname(path.join(film, rel)), { recursive: true });
      writeFileSync(path.join(film, rel), body);
    }
    rmSync(path.join(work, "film", "old"), { recursive: true });
    put("c.js");
    await syncFilm(work, film);
    expect(existsSync(path.join(film, "old", "b.js"))).toBe(false);
    for (const kept of ["a.js", "c.js", "voice/l1.wav", "fonts/Jost.woff2", "video.mp4", "events.json", "stills/t_1.jpg"]) expect(existsSync(path.join(film, kept)), kept).toBe(true);
  });

  // On a Mac disk OBJ_crane.py is found as obj_crane.py: it would be drawn without being checked or approved.
  it.each(["OBJ_crane.py", "obj_Crane.py", "obj_crane.PY", "obj_crane_2.py"])("refuses an object file named %s", async (name) => {
    put(name);
    await expect(syncFilm(work, film)).rejects.toThrow(/object file/);
  });

  it("takes an object file with a plain name, and notes beside it", async () => {
    put("obj_road-roller.py"); put("obj_notes.md");
    expect(await syncFilm(work, film)).toMatchObject({ files: 2 });
  });

  it("refuses a link, and copies nothing at all when anything is refused", async () => {
    put("a.js", "new");
    writeFileSync(path.join(film, "a.js"), "old");
    symlinkSync("/etc/hosts", path.join(work, "film", "hosts.txt"));
    await expect(syncFilm(work, film)).rejects.toThrow(/hosts\.txt is a link/);
    expect(readFileSync(path.join(film, "a.js"), "utf8")).toBe("old");
  });

  it.each([["run.sh", /type/], [".env", /name/], ["voice/mine.wav", /made by the app/], ["fonts/x.woff2", /made by the app/], ["events.json", /made by the app/], ["warp.json", /made by the app/], ["Warp.json", /made by the app/], ["video.mp4", /made by the app/], ["out/final.mp4", /made by the app/], ["world3d/x.js", /made by the app/], ["World3d/kit/page.js", /made by the app/], ["a b.js", /name/]])("refuses %s", async (rel, why) => {
    put(rel);
    await expect(syncFilm(work, film)).rejects.toThrow(why);
  });

  it("refuses a film folder that is a link, and a missing one is an empty film", async () => {
    rmSync(path.join(work, "film"), { recursive: true });
    await expect(syncFilm(work, film)).rejects.toThrow(/no film folder/);
    symlinkSync(root, path.join(work, "film"));
    await expect(syncFilm(work, film)).rejects.toThrow(/no film folder/);
  });

  it("holds the size and count limits", async () => {
    for (let i = 0; i < 301; i++) put(`f${i}.js`, "");
    await expect(syncFilm(work, film)).rejects.toThrow(/more than 300 files/);
    rmSync(path.join(work, "film"), { recursive: true });
    put("big.json", "x".repeat(2000));
    await expect(syncFilm(work, film, { maxBytes: 1000 })).rejects.toThrow(/too big/);
  });

  it("replaces a file with a link planted in the film folder instead of writing through it", async () => {
    writeFileSync(path.join(root, "target.txt"), "keep");
    symlinkSync(path.join(root, "target.txt"), path.join(film, "a.js"));
    put("a.js", "new");
    await syncFilm(work, film);
    expect(readFileSync(path.join(root, "target.txt"), "utf8")).toBe("keep");
    expect(lstatSync(path.join(film, "a.js")).isFile()).toBe(true);
    expect(readdirSync(film).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });
});

describe("syncFilm for a free-form 3D film", () => {
  it("still refuses a model file for every other look", async () => {
    put("assets/car.glb");
    await expect(syncFilm(work, film)).rejects.toThrow(/file type/);
  });

  it("copies model files with its own options, and refuses what the app makes there", async () => {
    put("assets/car.glb");
    await syncFilm(work, film, ANYTHING_SYNC);
    expect(existsSync(path.join(film, "assets", "car.glb"))).toBe(true);
    for (const rel of ["app/captions.js", "words.json", "cues.json"]) {
      put(rel);
      await expect(syncFilm(work, film, ANYTHING_SYNC)).rejects.toThrow(/made by the app/);
      rmSync(path.join(work, "film", rel.split("/")[0]!), { recursive: true });
    }
  });

  it("copies a Sculta source left beside the scene, only for a free-form 3D film", async () => {
    put("props.sculta", "a = box(1,1,1)");
    await expect(syncFilm(work, film)).rejects.toThrow(/file type/);
    await syncFilm(work, film, ANYTHING_SYNC);
    expect(existsSync(path.join(film, "props.sculta"))).toBe(true);
  });

  it("refuses a file over its size limit by name", async () => {
    put("assets/big.bin", "12345");
    await expect(syncFilm(work, film, { ...ANYTHING_SYNC, maxFileBytes: 4 })).rejects.toThrow(/assets\/big\.bin is too big/);
  });
});
