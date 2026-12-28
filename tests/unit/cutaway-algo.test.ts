import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { raceAt, racePlaces, statesOf, stepAt } from "../../engine-kit/anything-3d/starter-cutaway/algo.js";
import { shot } from "../../engine-kit/anything-3d/starter-cutaway/shot.js";

// The steps of the code that ran move the thing, its counter and the race.
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- three ships no types
type Any = any;

const page = vi.hoisted(() => {
  const step = (n: number, count = 1) => ({ look: [String(n)], out: [String(n)], count });
  return { default: { processes: [], words: null, shots: { s01: { line: "n01" }, s05: { line: "n05" } }, scales: {}, algo: {
    start: { items: ["0", "1", "2", "3", "4", "5"], link: { "0": "1" }, value: { "0": 9 }, at: {} },
    fast: [step(0), step(1, 0), step(2)], plain: [step(0), step(1), step(2), step(3), step(4), step(5)], unit: "doors opened", hero: true,
    code: { lines: ["while a:", "    b"], light: [0, 1], note: "Half goes" },
  } } };
});
vi.mock("../../engine-kit/anything-3d/starter-cutaway/board.js", () => page);
vi.mock("../../engine-kit/anything-3d/starter-cutaway/places.js", () => ({
  backdrop: (_n: string, far: Any) => { const g = new THREE.Group(); far.add(g); return Object.assign(g, { camera: { pos: [0, 1, 6], look: [0, 0.5, 0] }, near: new THREE.Group(), anchors: [], anchor: () => [0, 0, 0], path: () => null }); },
}));

const boys = vi.hoisted(() => ({ placed: [] as Any[], keys: [] as Any[], played: [] as number[], spots: [] as Any[] }));
vi.mock("../../engine-kit/anything-3d/starter-cutaway/coder.js", () => ({
  loadCoder: async () => ({ makeCoder: (parent: Any) => { const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.3))); parent.add(root); return { root, place: (p: Any) => { boys.placed.push(p); root.position.set(...(p.at as [number, number, number])); }, play: (_k: Any, t: number) => { boys.played.push(t); } }; } }),
  heroSpot: (_b: Any, spots: Any) => { boys.spots = spots; return { at: [3, 0, 0], turn: 0, side: 1, row: "side" }; },
  heroKeys: (_s: Any, o: Any, spot: Any) => { boys.keys.push({ ...o, first: spot(o.from + 1) }); return [{ t: 0 }]; },
}));

const start = page.default.algo.start;
describe("statesOf: the thing after each step", () => {
  it("adds up out, done, link, value and at, but not look", () => {
    const s = statesOf(start, [
      { look: ["1"], out: ["0"], count: 1 },
      { look: ["2"], done: ["2"], link: { "0": null }, value: { "0": 3 }, at: { "1": "left" }, count: 0 },
      { out: ["3"], link: { "1": "2" }, count: 1 },
    ]);
    expect(s).toHaveLength(4);
    expect(s[0]).toMatchObject({ link: { "0": "1" }, value: { "0": 9 }, count: 0 });
    expect(s[0].look.size + s[0].out.size + s[0].done.size).toBe(0);
    expect([...s[2].look]).toEqual(["2"]);
    expect([...s[3].look]).toEqual([]);
    expect([...s[3].out]).toEqual(["0", "3"]);
    expect([...s[3].done]).toEqual(["2"]);
    expect(s[3]).toMatchObject({ link: { "0": null, "1": "2" }, value: { "0": 3 }, at: { "1": "left" }, count: 2 });
    expect(s[1].link).toEqual({ "0": "1" }); // an earlier state is not changed by a later step
    expect(start.link).toEqual({ "0": "1" });
  });
  it("a search that finds nothing ends with nothing found", () => {
    expect(statesOf(start, [{ look: ["0"], out: ["0"], count: 1 }]).at(-1).done.size).toBe(0);
  });
});

