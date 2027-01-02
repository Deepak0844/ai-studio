import { describe, expect, it } from "vitest";
import { draftShots, foundCameras, moving, placeDrafts, retimed, usesShot, withCamera } from "@/server/mango/shot-drafts";
import { parseStoryboard, type Shot, type Storyboard } from "@/server/mango/storyboard";

const pump = {
  name: "hand-pump", what: "a hand pump with its body opened", size: [0.6, 1.5, 0.4],
  parts: [
    { name: "body", on: "ground", at: "in the middle", shape: "round shell, thicker round the lower chamber" },
    { name: "upper-tank", on: "body", at: "top of the body", shape: "small round chamber" },
    { name: "lower-tank", on: "body", at: "bottom of the body", shape: "tall round chamber" },
    { name: "spout", on: "body", at: "front", shape: "short bent tube" },
    { name: "well-water", on: "body", at: "inside", shape: "clear liquid", color: "#3a86c8" },
  ],
  moves: [{ name: "lift", part: "body", how: "slide", what: "up" }, { name: "swing", part: "spout", how: "turn", what: "round", runs: true }],
};
const shot = (o: Partial<Shot> = {}): Shot => ({ id: "s01", line: "n01", type: "cutaway", framing: "medium", place: "yard", shows: "the pump", startState: "at rest", action: "it lifts", endState: "up", moves: ["push-in"], causes: "a hand lifts it", parts: ["hand-pump/body", "hand-pump/lower-tank", "hand-pump/upper-tank", "hand-pump/spout"], headline: "It lifts", labels: [], learns: "it lifts", state: { "hand-pump": { lift: [0, 1], swing: [1, 1] } }, ...o } as Shot);
const board = (shots: Shot[], more: object = {}): Storyboard => parseStoryboard(JSON.stringify({
  world: { who: "a", start: "b", end: "c", places: "d" }, objects: [pump],
  processes: [{ name: "well-water", what: "water going up to the bucket", through: ["hand-pump/lower-tank", "hand-pump/upper-tank", "hand-pump/spout"], driver: "hand-pump/lift", direction: "up", unsure: [] }],
  shots, ...more,
}))!;
const file = (s: Shot, o = {}) => draftShots(board([s]), { n01: 3 }, o).files[`film/shots/${s.id}.js`]!;

describe("draftShots: the first version of every shot, from the storyboard", () => {
  it("writes the page, the look and one file a shot, each saying what the storyboard says", () => {
    const d = draftShots(board([shot(), shot({ id: "s02", line: "n02", framing: "close-up", moves: ["none"], flows: { "well-water": [0, 1] } } as Partial<Shot>)]), { n01: 3, n02: 2 });
    expect(Object.keys(d.files)).toEqual(["film/look.js", "film/shots/s01.js", "film/shots/s02.js", "film/index.html"]);
    const [one, two, page] = [d.files["film/shots/s01.js"]!, d.files["film/shots/s02.js"]!, d.files["film/index.html"]!];
    expect(one).toContain('import * as handPump from "../objects/hand-pump.js"');
    expect(one).toContain('state: {"lift":[0,1],"swing":[1,1]}, runs: ["swing"]');
    expect(one).toContain('move: "push-in"');
    expect(one).not.toContain("flows:");
    expect(two).toContain('flows: {"well-water":[0,1]}');
    expect(two).toContain('framing: "close-up"');
    expect(page).toContain('{"n01":0.2,"n02":3.5}');
    expect(page).toContain("window.DUR = 5.9;");
  });
  it("points each label at the part it names, by name, by what it is called and by where a process goes, each at its own part", () => {
    expect(file(shot({ labels: ["Top chamber", "Bottom chamber", "Spout"] }))).toContain('labels: {"Top chamber":"hand-pump/upper-tank","Bottom chamber":"hand-pump/lower-tank","Spout":"hand-pump/spout"}');
    expect(file(shot({ labels: ["To the bucket"] }))).toContain('"To the bucket":"hand-pump/spout"');
    expect(file(shot({ labels: ["Chamber", "Second chamber"] }))).toMatch(/"Chamber":"hand-pump\/(upper|lower)-tank","Second chamber":"hand-pump\/(?!.*\1)(upper|lower)-tank"/);
  });
  it("does not take a small word like the for a match, and says which label it could not place", () => {
    const d = draftShots(board([shot({ labels: ["The sky"] })]), { n01: 3 });
    expect(d.files["film/shots/s01.js"]).toContain('"The sky":null');
    expect(d.todo.join()).toContain('"The sky"');
  });
  it("gives each process one colour for the whole film: its own part's when the storyboard gives it one", () => {
    expect(draftShots(board([shot()]), { n01: 3 }).files["film/look.js"]).toContain('flows: {"well-water":"#3a86c8"}');
  });
  it("draws a card over the place of the shot before it", () => {
    const d = draftShots(board([shot(), shot({ id: "s02", line: "n02", place: undefined, parts: [], card: { layout: "number", items: ["7"] } } as unknown as Partial<Shot>)]), { n01: 3, n02: 2 });
    expect(d.files["film/shots/s02.js"]).toContain('"place":"yard"');
    expect(d.files["film/shots/s02.js"]).toContain('"card":{"layout":"number","items":["7"]}');
  });
  it("says what of an object belongs to other shots only, so it is not drawn here", () => {
    const mop = { ...pump, parts: [...pump.parts, { name: "mop", on: "ground", shape: "mop" }] };
    const b = board([shot(), shot({ id: "s02", line: "n02", parts: ["hand-pump/mop"] } as Partial<Shot>)], { objects: [mop] });
    const s01 = draftShots(b, { n01: 3, n02: 2 }).files["film/shots/s01.js"]!;
    expect(s01).toContain('hide: ["hand-pump/mop"]');
  });
  it("lists what it cannot do by itself: a person, a ready part, no place", () => {
    const d = draftShots(board([shot({ parts: ["hand-pump", "person", "phone"], place: "plain" })]), { n01: 3 }, { readyParts: ["phone"] });
    expect(d.todo.join("\n")).toMatch(/person[\s\S]*phone[\s\S]*real place/);
  });
});

