import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { drawObject } from "@/server/mango/object-draw";
import type { ObjectSpec } from "@/server/mango/storyboard";

const spec: ObjectSpec = { name: "wheel", what: "a ring and a hub", size: [1, 1, 0.1], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [{ name: "spin", part: "rim", how: "turn", what: "" }] };
let root: string, film: string, dir: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "objd-"));
  film = path.join(root, "film");
  dir = path.join(root, "page");
  mkdirSync(path.join(film, "objects"), { recursive: true });
  writeFileSync(path.join(film, "objects", "wheel.js"), "export function make() {}");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("drawing one object alone", () => {
  it("lays the app's page, the one object file and its spec, draws three views and three frames a move, and keeps its OBJECT lines", async () => {
    let asked: number[] = [];
    const got = await drawObject({ filmDir: film, dir, spec, draw: async (at, times) => {
      asked = times;
      expect(readFileSync(path.join(at, "index.html"), "utf8")).toContain("object-check.js");
      expect(readFileSync(path.join(at, "objects", "wheel.js"), "utf8")).toBe("export function make() {}");
      expect(JSON.parse(readFileSync(path.join(at, "object.json"), "utf8")).name).toBe("wheel");
      expect(readdirSync(path.join(at, "app"))).toEqual(expect.arrayContaining(["kit.js", "layout.js", "object-check.js"]));
      expect(readFileSync(path.join(at, "look.js"), "utf8")).toContain("export default");
      return { files: times.map((t) => `t_${t}.jpg`), lines: ["draw: OBJECT wheel: rim does not touch ground", "noise", "x OBJECT wheel: rim does not touch ground"] };
    } });
    expect(asked).toEqual([0, 1, 2, 3, 4, 5]);
    expect(got.faults).toEqual(["OBJECT wheel: rim does not touch ground"]);
    expect(got.files).toHaveLength(6);
  });
  it("says to write the file when there is none", async () => {
    await expect(drawObject({ filmDir: film, dir, spec: { ...spec, name: "fan" }, draw: async () => ({ files: [], lines: [] }) })).rejects.toThrow("film/objects/fan.js");
  });
  it("refuses an object file that is a link", async () => {
    writeFileSync(path.join(root, "secret.js"), "secret");
    symlinkSync(path.join(root, "secret.js"), path.join(film, "objects", "fan.js"));
    await expect(drawObject({ filmDir: film, dir, spec: { ...spec, name: "fan" }, draw: async () => ({ files: [], lines: [] }) })).rejects.toThrow();
  });
  it("does not count missing pictures as a pass", async () => {
    await expect(drawObject({ filmDir: film, dir, spec, draw: async () => ({ files: [], lines: [] }) })).rejects.toThrow("pictures");
  });
  it("refuses invalid object names before touching the filesystem", async () => {
    await expect(drawObject({ filmDir: film, dir, spec: { ...spec, name: "../evil" }, draw: async () => ({ files: [], lines: [] }) })).rejects.toThrow("not allowed");
  });
});
