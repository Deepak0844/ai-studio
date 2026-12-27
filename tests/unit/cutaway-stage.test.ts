import { readFile, mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lay } from "@/server/mango/anything-renderer";
import { seedsFor } from "@/server/mango/seeds";
import { MOVES, shotTimes, type Shot } from "@/server/mango/storyboard";
import { shotAt } from "../../engine-kit/anything-3d/starter-cutaway/layout.js";
import * as moves from "../../engine-kit/anything-3d/starter-cutaway/moves.js";
import config from "../../engine-kit/anything-3d/starter-cutaway/render-config.js";
import { stage } from "../../engine-kit/anything-3d/starter-cutaway/stage.js";

const PARTS = path.resolve("engine-kit/anything-3d/parts");
const shots = [{ id: "s01", line: "n01" }, { id: "s02", line: "n01" }, { id: "s03", line: "n02" }];
const starts = { n01: 0, n02: 5 };

class Node {
  children: Node[] = [];
  visible = true;
  add(o: Node) { this.children.push(o); }
}
/** The parts of the kit the stage touches. */
function fakeKit() {
  const scene = new Node(), far = new Node();
  scene.add(far);
  const words: { style: { display: string } }[] = [];
  const labels: Record<"el" | "line" | "dot", { style: { display: string } }>[] = [];
  const el = () => ({ style: { display: "" } });
  const said: string[] = [];
  const f = {
    THREE: { Group: Node }, scene, far, words, labels,
    camera: { position: { set() {} }, lookAt() {} },
    headline: (t: string) => said.push(t), draw() {},
    label: () => { const l = { el: el(), line: el(), dot: el() }; words.push(l.el); labels.push(l); return l; },
    gauge: () => { const g = el(); words.push(g); return g; },
  };
  return { f, said };
}
const camera = { pos: [0, 0, 10], look: [0, 0, 0] };