describe("retimed: the page follows a new voice", () => {
  it("has the times a page written for that voice has, and keeps everything else", () => {
    const shots = [shot(), shot({ id: "s02", line: "n02" })];
    const page = (d: Record<string, number>) => draftShots(board(shots), d).files["film/index.html"]!;
    const mine = page({ n01: 3, n02: 2 }).replace("window.READY = true;", "window.READY = true; // the AI's own line");
    expect(retimed(mine, { n01: 4.5, n02: 1.25 })).toBe(page({ n01: 4.5, n02: 1.25 }).replace("window.READY = true;", "window.READY = true; // the AI's own line"));
  });

  it("takes no pause at the join when the last line runs into line 1, also after a new voice", () => {
    const page = (d: Record<string, number>) => draftShots(board([shot()]), d, { openEnd: true }).files["film/index.html"]!;
    expect(page({ n01: 3, n02: 2 })).toContain('const starts = {"n01":0.05,"n02":3.35};');
    expect(page({ n01: 3, n02: 2 })).toContain("window.DUR = 5.4;");
    expect(retimed(page({ n01: 3 }), { n01: 4 })).toBe(page({ n01: 4 }));
  });

  it("is null for a page whose times the app did not write", () => {
    expect(retimed("<script>window.DUR = 12;</script>", { n01: 3 })).toBeNull();
  });
});

describe("the cameras the page finds", () => {
  it("are taken out of the faults and written into the shot, once", () => {
    const r = foundCameras(['SHOT s01: camera found {"pos":[1,2,3],"look":[0,0,0]}', "SHOT s01: the focus is cut off by the frame"]);
    expect(r).toEqual({ cameras: { s01: '{"pos":[1,2,3],"look":[0,0,0]}' }, faults: ["SHOT s01: the focus is cut off by the frame"] });
    expect(withCamera(file(shot()), r.cameras.s01!)).toMatch(/camera: \{"pos":\[1,2,3\],"look":\[0,0,0\]\},\n {2}still: true,/);
  });
});

describe("moving: an approved still becomes a moving shot", () => {
  it("loses its still line and nothing else, once", () => {
    const text = file(shot()), after = moving(text)!;
    expect(text.replace("  still: true,\n", "")).toBe(after);
    expect(moving(after)).toBeNull();
  });
  it("leaves a shot that is not made with the kit's shot() alone", () => {
    expect(moving("export const place = () => ({\n  still: true,\n});\n")).toBeNull();
  });
});

describe("placeDrafts: written, drawn once, and the cameras written down", () => {
  const disk = () => { const files: Record<string, string> = {}; return { files, io: { write: async (r: string, t: string) => { files[r] = t; }, remove: async (r: string) => { delete files[r]; } } }; };
  it("keeps the cameras the page found in the shots, and hands on the other faults and what is left to do", async () => {
    const { files, io } = disk(), d = draftShots(board([shot({ labels: ["The sky"] })]), { n01: 3 });
    const got = await placeDrafts(d, { ...io, look: async () => ['SHOT s01: camera found {"pos":[1,2,3],"look":[0,0,0]}', "SHOT s01: the focus is cut off by the frame"] });
    expect(got).toEqual({ faults: ["SHOT s01: the focus is cut off by the frame"], todo: d.todo });
    expect(files["film/shots/s01.js"]).toContain('camera: {"pos":[1,2,3],"look":[0,0,0]},');
    expect(usesShot(files["film/shots/s01.js"]!)).toBe(true);
    expect(usesShot(moving(files["film/shots/s01.js"]!)!)).toBe(true);
  });
  it("leaves nothing behind when the page does not draw", async () => {
    const { files, io } = disk();
    expect(await placeDrafts(draftShots(board([shot()]), { n01: 3 }), { ...io, look: async () => null })).toBeNull();
    expect(files).toEqual({});
  });
});

describe("a shot with a planned camera", () => {
  it("is drafted looking at that one part, from that side", () => {
    const s = shot();
    const t = file({ ...s, on: s.parts[0], from: "left" } as Shot);
    expect(t).toContain(`focus: ["${s.parts[0]}"]`);
    expect(t).toContain('from: "left"');
  });
});

describe("a fix shown in its break's view", () => {
  const two = [shot({ on: "hand-pump/spout", from: "front" }), shot({ id: "s02", line: "n02", on: "hand-pump/spout", from: "front" })];
  const s02 = (fixes?: ReadonlySet<string>) => draftShots(board(two), { n01: 3, n02: 3 }, { fixes }).files["film/shots/s02.js"]!;
  it("is marked only where the script's turn puts it right", () => {
    expect(s02(new Set(["n02"]))).toContain("holds: true");
    expect(s02()).not.toContain("holds");
  });
});
