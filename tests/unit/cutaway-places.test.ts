import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lay, copyRefPhotos } from "@/server/mango/anything-renderer";
import { PLACES } from "@/server/mango/storyboard";

let dir: string;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "places-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const storyboard = (places: Array<string | undefined>) => writeFileSync(path.join(dir, "STORYBOARD.json"), JSON.stringify({
  world: { who: "a", start: "b", end: "c", places: "d" },
  shots: places.map((place, i) => ({ id: `s0${i + 1}`, line: `n0${i + 1}`, ...(place && { place }), shows: "x", moves: ["none"], causes: "c", parts: [], headline: "", labels: [], learns: "l" })),
}));
const app = (...p: string[]) => path.join(dir, "app", ...p);
const list = () => readFileSync(app("places", "list.js"), "utf8");

describe("ready machine parts and effects", () => {
  it("are beside the page, in the AI's reading copy and on the object page", async () => {
    await lay(dir, 3, false, true, true);
    expect(readdirSync(app())).toEqual(expect.arrayContaining(["machine.js", "effects.js"]));
  });
});

describe("library places of a cutaway film", () => {
  it("copies only the places the storyboard names, with the models they put", async () => {
    storyboard(["home", "plain", undefined, "home"]);
    await lay(dir, 3, false, true);
    expect(list()).toContain('["home"]');
    expect(readdirSync(app("places")).sort()).toEqual(["home.glb", "home.json", "index.json", "list.js", "models", "models.js", "surfaces.js"]);
    expect(readdirSync(app("places", "models"))).toContain("ceiling-fan.glb");
    expect(readdirSync(app())).toContain("places.js");
  });
  it("copies no place for a storyboard written before, or with none", async () => {
    storyboard(["the deep sea floor"]);
    await lay(dir, 3, false, true);
    expect(list()).toContain("[]");
    rmSync(path.join(dir, "STORYBOARD.json"));
    await lay(dir, 3, false, true);
    expect(list()).toContain("[]");
  });
  it("gives the AI's reading copy the code and no model", async () => {
    storyboard(["home"]);
    await lay(dir, 3, false, true, true);
    expect(readdirSync(app("places")).sort()).toEqual(["index.json", "list.js", "models.js", "surfaces.js"]);
  });
  it("says where to stand in every place the storyboard may name", () => {
    const index = JSON.parse(readFileSync("engine-kit/anything-3d/starter-cutaway/places/index.json", "utf8")) as Record<string, { stand: number[]; about: string }>;
    expect(Object.keys(index).sort()).toEqual(PLACES.filter((p) => p !== "plain").sort());
    for (const p of Object.values(index)) expect(p.stand).toHaveLength(3);
  });
});

describe("the real photos the object check compares with", () => {
  it("copies the object's own photos first, at most four, and no link", async () => {
    const assets = path.join(dir, "assets"), out = path.join(dir, "review");
    mkdirSync(assets, { recursive: true });
    mkdirSync(out, { recursive: true });
    for (const n of ["ref-a.jpg", "ref-b.jpg", "ref-c.jpg", "ref-d.jpg", "ref-motor.jpg", "logo.jpg"]) writeFileSync(path.join(assets, n), n);
    symlinkSync(path.join(assets, "logo.jpg"), path.join(assets, "ref-0.jpg"));
    await copyRefPhotos(dir, out, "motor");
    expect(readdirSync(out).sort()).toEqual(["photo-1.jpg", "photo-2.jpg", "photo-3.jpg", "photo-4.jpg"]);
    expect(readFileSync(path.join(out, "photo-1.jpg"), "utf8")).toBe("ref-motor.jpg");
    expect(readdirSync(out).map((n) => readFileSync(path.join(out, n), "utf8"))).not.toContain("logo.jpg");
  });
  it("does nothing for a film with no photos", async () => {
    await expect(copyRefPhotos(dir, dir, "motor")).resolves.toBeUndefined();
  });
});
