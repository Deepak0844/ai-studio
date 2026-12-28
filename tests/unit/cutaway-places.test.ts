import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lay, copyRefPhotos } from "@/server/mango/anything-renderer";
import { placeChoices } from "@/server/mango/storyboard";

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
    expect(readdirSync(app())).toEqual(expect.arrayContaining(["machine.js", "effects.js", "place-view.js", "reveal.js", "builds.js", "board.js", "paths.js", "soft.js", "flow-check.js"])); // place-view: what a place opens for a camera; reveal: the ways in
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
  it("copies a place built in code as code alone, for the film and for the AI to read", async () => {
    storyboard(["rooftop", "kitchen", "bathroom"]);
    await lay(dir, 3, false, true);
    expect(list()).toContain('["rooftop","kitchen","bathroom"]');
    expect(readdirSync(app("places")).sort()).toEqual(["index.json", "list.js", "models.js", "ready-bathroom.js", "ready-kit.js", "ready-kitchen.js", "ready-rooftop.js", "surfaces.js"]);
    await lay(dir, 3, false, true, true);
    expect(readdirSync(app("places"))).toContain("ready-rooftop.js");
  });
  it("copies the car places, so a car's part is drawn in its car and not in a street", async () => {
    storyboard(["car-footwell", "car-wheel"]);
    await lay(dir, 3, false, true);
    expect(list()).toContain('["car-footwell","car-wheel"]');
    expect(readdirSync(app("places"))).toEqual(expect.arrayContaining(["ready-car-footwell.js", "ready-car-wheel.js", "ready-kit.js"]));
  });
  it("says where to stand in every place, and what each place is for", () => {
    const index = JSON.parse(readFileSync("engine-kit/anything-3d/starter-cutaway/places/index.json", "utf8")) as Record<string, { stand: number[]; for: string }>;
    for (const p of Object.values(index)) {
      expect(p.stand).toHaveLength(3);
      expect(p.for.length).toBeGreaterThanOrEqual(1);
      expect(p.for.length).toBeLessThanOrEqual(300);
    }
  });
  it("offers the storyboard the places of the index, in its order", () => {
    const index = JSON.parse(readFileSync("engine-kit/anything-3d/starter-cutaway/places/index.json", "utf8"));
    const choices = placeChoices(index);
    expect(choices.map((p) => p.name)).toEqual(Object.keys(index));
    expect(choices.find((p) => p.name === "car-footwell")).toMatchObject({ ready: true, sides: ["cabin", "engine"] });
    expect(choices.find((p) => p.name === "home")).toMatchObject({ ready: false, sides: [] });
    expect(placeChoices({ shed: { about: "a garden shed" } })).toEqual([{ name: "shed", for: "a garden shed", ready: false, sides: [], parts: [] }]);
    expect(choices.find((p) => p.name === "car-footwell")!.parts).toContain("firewall");
    expect(choices.find((p) => p.name === "home")!.parts).toEqual([]);
  });
  it("gives every place built in code its file, a stand point and a camera", () => {
    const index = JSON.parse(readFileSync("engine-kit/anything-3d/starter-cutaway/places/index.json", "utf8")) as Record<string, { ready?: boolean; camera?: { pos: number[]; look: number[] } }>;
    const ready = Object.entries(index).filter(([, p]) => p.ready);
    expect(ready.map(([n]) => n).sort()).toEqual(["bathroom", "car-footwell", "car-wheel", "kitchen", "locker-room", "rooftop"]);
    for (const [name, p] of ready) {
      expect(p.camera?.pos).toHaveLength(3);
      expect(p.camera?.look).toHaveLength(3);
      expect(readFileSync(`engine-kit/anything-3d/starter-cutaway/places/ready-${name}.js`, "utf8")).toContain("export default function");
    }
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

describe("a film's own place", () => {
  const entry = { stand: [0, 0, 0], camera: { pos: [0, 1.5, 5], look: [0, 1, 0] }, about: "a lift shaft, in metres", anchors: { "car-top": [0, 2.2, 0] }, layers: { "car-rails": "mount", "front-wall": "cover" } };
  const own = (name: string, e: unknown = entry, code = "export default () => ({})") => {
    mkdirSync(path.join(dir, "places"), { recursive: true });
    writeFileSync(path.join(dir, "places", `${name}.js`), code);
    writeFileSync(path.join(dir, "places", `${name}.json`), typeof e === "string" ? e : JSON.stringify(e));
  };
  const board = (shots: string[], place?: object) => {
    storyboard(shots);
    if (!place) return;
    const b = JSON.parse(readFileSync(path.join(dir, "STORYBOARD.json"), "utf8"));
    writeFileSync(path.join(dir, "STORYBOARD.json"), JSON.stringify({ ...b, place }));
  };
  const lift = { name: "lift-shaft", about: "a lift shaft", mounts: ["car-rails"], covers: ["front-wall"], size: [1.4, 2.2, 1.4] };
  const index = () => JSON.parse(readFileSync(app("places", "index.json"), "utf8"));

  it("lays a film place as a ready place", async () => {
    board(["lift-shaft", "home"], lift);
    own("lift-shaft");
    await lay(dir, 3, false, true);
    expect(readFileSync(app("places", "ready-lift-shaft.js"), "utf8")).toBe("export default () => ({})");
    expect(index()["lift-shaft"]).toMatchObject({ ready: true, for: "a lift shaft", layers: entry.layers, anchors: entry.anchors });
    expect(index().kitchen.ready).toBe(true); // the built-ins are still there
    expect(list()).toContain('"lift-shaft"');
    expect(readdirSync(app("places"))).toContain("ready-kit.js");
    await lay(dir, 3, false, true, true); // the AI's reading copy has it too
    expect(readdirSync(app("places"))).toContain("ready-lift-shaft.js");
  });
  it("lays a kept place a shot names, with no new place in the board", async () => {
    board(["clinic"]);
    own("clinic", { ...entry, about: "a clinic" });
    await lay(dir, 3, false, true);
    expect(index().clinic).toMatchObject({ ready: true, for: "a clinic" });
    expect(list()).toContain('["clinic"]');
  });
  it("skips a film place with a broken entry", async () => {
    board(["lift-shaft"], lift);
    own("lift-shaft", "{ not json");
    await expect(lay(dir, 3, false, true)).resolves.toBeUndefined();
    expect(list()).not.toContain("lift-shaft");
    own("lift-shaft", { stand: "here" });
    await lay(dir, 3, false, true);
    expect(list()).not.toContain("lift-shaft");
  });
  it("a film place never replaces a built-in", async () => {
    board(["kitchen"]);
    own("kitchen", entry, "my kitchen");
    await lay(dir, 3, false, true);
    expect(readFileSync(app("places", "ready-kitchen.js"), "utf8")).not.toBe("my kitchen");
    expect(index().kitchen.layers).toBeUndefined();
  });
});
