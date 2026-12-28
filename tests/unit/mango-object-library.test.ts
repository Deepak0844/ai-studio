import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closestObject, copySaved, savedCode, saveObjects, savedObjects } from "@/server/mango/object-library";
import { blueprintNotes, parseStoryboard, type ObjectSpec } from "@/server/mango/storyboard";

const spec: ObjectSpec = { name: "wheel", what: "a car wheel", size: [1, 1, 0.2], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [] };
let root: string, film: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "objl-"));
  film = path.join(root, "film");
  mkdirSync(path.join(film, "objects"), { recursive: true });
  writeFileSync(path.join(film, "objects", "wheel.js"), "car wheel");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("objects the owner kept", () => {
  it("saves an object with its description and offers it", async () => {
    expect((await savedObjects(root)).map((o) => o.name)).toEqual(["water-tank"]); // ships with the app
    await saveObjects(root, film, [spec]);
    expect((await savedObjects(root)).slice(1)).toEqual([spec]);
  });
  it("offers an object that acts out an algorithm's steps only to a film that asks for one", async () => {
    await saveObjects(root, film, [{ ...spec, acts: true }]);
    expect((await savedObjects(root)).map((o) => o.name)).toEqual(["water-tank"]);
    expect((await savedObjects(root, { acts: true })).map((o) => [o.name, !!o.acts])).toEqual([["lockers", true], ["water-tank", false], ["wheel", true]]);
    expect((await copySaved(root, "lockers", path.join(root, "other")))?.acts).toBe(true);
  });
  it("does not overwrite a different object of the same name, and saves the same one once", async () => {
    await saveObjects(root, film, [spec]);
    await saveObjects(root, film, [spec]);
    writeFileSync(path.join(film, "objects", "wheel.js"), "water wheel");
    await saveObjects(root, film, [{ ...spec, what: "a water wheel" }]);
    expect((await savedObjects(root)).slice(1).map((o) => [o.name, o.what])).toEqual([["wheel", "a car wheel"], ["wheel-2", "a water wheel"]]);
  });
  it("copies a saved object's code into a film under the asked name, and nothing for an unknown one or a path", async () => {
    await saveObjects(root, film, [spec]);
    const other = path.join(root, "other");
    expect(await copySaved(root, "wheel", other)).toEqual(spec);
    expect(readFileSync(path.join(other, "objects", "wheel.js"), "utf8")).toBe("car wheel");
    expect(await copySaved(root, "fan", other)).toBeNull();
    expect(await copySaved(root, "../film", other)).toBeNull();
  });
  it("copies a built-in object into a film, and does not keep a second copy of it", async () => {
    const other = path.join(root, "other");
    const tank = await copySaved(root, "water-tank", other);
    expect(tank?.moves.map((m) => m.name)).toEqual(["fill"]);
    await saveObjects(root, other, [tank!]);
    expect((await savedObjects(root)).map((o) => o.name)).toEqual(["water-tank"]);
  });
  it("saves nothing from a file that is a link", async () => {
    writeFileSync(path.join(root, "secret"), "secret");
    symlinkSync(path.join(root, "secret"), path.join(film, "objects", "fan.js"));
    await saveObjects(root, film, [{ ...spec, name: "fan" }]);
    expect((await savedObjects(root)).map((o) => o.name)).toEqual(["water-tank"]); // ships with the app
  });
  it("skips invalid object names", async () => {
    await saveObjects(root, film, [{ ...spec, name: "../bad" }]);
    expect((await savedObjects(root)).map((o) => o.name)).toEqual(["water-tank"]); // ships with the app
  });
});

describe("objects kept before the storyboard blueprints (saved-object fixtures)", () => {
  const write = (name: string, meta: unknown) => {
    const dir = path.join(root, "objects-kept", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "object.js"), "export function make() {}");
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta));
  };
  it("still offers one written before parts had a spot or a material and moves had follows or runs", async () => {
    const old = { name: "gear-box", what: "a gear box", size: [0.3, 0.3, 0.3], parts: [{ name: "case", on: "ground", shape: "box" }, { name: "gear", on: "case", shape: "gear" }], moves: [{ name: "turn", part: "gear", how: "turn", what: "about its axle" }] };
    write("gear-box", old);
    expect((await savedObjects(root)).find((o) => o.name === "gear-box")).toEqual(old);
  });
  it("still offers one saved with a blank spot, and a storyboard that brings it in reads with no note for the blank", async () => {
    const blankAt = { name: "pump", what: "a pump", size: [0.3, 0.3, 0.3], parts: [{ name: "body", on: "ground", shape: "drum" }, { name: "handle", on: "body", at: "", shape: "lever" }], moves: [] };
    write("pump", blankAt);
    const kept = (await savedObjects(root)).find((o) => o.name === "pump");
    expect(kept).toBeDefined();
    const board = parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [kept], shots: [{ id: "s01", line: "n01", kind: "subject", place: "plain", shows: "x", startState: "a", action: "b", endState: "c", moves: ["none"], causes: "c", parts: ["pump"], headline: "", labels: [], learns: "l" }] }));
    expect(board?.objects[0]?.parts[1]).not.toHaveProperty("at");
    expect(blueprintNotes(board!, ["pump"])).toEqual([]);
  });
});

describe("the saved object a new one is built like", () => {
  const thing = (name: string, what: string, parts: Array<[string, string, string?]>, hows: string[] = []): ObjectSpec => ({ name, what, size: [1, 1, 1], parts: parts.map(([n, shape, material], i) => ({ name: n, on: i ? parts[0]![0] : "ground", shape, ...(material && { material }) })), moves: hows.map((how, i) => ({ name: `m${i}`, part: parts[0]![0], how, what: "" })) });
  const lamp = thing("desk-lamp", "a brass desk lamp with a glass shade", [["base", "disc", "brass"], ["shade", "hollow dome", "clear glass"], ["filament", "coiled wire", "tungsten"]], ["heat"]);
  const pump = thing("hand-pump", "a cast iron water pump with its piston", [["body", "hollow cylinder", "cast iron"], ["piston", "disc on a rod", "steel"], ["spout", "bent tube", "cast iron"]], ["slide"]);
  it("is the one that shares most of its parts, materials and moves", () => {
    const lantern = thing("lantern", "a lantern with a glass shade and a glowing wire", [["base", "disc", "brass"], ["shade", "hollow cylinder", "clear glass"], ["filament", "coiled wire", "tungsten"]], ["heat"]);
    expect(closestObject(lantern, [pump, lamp])?.name).toBe("desk-lamp");
    expect(closestObject(lantern, [])).toBeNull();
  });
  it("is none when nothing kept is built like it", () => {
    expect(closestObject(thing("kite", "a paper kite on a string", [["sail", "diamond sheet", "paper"], ["tail", "ribbon", "cloth"]], ["sway"]), [pump, lamp])).toBeNull();
  });
  it("gives the code of a kept or a built-in object, and none for an unknown name, a path or one too long to read", async () => {
    await saveObjects(root, film, [spec]);
    expect(await savedCode(root, "wheel")).toBe("car wheel");
    expect(await savedCode(root, "water-tank")).toContain("export function make");
    expect(await savedCode(root, "fan")).toBeNull();
    expect(await savedCode(root, "../film")).toBeNull();
    writeFileSync(path.join(film, "objects", "wheel.js"), "x".repeat(30_000));
    await saveObjects(root, film, [{ ...spec, name: "wheel" }]);
    expect(await savedCode(root, "wheel-2")).toBeNull();
  });
});
