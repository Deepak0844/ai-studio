import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copySavedPlace, placeFits, savePlace, savedPlaces } from "@/server/mango/place-library";
import type { PlaceSpec } from "@/server/mango/storyboard";

const lift: PlaceSpec = { name: "lift-shaft", about: "a lift shaft", mounts: ["car-rails"], covers: ["front-wall"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] };
const entry = { stand: [0, 0, 0], camera: { pos: [0, 1.5, 5], look: [0, 1, 0] }, about: "a lift shaft", anchors: { "car-top": [0, 2.2, 0] }, layers: { "car-rails": "mount", "front-wall": "cover", pit: "context" } };
const BUILT_IN = ["rooftop", "kitchen", "car-wheel", "car-footwell", "bathroom", "locker-room"];
let root: string, film: string;
const write = (name: string, code: string, e: unknown = entry) => {
  writeFileSync(path.join(film, "places", `${name}.js`), code);
  writeFileSync(path.join(film, "places", `${name}.json`), JSON.stringify(e));
};
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "placel-"));
  film = path.join(root, "film");
  mkdirSync(path.join(film, "places"), { recursive: true });
  write("lift-shaft", "lift code");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("places the owner kept", () => {
  it("lists kept places newest first, then built-ins", async () => {
    expect(await savePlace(root, film, lift)).toBe("lift-shaft");
    write("clinic", "clinic code");
    expect(await savePlace(root, film, { ...lift, name: "clinic", about: "a clinic" })).toBe("clinic");
    utimesSync(path.join(root, "places-kept", "lift-shaft", "meta.json"), new Date(1_000_000), new Date(1_000_000));
    const all = await savedPlaces(root);
    expect(all.map((p) => p.name)).toEqual(["clinic", "lift-shaft", ...BUILT_IN]);
    expect(all[1]).toMatchObject({ ...lift });
    expect(all.slice(2).every((p) => p.builtIn)).toBe(true);
    expect(all.find((p) => p.name === "car-wheel")?.mounts).toContain("knuckle");
  });
  it("a broken meta.json is left out", async () => {
    await savePlace(root, film, lift);
    writeFileSync(path.join(root, "places-kept", "lift-shaft", "meta.json"), "{ not json");
    expect((await savedPlaces(root)).map((p) => p.name)).toEqual(BUILT_IN);
  });
  it("save renames on a clash, and saves the same place once", async () => {
    await savePlace(root, film, lift);
    expect(await savePlace(root, film, lift)).toBe("lift-shaft");
    write("lift-shaft", "another lift");
    expect(await savePlace(root, film, lift)).toBe("lift-shaft-2");
    expect(JSON.parse(readFileSync(path.join(root, "places-kept", "lift-shaft-2", "meta.json"), "utf8")).spec.name).toBe("lift-shaft-2");
  });
  it("never saves under a built-in name", async () => {
    write("kitchen", "my kitchen");
    expect(await savePlace(root, film, { ...lift, name: "kitchen" })).toBe("kitchen-2");
  });
  it("saves nothing without code or a readable entry", async () => {
    expect(await savePlace(root, film, { ...lift, name: "clinic" })).toBeNull();
    write("clinic", "clinic code", { stand: "here" });
    expect(await savePlace(root, film, { ...lift, name: "clinic" })).toBeNull();
  });
  it("copies a kept place into a film, and never overwrites", async () => {
    await savePlace(root, film, lift);
    const other = path.join(root, "film2");
    const got = await copySavedPlace(root, "lift-shaft", other);
    expect(got?.spec).toEqual(lift);
    expect(readFileSync(path.join(other, "places", "lift-shaft.js"), "utf8")).toBe("lift code");
    expect(JSON.parse(readFileSync(path.join(other, "places", "lift-shaft.json"), "utf8"))).toEqual(entry);
    writeFileSync(path.join(other, "places", "lift-shaft.js"), "edited");
    expect(await copySavedPlace(root, "lift-shaft", other)).toBeNull();
    expect(readFileSync(path.join(other, "places", "lift-shaft.js"), "utf8")).toBe("edited");
    expect(await copySavedPlace(root, "../x", other)).toBeNull();
    expect(existsSync(path.join(other, "places", "kitchen.js"))).toBe(false);
    expect(await copySavedPlace(root, "kitchen", other)).toBeNull();
  });
  it("placeFits", () => {
    expect(placeFits(lift, { ...lift, mounts: ["car-rails"], covers: [], anchors: ["car-top"] })).toBe(true);
    expect(placeFits(lift, { ...lift, anchors: ["car-top", "landing"] })).toBe(false);
    expect(placeFits(lift, { ...lift, covers: ["door"] })).toBe(false);
  });
});
