import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copySaved, saveObjects, savedObjects } from "@/server/mango/object-library";
import type { ObjectSpec } from "@/server/mango/storyboard";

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
