import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lay } from "@/server/mango/anything-renderer";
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