describe("cutaway stage", () => {
  it("shows the same moment of the same shot as the app takes its still of", () => {
    shotTimes(shots as unknown as Shot[], starts, 8).forEach((t, i) => {
      const at = shotAt(shots, starts, 8, t);
      expect(at.index).toBe(i);
      expect(at.u).toBeCloseTo(0.9);
    });
    expect(shotAt(shots, { n01: 0.5, n02: 5 }, 8, 0)).toMatchObject({ index: 0, u: 0 });
    expect(shotAt(shots, starts, 8, 6)).toEqual({ index: 2, u: 1 / 3, since: 1, each: 3 });
  });

  it("shows only the current shot's things, however its file added them", () => {
    const { f, said } = fakeKit();
    const stray = new Node(), farStray = new Node();
    const render = stage(f, [
      { id: "s01", line: "n01", place: () => { f.scene.add(stray); f.far.add(farStray); f.label(); f.gauge(); return { camera, headline: "One" }; } },
      { id: "s02", line: "n02", place: () => ({ camera, headline: "Two" }) },
    ], starts, 8);
    render(6);
    expect([stray.visible, farStray.visible]).toEqual([false, false]);
    expect(f.words.map((w) => w.style.display)).toEqual(["none", "none"]);
    expect(f.labels[0]!.dot.style.display).toBe("none");
    expect(said.at(-1)).toBe("Two");
    render(1);
    expect(stray.visible).toBe(true);
    expect(f.words.map((w) => w.style.display)).toEqual(["", ""]);
  });

  it("poses and labels a shot but measures nothing when the app turned the checks off", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const live = config as { checks?: boolean };
    try {
      live.checks = false;
      const { f, said } = fakeKit();
      const render = stage({ ...f, THREE: { Group: Node, Raycaster: class {} } }, [
        { id: "s01", line: "n01", place: () => ({ camera, headline: "One", animate() {} }) },
        { id: "s02", line: "n02", place: () => ({ camera, headline: "Two" }) },
      ], starts, 8);
      for (let t = 0; t <= 8; t += 0.25) render(t);
      expect(said).toContain("One");
      expect(said.at(-1)).toBe("Two");
      expect(err).not.toHaveBeenCalled();
    } finally {
      delete live.checks;
      err.mockRestore();
    }
  });

  it("draws a shot's card and steps, clears them on the next shot, and does not judge a card's framing", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { f } = fakeKit();
      const shown: unknown[][] = [];
      const card = { layout: "steps", items: ["a", "b"] };
      const render = stage({ ...f, THREE: { Group: Node, Raycaster: class {} } }, [
        { id: "s01", line: "n01", place: () => ({ camera, card }) },
        { id: "s02", line: "n02", place: () => ({ camera, steps: ["mic", "chip"] }) },
        { id: "s03", line: "n03", place: () => ({ camera, card }) },
      ], { n01: 0, n02: 5, n03: 6 }, 8, {}, {}, () => ({ show: (c: unknown, st: unknown) => shown.push([c, st]) }));
      render(4.5);
      expect(shown.at(-1)).toEqual([card, undefined]);
      expect(err).not.toHaveBeenCalled(); // no "no focus" fault and no "same camera" fault for cards
      render(5.5);
      expect(shown.at(-1)).toEqual([undefined, ["mic", "chip"]]);
    } finally {
      err.mockRestore();
    }
  });

  it("says once, as a SHOT fault, when a shot has the same camera as the one before it", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { f } = fakeKit();
      const render = stage(f, [
        { id: "s01", line: "n01", place: () => ({ camera, headline: "One" }) },
        { id: "s02", line: "n02", place: () => ({ camera: { pos: [0, 0, 10], look: [0, 0, 0] }, headline: "Two" }) },
        { id: "s03", line: "n02", place: () => ({ camera: { pos: [0, 0, 4], look: [0, 0, 0] }, headline: "Three" }) },
      ], starts, 8);
      render(1); render(6); render(7);
      const said = err.mock.calls.map((c) => String(c[0]));
      expect(said).toHaveLength(1);
      expect(said[0]).toMatch(/^SHOT s02: has the same camera as s01/);
    } finally {
      err.mockRestore();
    }
  });

  it("says, as a SHOT fault, when the next shot in the same place looks the same", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { f } = fakeKit();
      const inPlace = (name: string, cam: { pos: number[]; look: number[] }) => ({ far }: { far: Node }) => {
        const backdrop = Object.assign(new Node(), { userData: { place: name } });
        far.add(backdrop);
        return { camera: cam, focus: [] };
      };
      const render = stage(f, [
        { id: "s01", line: "n01", place: inPlace("beach", { pos: [14.5, 9.5, 13], look: [1.6, 1.5, -1.5] }) },
        { id: "s02", line: "n01", place: inPlace("beach", { pos: [13, 10, 16.5], look: [3.7, 1.8, 0.3] }) },
      ], starts, 10);
      render(0);
      const said = err.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("looks the same"));
      expect(said).toEqual([expect.stringMatching(/^SHOT s02: looks the same as s01/)]);
    } finally {
      err.mockRestore();
    }
  });

  it("dissolves each cut between 3D shots: the shot before, as it ended, fades out while the new words fade in", () => {
    const { f, said } = fakeKit();
    const fades: number[] = [], snaps: number[] = [], heads: number[] = [], ends: number[] = [];
    const kit = { ...f, snap: () => snaps.push(1), fade: (k: number) => fades.push(k), headline: (t: string, k = 1) => { said.push(t); heads.push(k); } };
    const render = stage(kit, [
      { id: "s01", line: "n01", place: () => ({ camera, headline: "One", animate: (u: number) => { ends.push(u); } }) },
      { id: "s02", line: "n02", place: () => ({ camera, headline: "Two" }) },
    ], starts, 10);
    render(5.1); // 0.1 s into s02 (5 s long): the 0.3 s dissolve is a third through
    expect(snaps).toHaveLength(1);
    expect(ends.at(-1)).toBe(1); // s01 is drawn as it ended
    expect(fades.at(-1)).toBeGreaterThan(0.5);
    expect(heads.at(-1)).toBeLessThan(0.5);
    render(6);
    expect(snaps).toHaveLength(1);
    expect([fades.at(-1), heads.at(-1)]).toEqual([0, 1]);
    render(0.05); // the first shot has nothing before it
    expect(snaps).toHaveLength(1);
  });

  it("keeps the camera creeping in to the end of a shot, and exactly on the approved pose at the still", () => {
    const { f } = fakeKit();
    const at: number[][] = [];
    const render = stage({ ...f, camera: { position: { set: (...p: number[]) => at.push(p) }, lookAt() {} } }, [{ id: "s01", line: "n01", place: () => ({ camera }) }], { n01: 0 }, 10);
    for (const t of [0, 9, 9.5, 10]) render(t);
    const z = at.map((p) => p[2]!);
    expect(z[1]).toBeCloseTo(10); // u = 0.9: the still
    expect(z[0]! > z[1]! && z[1]! > z[2]! && z[2]! > z[3]!).toBe(true); // never still, not even after every move has ended
  });

  it("ends every move by 0.85 and holds the approved pose", () => {
    const pose = { pos: [3, 2, 12], look: [1, 0, 0] };
    const names = MOVES.filter((m) => m !== "none").map((m) => m.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()));
    for (const name of names) {
      const move = (moves as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!;
      const camera = ["pushIn", "pullOut", "orbit", "follow", "zoomThrough"].includes(name);
      for (const u of [0.85, 1]) {
        const got = camera ? move(pose, u) : move(u);
        if (camera) {
          const p = got as typeof pose;
          [...p.pos, ...p.look].forEach((v, i) => expect(v).toBeCloseTo([...pose.pos, ...pose.look][i]!));
        } else expect(got, name).toBe(1);
      }
      expect(camera ? move(pose, 0) : move(0), name).not.toEqual(camera ? pose : 1);
    }
  });

  it("has a file for every part it lists", async () => {
    const list = JSON.parse(await readFile(path.join(PARTS, "index.json"), "utf8")) as { name: string; what: string }[];
    expect(list.map((p) => p.name)).toEqual(expect.arrayContaining(["cable", "repeater", "phone", "shore", "seabed", "signal", "anchor"]));
    for (const p of list) expect(await readFile(path.join(PARTS, `${p.name}.js`), "utf8"), p.name).toContain("export function make(");
  });

  it("puts the stage, the moves and the parts beside the page and in the AI's reading copy", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "stage-"));
    await lay(dir, 3, false, true);
    expect(await readdir(path.join(dir, "app"))).toEqual(expect.arrayContaining(["stage.js", "moves.js", "parts"]));
    expect((await readdir(path.join(dir, "app", "parts"))).filter((f) => !f.endsWith(".js") && f !== "index.json")).toEqual([]);
    const scratch = await mkdtemp(path.join(tmpdir(), "seed-"));
    await seedsFor("film", scratch, "cutaway-3d", undefined, 3);
    const demo = path.join(scratch, "style", "demo");
    expect(await readdir(path.join(demo, "app", "parts"))).toEqual(expect.arrayContaining(["index.json", "cable.js"]));
    expect(await readdir(demo)).toEqual(expect.arrayContaining(["index.html", "look.js", "shots"]));
    expect(await readdir(path.join(scratch, "style"))).toContain("target.jpg"); // the pictures the look is held to
    expect(await readFile(path.join(demo, "shots", "s01.js"), "utf8")).toContain("export function place(");
    // a film's new place is built as the ready places are: the kit's tools and the kitchen to read (placeTask)
    expect(await readdir(path.join(demo, "app", "places"))).toEqual(expect.arrayContaining(["ready-kit.js", "ready-kitchen.js", "index.json"]));
  });
});