describe("stepAt: which step runs at u", () => {
  it("lands the last step on the word and holds there", () => {
    for (const u of [0.7, 0.8, 1]) expect(stepAt(u, { from: 0, to: 6, span: [0.05, 0.7] })).toEqual({ i: 5, k: 1 });
  });
  it("starts from the first state, moves in the first 60% of each step and then holds", () => {
    const at = (u: number) => stepAt(u, { from: 2, to: 4, span: [0, 1] });
    expect(at(0)).toEqual({ i: 2, k: 0 });
    expect(at(0.15).k).toBeCloseTo(0.5);
    expect(at(0.31)).toEqual({ i: 2, k: 1 });
    expect(at(0.49)).toEqual({ i: 2, k: 1 });
    expect(at(0.65).i).toBe(3);
  });
  it("holds a run of no steps still", () => { for (const u of [0, 0.5, 1]) expect(stepAt(u, { from: 3, to: 3, span: [0, 1] })).toEqual({ i: 3, k: 0 }); });
});

describe("the race", () => {
  const span = [0.1, 0.9] as const;
  it("both ways take the same time for one step, and the shorter one waits at its end", () => {
    for (const u of [0.15, 0.2, 0.3]) { const r = raceAt(u, { fast: 3, plain: 12, span }); expect(r.fast).toEqual(r.plain); }
    const later = raceAt(0.6, { fast: 3, plain: 12, span });
    expect(later.fast).toEqual({ i: 2, k: 1 });
    expect(later.plain.i).toBe(7);
    expect(raceAt(0.9, { fast: 3, plain: 12, span }).plain).toEqual({ i: 11, k: 1 });
  });
  it("the copies never touch, and both stand on the ground", () => {
    for (const size of [[1, 3, 0.5], [2, 2, 2], [6, 1, 1], [0.01, 0.002, 0.004]] as Array<[number, number, number]>) {
      const [a, b] = racePlaces(size) as [number[], number[]];
      expect([a[1], b[1]]).toEqual([0, 0]);
      expect(Math.abs(a[0]! - b[0]!) > size[0] || Math.abs(a[2]! - b[2]!) > size[2]).toBe(true);
    }
    expect((racePlaces([1, 3, 0.5]) as number[][])[0]![0]).toBeLessThan(0); // the plain way stands on the left
  });
});

/** The parts of the kit a shot touches, with real three.js, and an object that acts. */
function kit() {
  const counters: Array<{ word: string; at?: number[]; name?: string; values: number[]; shown: boolean[] }> = [];
  const f = {
    THREE, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.01, 500), fit() {}, labels: [], words: [], label() {},
    gauge: () => ({ set() {}, show() {} }),
    counter: (word: string, o: { at?: number[]; name?: string } = {}) => { const c = { word, ...o, values: [] as number[], shown: [] as boolean[] }; counters.push(c); return { set: (n: number) => c.values.push(n), show: (on: boolean) => c.shown.push(on) }; },
  };
  const s = { f, group: new THREE.Group(), far: new THREE.Group(), look: {}, moves: {}, wordU: () => 0.6 as number | null };
  f.scene.add(s.group);
  const steps: Array<{ copy: number; out: number; to: number; k: number }> = [], starts: Any[] = [];
  let copies = 0;
  const make = (_f: unknown, parent: Any, begin: Any) => {
    const copy = copies++, group = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.4));
    body.position.y = 1;
    group.add(body);
    parent.add(group);
    starts.push(begin);
    return { group, parts: { body }, set() {}, paths: {}, step: (a: Any, b: Any, k: number) => { steps.push({ copy, out: a.out.size, to: b.out.size, k }); body.scale.y = Math.max(0.01, 1 - (a.out.size + (b.out.size - a.out.size) * k) / 6); }, spot: () => [0, 0, 0] };
  };
  return { s, make, steps, starts, counters };
}
const quiet = <T,>(run: () => T): T => { const e = vi.spyOn(console, "error").mockImplementation(() => undefined); try { return run(); } finally { e.mockRestore(); } };
const camera = { pos: [0, 1, 8], look: [0, 1, 0] };

