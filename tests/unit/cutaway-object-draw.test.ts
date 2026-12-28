import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layObjectPage } from "@/server/mango/anything-renderer";
import { drawObject, filmPlaces, objectTimes, objectViews } from "@/server/mango/object-draw";
import { mangoJobSchema, mangoRequestSchema } from "@/server/mango/jobs";
import type { ObjectSpec } from "@/server/mango/storyboard";
import { MAX_ASSET_BYTES } from "@/server/mango/sync";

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
  it("asks for every picture of an object with many moves in one go, so its page is opened once", async () => {
    const many: ObjectSpec = { ...spec, moves: Array.from({ length: 8 }, (_, i) => ({ name: `m${i}`, part: "rim", how: "turn", what: "" })) };
    const jobs: number[][] = [];
    const got = await drawObject({ filmDir: film, dir, spec: many, draw: async (_at, times) => { jobs.push(times); return { files: times.map((t) => `t_${t}.jpg`), lines: [] }; } });
    expect(jobs.map((j) => j.length)).toEqual([27]);
    expect(got.files).toHaveLength(27);
    expect(mangoRequestSchema.safeParse({ videoId: "01890f3e-1111-7222-8333-123456789abc", size: "720x1280", page: "object", job: { kind: "stills", times: jobs[0] } }).success).toBe(true);
  });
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
  it("gives where the parts are as built apart from the faults", async () => {
    const got = await drawObject({ filmDir: film, dir, spec, draw: async (_at, times) => ({ files: times.map((t) => `t_${t}.jpg`), lines: ["OBJECT wheel: rim does not touch ground", "OBJECT wheel: built rim 0,1,0 2x2x0.1; hub 0,1,0 0.2x0.2x0.2", "OBJECT wheel: built axle 0,1,0 0.1x0.1x1"] }) });
    expect(got.faults).toEqual(["OBJECT wheel: rim does not touch ground"]);
    expect(got.built).toEqual(["rim 0,1,0 2x2x0.1", "hub 0,1,0 0.2x0.2x0.2", "axle 0,1,0 0.1x0.1x1"]);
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

describe("the models an object loads", () => {
  const assets = () => { mkdirSync(path.join(film, "assets"), { recursive: true }); return path.join(film, "assets"); };
  it("brings the film's .glb models to the object page", async () => {
    writeFileSync(path.join(assets(), "fan.glb"), "glb");
    await layObjectPage(dir, film, spec);
    expect(existsSync(path.join(dir, "assets", "fan.glb"))).toBe(true);
  });
  it("leaves out a .glb that is a link or too large", async () => {
    writeFileSync(path.join(root, "secret"), "secret");
    symlinkSync(path.join(root, "secret"), path.join(assets(), "x.glb"));
    writeFileSync(path.join(assets(), "big.glb"), "");
    truncateSync(path.join(assets(), "big.glb"), MAX_ASSET_BYTES + 1);
    await layObjectPage(dir, film, spec);
    expect(existsSync(path.join(dir, "assets", "x.glb"))).toBe(false);
    expect(existsSync(path.join(dir, "assets", "big.glb"))).toBe(false);
  });
  it("does not follow an assets folder that is a link", async () => {
    mkdirSync(path.join(root, "outside"));
    writeFileSync(path.join(root, "outside", "y.glb"), "secret");
    symlinkSync(path.join(root, "outside"), path.join(film, "assets"));
    await layObjectPage(dir, film, spec);
    expect(existsSync(path.join(dir, "assets", "y.glb"))).toBe(false);
  });
});

describe("the views of an object from the shots that show its parts", () => {
  const places = {
    "car-wheel": { ready: true, camera: { pos: [0, 1, 2], look: [0, 1, 0] } },
    "car-footwell": { ready: true, camera: { pos: [0, 0, 1], look: [0, 0, 0] }, sides: { cabin: { camera: { pos: [0, 0, 1], look: [0, 0, 0] } }, engine: { camera: { pos: [0, 0, -3], look: [0, 0, 0] } } } },
    home: {},
  };
  const shot = (id: string, place: string, parts: string[], state?: Record<string, Record<string, [number, number]>>) => ({ id, kind: "subject" as const, place, parts, ...(state && { state }) });
  it("takes each shot that names one of the object's parts, with its ready place's camera direction and the shot's end state", () => {
    const board = { shots: [
      { id: "s01", kind: "card" as const, parts: ["caliper/piston"] },
      shot("s02", "car-wheel", ["caliper/piston", "disc", "caliper"]),
      shot("s03", "car-wheel", ["caliper"]), // the whole object: nothing inside named
      shot("s04", "home", ["caliper/pad"]), // a place with no known camera
      shot("s05", "car-footwell", ["caliper/pad", "lever/arm"], { caliper: { squeeze: [0.2, 0.9] } }),
    ] };
    expect(objectViews(board, "caliper", places)).toEqual([
      { id: "s02", place: "car-wheel", parts: ["piston"], from: [[0, 0, 1]], state: {} },
      { id: "s05", place: "car-footwell", parts: ["pad"], from: [[0, 0, 1], [0, 0, -1]], state: { squeeze: 0.9 } },
    ]);
  });
  it("knows the film's own new place once its file is there, beside the ready ones", async () => {
    const entry = { stand: [0, 0, 0], camera: { pos: [0, 1, 3], look: [0, 1, 0] }, about: "a yard", layers: {} };
    expect(await filmPlaces(film, "yard", places)).toEqual(places); // not built yet
    mkdirSync(path.join(film, "places"), { recursive: true });
    writeFileSync(path.join(film, "places", "yard.json"), "{");
    expect(await filmPlaces(film, "yard", places)).toEqual(places); // unreadable: the place check says so, not this
    writeFileSync(path.join(film, "places", "yard.json"), JSON.stringify(entry));
    const known = await filmPlaces(film, "yard", places);
    expect(objectViews({ shots: [shot("s06", "yard", ["caliper/pad"])] }, "caliper", known)).toEqual([{ id: "s06", place: "yard", parts: ["pad"], from: [[0, 0, 1]], state: {} }]);
    expect(await filmPlaces(film, undefined, places)).toEqual(places);
  });
  it("adds one picture for each view's camera after the moves", () => {
    const views = [{ id: "s02", place: "car-wheel", parts: ["rim"], from: [[0, 0, 1]], state: {} }, { id: "s05", place: "x", parts: ["rim"], from: [[0, 0, 1], [1, 0, 0]], state: {} }];
    expect(objectTimes(spec, views)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(objectTimes(spec)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(objectTimes({ ...spec, moves: [], acts: true })).toEqual([0, 1, 2, 3, 4, 5]); // its first, middle and last step
  });
  it("always has room for close views, those of parts not seen yet first, within one job's 32 pictures", () => {
    const seven = { ...spec, moves: Array.from({ length: 7 }, (_, i) => ({ name: `m${i}`, part: "rim", how: "turn" as const, what: "" })) };
    const views = [{ id: "s02", place: "car-wheel", parts: ["rim"], from: [[0, 0, 1]], state: {} }, { id: "s05", place: "x", parts: ["rim"], from: [[0, 0, 1], [1, 0, 0]], state: {} }];
    expect(objectTimes(seven, views)).toHaveLength(27); // 3 views + 3 frames of 7 moves + all 3 close pictures
    const eight = { ...seven, moves: [...seven.moves, { ...seven.moves[0]!, name: "m7" }] };
    const many = ["rim", "rim", "rim", "rim", "rim", "rim", "hub"].map((p, i) => ({ id: `s0${i + 1}`, place: "x", parts: [p], from: [[0, 0, 1]], state: {} }));
    expect(objectTimes(eight, many).slice(27)).toEqual([27, 28, 29, 30, 33]); // 5 left: the hub is not the one left out
    expect(objectTimes(spec, [...many, ...many])).toHaveLength(6 + 12);
    const five = { ...seven, moves: seven.moves.slice(0, 5) };
    expect(objectTimes(five, views)).toHaveLength(21); // 18 + all 3 view pictures
    const six = { ...seven, moves: seven.moves.slice(0, 6) };
    expect(objectTimes(six, views)).toHaveLength(24); // 21 + all 3
  });
  it("asks for times a drawing job accepts, with all its moves and views", () => {
    const seven = { ...spec, moves: Array.from({ length: 7 }, (_, i) => ({ name: `m${i}`, part: "rim", how: "turn" as const, what: "" })) };
    const views = [{ id: "s01", place: "car-wheel", parts: ["rim"], from: [[0, 0, 1]], state: {} }];
    expect(mangoJobSchema.safeParse({ kind: "stills", times: objectTimes(seven, [views[0]!, views[0]!, views[0]!, views[0]!]) }).success).toBe(true);
  });
  it("gives the page the views in object.json, and asks for their pictures", async () => {
    const views = [{ id: "s02", place: "car-wheel", parts: ["rim"], from: [[0, 0, 1]], state: {} }];
    let asked: number[] = [];
    const got = await drawObject({ filmDir: film, dir, spec, views, draw: async (at, times) => {
      asked = times;
      expect(JSON.parse(readFileSync(path.join(at, "object.json"), "utf8")).views).toEqual(views);
      return { files: times.map((t) => `t_${t}.jpg`), lines: [] };
    } });
    expect(asked).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(got).toMatchObject({ files: [0, 1, 2, 3, 4, 5].map((t) => `t_${t}.jpg`), close: ["t_6.jpg"] });
  });
});
