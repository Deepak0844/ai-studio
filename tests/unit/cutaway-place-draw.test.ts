import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { drawPlace, placeViews } from "@/server/mango/place-draw";
import type { PlaceSpec } from "@/server/mango/storyboard";

const lift: PlaceSpec = { name: "lift-shaft", about: "a lift shaft", mounts: ["car-rails"], covers: ["front-wall"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] };
const cam = (z: number) => ({ pos: [0, 1.5, z], look: [0, 1, 0] });
const entry = { stand: [0, 0, 0], camera: cam(5), about: "a lift shaft", anchors: { "car-top": [0, 2.2, 0] }, layers: { "car-rails": "mount", "front-wall": "cover", pit: "context" } };
let root: string, film: string, dir: string;
const write = (e: unknown = entry) => {
  writeFileSync(path.join(film, "places", "lift-shaft.js"), "export default () => ({})");
  writeFileSync(path.join(film, "places", "lift-shaft.json"), typeof e === "string" ? e : JSON.stringify(e));
};
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "placed-"));
  film = path.join(root, "film");
  dir = path.join(root, "page");
  mkdirSync(path.join(film, "places"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("drawing one new place alone", () => {
  it("looks from its camera, then from each side", () => {
    expect(placeViews({ ...entry, sides: { cabin: { camera: cam(3) }, engine: { camera: cam(-3) } } } as never)).toEqual([{ id: "camera", camera: cam(5) }, { id: "cabin", camera: cam(3) }, { id: "engine", camera: cam(-3) }]);
    expect(placeViews(entry as never)).toEqual([{ id: "camera", camera: cam(5) }]);
  });
  it("lays the page with the place in it, draws one picture a view, and keeps its PLACE lines", async () => {
    write({ ...entry, sides: { back: { camera: cam(-5) } } });
    let asked: number[] = [];
    const got = await drawPlace({ filmDir: film, dir, spec: lift, draw: async (at, times) => {
      asked = times;
      expect(readFileSync(path.join(at, "index.html"), "utf8")).toContain("place-check.js");
      expect(readdirSync(path.join(at, "app"))).toEqual(expect.arrayContaining(["place-check.js", "place-view.js", "framing.js", "places.js"]));
      expect(readdirSync(path.join(at, "app", "places"))).toContain("ready-lift-shaft.js");
      expect(readFileSync(path.join(at, "app", "places", "list.js"), "utf8")).toContain('["lift-shaft"]');
      const page = JSON.parse(readFileSync(path.join(at, "place.json"), "utf8"));
      expect(page.spec).toEqual(lift);
      expect(page.views.map((v: { id: string }) => v.id)).toEqual(["camera", "back"]);
      return { files: ["a.jpg", "b.jpg"], lines: ["PLACE lift-shaft: part beam has no role: name it in mounts, covers or context, or leave it out", "PLACE lift-shaft (view back): 31% of the picture is bare floor or sky: bring the camera in or fill the place round the subject", "some other line"] };
    } });
    expect(asked).toEqual([0, 1]);
    expect(got.files).toEqual(["a.jpg", "b.jpg"]);
    expect(got.faults).toEqual(["PLACE lift-shaft: part beam has no role: name it in mounts, covers or context, or leave it out", "PLACE lift-shaft (view back): 31% of the picture is bare floor or sky: bring the camera in or fill the place round the subject"]);
  });
  it("a missing place file", async () => {
    await expect(drawPlace({ filmDir: film, dir, spec: lift, draw: async () => ({ files: [], lines: [] }) })).rejects.toThrow("Write film/places/lift-shaft.js first.");
  });
  it("an entry that cannot be read is a fault, and nothing is drawn", async () => {
    write({ ...entry, stand: "here" });
    let drew = false;
    const got = await drawPlace({ filmDir: film, dir, spec: lift, draw: async () => { drew = true; return { files: [], lines: [] }; } });
    expect(drew).toBe(false);
    expect(got.faults[0]).toMatch(/^PLACE lift-shaft: film\/places\/lift-shaft\.json cannot be read: stand: /);
    write("{ not json");
    expect((await drawPlace({ filmDir: film, dir, spec: lift, draw: async () => ({ files: [], lines: [] }) })).faults[0]).toBe("PLACE lift-shaft: film/places/lift-shaft.json cannot be read: it is not valid JSON");
    rmSync(path.join(film, "places", "lift-shaft.json"));
    expect((await drawPlace({ filmDir: film, dir, spec: lift, draw: async () => ({ files: [], lines: [] }) })).faults[0]).toBe("PLACE lift-shaft: film/places/lift-shaft.json cannot be read: it is missing");
  });
});