describe.skipIf(!THREE)("a shot that runs steps", () => {
  const said = (k: ReturnType<typeof kit>, o: object = {}) => ({ id: "s05", place: "yard", objects: { rack: { make: k.make, state: {} } }, focus: ["rack"], camera, run: { way: "plain", from: 1, to: 4 }, ...o });
  it("gives the thing its start, its steps, and the same picture whatever was drawn before", () => {
    const k = kit(), r = shot(k.s, said(k));
    expect(k.starts).toEqual([start]);
    const at = (u: number) => { k.steps.length = 0; r.animate(u); return k.steps.at(-1); };
    const first = at(0.5);
    at(0.2); at(0.95);
    expect(at(0.5)).toEqual(first);
    expect(at(0)).toMatchObject({ out: 1, to: 2, k: 0 });
    expect(at(0.6)).toMatchObject({ out: 3, to: 4, k: 1 });
    expect(at(1)).toMatchObject({ out: 3, to: 4, k: 1 });
    expect(r.run).toBe(true);
  });
  it("counts when a step lands, and never a step that is not counted", () => {
    const k = kit(), r = shot(k.s, said(k, { run: { way: "fast", from: 0, to: 3 } }));
    expect(k.counters).toHaveLength(1);
    expect(k.counters[0]!.word).toBe("doors opened");
    const values = Array.from({ length: 41 }, (_, i) => { k.counters[0]!.values.length = 0; r.animate(i / 40); return k.counters[0]!.values.at(-1)!; });
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(2);
    expect(values.every((v, i) => !i || v >= values[i - 1]!)).toBe(true);
  });
  it("starts the film's first shot at once", () => {
    const k = kit(), r = shot(k.s, said(k, { id: "s01", run: { way: "plain", from: 0, to: 6 } }));
    r.animate(0.04);
    expect(k.steps.at(-1)!.k).toBeGreaterThan(0);
  });
  it("finds the camera on the thing as it starts, and a still shows the end of the run", () => {
    const k = kit();
    let from: number | null = null;
    const found = quiet(() => shot(k.s, said(k, { camera: undefined, still: true, run: { way: "plain", from: 0, to: 5 } })));
    from = Math.hypot(...found.camera.pos.map((v: number, i: number) => v - found.camera.look[i]));
    expect(k.steps.at(-1)).toMatchObject({ out: 4, to: 5, k: 1 });
    expect(k.counters[0]!.values.at(-1)).toBe(5);
    expect(found.animate).toBeUndefined();
    const whole = kit(), all = quiet(() => shot(whole.s, said(whole, { camera: undefined, still: true, run: { way: "plain", from: 0, to: 0 } })));
    expect(from).toBeCloseTo(Math.hypot(...all.camera.pos.map((v: number, i: number) => v - all.camera.look[i])), 3);
  });
  it("follows the steps from the front, and does not look down only to get rid of a plain wall", () => {
    const steep = (o: object) => {
      const k = kit(), wall = new THREE.Mesh(new THREE.BoxGeometry(60, 60, 0.1));
      wall.position.set(0, 30, -3);
      k.s.far.add(wall);
      for (const [i, x] of [-7.5, -2.5, 2.5, 7.5].entries()) { const tile = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 30)); tile.name = `tile-${i}`; tile.position.set(x, -0.05, 10); k.s.far.add(tile); }
      const { pos, look } = quiet(() => shot(k.s, said(k, { camera: undefined, ...o }))).camera as { pos: number[]; look: number[] };
      return Math.atan2(pos[1]! - look[1]!, Math.hypot(pos[0]! - look[0]!, pos[2]! - look[2]!));
    };
    expect(steep({})).toBeLessThan(0.45);
    expect(steep({ run: undefined })).toBeGreaterThan(0.6); // any other shot still may
  });
  it("shows no counter before anything is counted", () => {
    const k = kit();
    shot(k.s, said(k, { run: { way: "plain", from: 0, to: 0 } }));
    expect(k.counters).toHaveLength(0);
  });
  it("has a counter or a gauge, never both, and needs a thing that acts", () => {
    const k = kit(), gauge = k.s.f.gauge;
    expect(() => shot(k.s, said(k, { extra: (_m: unknown, s: Any) => { s.f.gauge("Heat"); } }))).toThrow(/s05.*counter.*gauge/);
    expect(k.s.f.gauge).toBe(gauge);
    const still = () => { const m = k.make(null, k.s.group, null); return { ...m, step: undefined }; };
    expect(() => shot(k.s, said(k, { objects: { rack: { make: still, state: {} } } }))).toThrow(/s05.*step/);
  });
  it("races two copies from one make function, each with its own counter and name", () => {
    const k = kit(), r = shot(k.s, said(k, { run: { way: "both" }, labels: { "One by one": "rack/plain", "The middle way": "rack/fast" }, move: "push-in" }));
    expect(k.starts).toHaveLength(2);
    const [one, two] = r.objects.map((o: Any) => new THREE.Box3().setFromObject(o));
    expect(one.intersectsBox(two)).toBe(false);
    expect(k.counters.map((c) => c.name)).toEqual(["One by one", "The middle way"]);
    r.animate(1);
    expect(k.counters.map((c) => c.values.at(-1))).toEqual([6, 2]);
    r.animate(0);
    expect(k.counters.map((c) => c.values.at(-1))).toEqual([0, 0]);
    const [a, b] = k.counters.map((c) => c.at!);
    expect(Math.abs(a![0]! - b![0]!) >= 300 || Math.abs(a![1]! - b![1]!) >= 200).toBe(true);
    for (const at of [a!, b!]) { expect(at[0]).toBeGreaterThanOrEqual(150); expect(at[0]).toBeLessThanOrEqual(930); expect(at[1]).toBeGreaterThan(0.2 * 1920); }
  });
  it("puts the boy by the thing, in the picture, pointing at what the steps look at", () => {
    boys.placed.length = boys.keys.length = boys.played.length = 0;
    const k = kit();
    const alone = quiet(() => shot(k.s, said(k, { camera: undefined }))), k2 = kit();
    const r = quiet(() => shot({ ...k2.s, seconds: () => 5 } as Any, said(k2, { camera: undefined, hero: { mood: "worried" } })));
    const far = (c: Any) => Math.hypot(...c.pos.map((v: number, i: number) => v - c.look[i]));
    expect(far(r.camera)).toBeGreaterThan(far(alone.camera) * 1.2); // the camera took him in
    expect(boys.placed.at(-1)).toMatchObject({ at: [3, 0, 0], arm: "L" });
    expect(boys.keys.at(-1)).toMatchObject({ from: 1, to: 4, dur: 5, mood: "worried", first: [0, 0, 0] });
    expect(boys.spots).toHaveLength(3);
    r.animate(0.5);
    expect(boys.played.at(-1)).toBeCloseTo(2.5);
    expect(r.objects).toHaveLength(1); // he is not one of the shot's objects
  });
  it("takes its steps from the storyboard, whatever its own file says", () => {
    const algo = page.default.algo as Any;
    algo.runs = { s05: { way: "fast", from: 0, to: 0 } };
    const k = kit(), r = quiet(() => shot(k.s, said(k, { hero: { mood: "calm" } })));
    expect(r.run).toBe(true);
    expect(boys.keys.at(-1)).toMatchObject({ from: 0, to: 0 });
    delete algo.runs;
  });
  it("has no boy where the shot asks for none", () => {
    boys.placed.length = 0;
    const k = kit();
    shot(k.s, said(k));
    expect(boys.placed).toHaveLength(0);
  });
  it("the code card shows the code that ran, whatever the shot says", () => {
    const k = kit();
    expect(shot(k.s, { id: "s05", place: "yard", card: { layout: "code", items: ["x = 1"] } }).card).toEqual({ layout: "code", items: ["x = 1"], ...page.default.algo.code });
  });
});
