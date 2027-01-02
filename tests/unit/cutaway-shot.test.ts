import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { actionSpan, fitPose, flowPoints, placeTags, shot, spinTurns } from "../../engine-kit/anything-3d/starter-cutaway/shot.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- three ships no types
type Any = any;

vi.mock("../../engine-kit/anything-3d/starter-cutaway/places.js", () => ({
  backdrop: (name: string, far: Any, o: { near: Any }) => {
    const g = new THREE.Group();
    far.add(g);
    const near = new THREE.Group(), fence = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1));
    fence.position.set(6, 0.25, -6);
    near.add(fence);
    o.near.add(near);
    return Object.assign(g, { camera: { pos: [0, 1, 6], look: [0, 0.5, 0] }, near, anchor: () => [2, 0, 0], path: () => [[3, 0, 0], [4, 0, 0]], placeName: name });
  },
}));

const box = (x: number, y: number, z: number, s = 1) => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [x + (a * s) / 2, y + (b * s) / 2, z + (c * s) / 2])));
/** Where a point lands in the picture (0,0 top left) from a pose. */
const seen = (pose: { pos: number[]; look: number[] }, p: number[], fov = 30, aspect = 9 / 16) => {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.001, 1e6);
  cam.position.set(...(pose.pos as [number, number, number]));
  cam.lookAt(...(pose.look as [number, number, number]));
  cam.updateMatrixWorld(true);
  const n = new THREE.Vector3(...(p as [number, number, number])).project(cam);
  return [(n.x + 1) / 2, (1 - n.y) / 2] as const;
};

describe.skipIf(!THREE)("fitPose: a camera that fills the frame with what the shot is about", () => {
  it("fits things of any size, between the headline and the captions, from the side it is given", () => {
    for (const size of [0.02, 1, 300]) for (const dir of [[0, 0, 1], [0.6, 0.4, 0.7], [-1, 0.2, 0.1]]) {
      const points = box(size, 2 * size, -size, size), pose = fitPose(points, dir, { w: 0.8, h: 0.5 });
      const at = points.map((p) => seen(pose, p)), xs = at.map((a) => a[0]), ys = at.map((a) => a[1]);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      expect(Math.max(w / 0.8, h / 0.5)).toBeCloseTo(1, 1);
      expect(Math.min(...xs)).toBeGreaterThan(0.05);
      expect(Math.min(...ys)).toBeGreaterThan(0.15);
      expect(Math.max(...ys)).toBeLessThan(0.76);
      const back = pose.pos.map((v, i) => v - pose.look[i]!), n = Math.hypot(...back), d = Math.hypot(...dir);
      expect(back.reduce((sum, v, i) => sum + (v / n) * (dir[i]! / d), 0)).toBeCloseTo(1, 5);
    }
  });
  it("holds a flat thing and one point without dividing by nothing", () => {
    for (const points of [[[0, 0, 0], [1, 0, 0]], [[1, 1, 1]]]) expect(Object.values(fitPose(points, [0, 0, 1], {})).flat().every(Number.isFinite)).toBe(true);
  });
});

describe("the movement of a shot", () => {
  it("puts the middle of the action on the word, and ends it by 0.85", () => {
    for (const word of [0.2, 0.45, 0.6]) {
      const [a, b] = actionSpan(word) as [number, number];
      expect((a + b) / 2).toBeCloseTo(word);
    }
    for (const word of [0, 0.05, 0.84, 1]) {
      const [a, b] = actionSpan(word) as [number, number];
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(0.85);
      expect(b - a).toBeGreaterThanOrEqual(0.15);
    }
  });
  it("turns a running move whole turns over a shot, so the next shot starts where this one ends", () => {
    for (const [a, b] of [[0, 1], [1, 1], [0.3, 0.8], [1, 0]] as const) {
      const turns = spinTurns(a, b), end = (turns * (a + b)) / 2;
      expect(end).toBeCloseTo(Math.round(end));
      expect(end).toBeGreaterThanOrEqual(1);
    }
    expect(spinTurns(0, 0)).toBe(0);
  });
  it("joins a process's way through the objects and the place, in the order it passes them", () => {
    const paths: Record<string, number[][]> = { tap: [[0, 0, 0], [1, 0, 0]], yard: [[1, 0, 0], [2, 0, 0]] };
    expect(flowPoints(["tap/inlet", "tap/outlet", "yard"], (owner: string) => paths[owner] ?? null)).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
    expect(flowPoints(["nowhere"], () => null)).toEqual([]);
  });
});

/** The parts of the kit a shot touches, with real three.js. */
function kit() {
  const labels: Array<{ text: string; point: Any; dx: number }> = [];
  const f = {
    THREE, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.01, 500), fit() {}, labels: [], words: [],
    label: (text: string, point: Any, o: { dx: number }) => { labels.push({ text, point, dx: o.dx }); },
  };
  const s = { f, group: new THREE.Group(), far: new THREE.Group(), look: {}, moves: { pushIn: (c: unknown) => c }, wordU: () => 0.5 };
  f.scene.add(s.group);
  return { s, labels };
}
const gate = () => {
  const set = vi.fn();
  const make = (f: { THREE: typeof THREE }, parent: Any) => {
    const group = new THREE.Group(), post = new THREE.Mesh(new f.THREE.BoxGeometry(1, 1, 1)), arm = new THREE.Mesh(new f.THREE.BoxGeometry(2, 0.2, 0.2));
    post.position.y = 0.5;
    arm.position.set(1, 1.1, 0);
    group.add(post, arm);
    parent.add(group);
    return { group, parts: { post, arm }, set, paths: {} };
  };
  return { make, set };
};
const said = (id: string, o: object = {}) => ({ id, place: "yard", objects: {}, focus: [], headline: "Up", ...o });

describe("placeTags: where the labels sit", () => {
  const hits = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  it("keeps labels off each other, the headline, the steps and the captions, and inside the frame", () => {
    for (const at of [[540, 1240], [540, 400], [1000, 900], [60, 1300]]) {
      const tags = placeTags([{ text: "To the lungs", x: at[0]!, y: at[1]! }, { text: "Wall", x: at[0]! + 5, y: at[1]! + 5 }, { text: "To the body", x: at[0]! - 5, y: at[1]! }], { steps: true }).map((t: { x: number; y: number; w: number; h: number }) => t);
      for (const [i, t] of tags.entries()) {
        expect(t.x - t.w / 2).toBeGreaterThanOrEqual(0);
        expect(t.x + t.w / 2).toBeLessThanOrEqual(1080);
        expect(t.y - t.h / 2).toBeGreaterThan(0.19 * 1920);
        expect(t.y + t.h / 2).toBeLessThan(0.66 * 1920);
        for (const o of tags.slice(i + 1)) expect(hits(t, o)).toBe(false);
      }
    }
  });
});

describe.skipIf(!THREE)("shot(): one shot from what the storyboard says of it", () => {
  it("stands the objects in the place at the end of their moves, framed, with nothing moving, for the stills", () => {
    const { s, labels } = kit(), g = gate();
    const r = shot(s, said("s01", { still: true, objects: { gate: { ...g, state: { lift: [0.2, 1] } } }, focus: ["gate/arm"], labels: { "the arm": "gate/arm" }, camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    expect(g.set).toHaveBeenLastCalledWith("lift", 1);
    expect(r.animate).toBeUndefined();
    expect(r).toMatchObject({ headline: "Up", camera: { pos: [0, 1, 5], look: [1, 1, 0] } });
    expect(r.objects.map((o: Any) => o.name)).toEqual(["gate"]);
    expect(r.focus).toHaveLength(1);
    expect(labels).toHaveLength(1);
    expect(labels[0]!.point.x).toBeGreaterThan(0);
  });
  it("moves each object from its start to its end around the word once the stills are approved", () => {
    const { s } = kit(), g = gate();
    const r = shot(s, said("s01", { objects: { gate: { ...g, state: { lift: [0.2, 1], spin: [1, 1] }, runs: ["spin"] } }, focus: ["gate"], camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    const at = (u: number) => { g.set.mockClear(); r.animate(u); return Object.fromEntries(g.set.mock.calls) as Record<string, number>; };
    expect(at(0).lift).toBeCloseTo(0.2);
    expect(at(0.5).lift).toBeCloseTo(0.6);
    expect(at(0.9).lift).toBeCloseTo(1);
    expect(at(0).spin).toBeCloseTo(0);
    expect(at(1).spin! % 1).toBeCloseTo(0);
  });
  it("leaves out what belongs to another shot, through its moves too, and frames without it", () => {
    const { s } = kit(), g = gate();
    const make = (f: { THREE: typeof THREE }, parent: Any) => { const made = g.make(f, parent); return { ...made, set: () => { made.parts.post.visible = true; } }; };
    const r = shot(s, said("s03", { hide: ["gate/post"], objects: { gate: { make, state: { lift: [0, 1] } } }, focus: ["gate/arm"], camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    const post = r.objects[0].getObjectByName("post");
    expect(post.visible).toBe(false);
    r.animate(0.5);
    expect(post.visible).toBe(false);
    expect(r.hide).toEqual(["gate/post"]);
    expect(r.objects[0].getObjectByName("post").userData.away).toBe(true);
  });
  it("starts the film's opening failure at once, with its worst still on the word", () => {
    const { s } = kit(), g = gate();
    const r = shot({ ...s, wordU: () => 0.8, hookU: () => 0.4 }, said("s01", { objects: { gate: { ...g, state: { lift: [0, 1] } } }, focus: ["gate"], camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    const at = (u: number) => { g.set.mockClear(); r.animate(u); return g.set.mock.calls[0]![1] as number; };
    expect(at(0)).toBeCloseTo(0);
    expect(at(0.4)).toBeCloseTo(0.3);
    expect(at(0.9)).toBeCloseTo(1);
    const steps = Array.from({ length: 24 }, (_, k) => at((k + 1) / 24) - at(k / 24));
    expect((steps.indexOf(Math.max(...steps)) + 0.5) / 24).toBeGreaterThan(0.6);
  });
  it("opens the film close: a push-in would start the hook shot far away, so the camera goes round instead", () => {
    const { s } = kit(), g = gate(), pushIn = vi.fn((c: object) => c), orbit = vi.fn((c: object) => c);
    const opening = (hookU: () => number | null) => shot({ ...s, moves: { pushIn, orbit }, hookU }, said("s01", { move: "push-in", objects: { gate: { ...g, state: { lift: [0, 1] } } }, focus: ["gate"], camera: { pos: [0, 1, 5], look: [1, 1, 0] } })).animate(0);
    opening(() => 0.4);
    expect(pushIn).not.toHaveBeenCalled();
    expect(orbit).toHaveBeenCalled();
    opening(() => null);
    expect(pushIn).toHaveBeenCalled();
  });
  it("finds a camera when it is given none, and says which, so the app can write it down", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { s } = kit(), g = gate();
      const r = shot(s, said("s07", { still: true, objects: { gate: { ...g, state: {} } }, focus: ["gate"] }));
      const line = err.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("SHOT s07: camera found "))!;
      expect(JSON.parse(line.slice("SHOT s07: camera found ".length))).toEqual(r.camera);
      const [x, y] = seen(r.camera, [0.5, 0.6, 0]);
      expect(x).toBeGreaterThan(0.2); expect(x).toBeLessThan(0.8);
      expect(y).toBeGreaterThan(0.2); expect(y).toBeLessThan(0.75);
    } finally { err.mockRestore(); }
  });
  it("frames only what is drawn: a cover that is open and gone does not hold the camera back", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const far = (hidden: boolean) => {
        const { s } = kit(), g = gate();
        const make = (f: { THREE: typeof THREE }, parent: Any) => {
          const made = g.make(f, parent), cover = new THREE.Group();
          cover.add(new THREE.Mesh(new THREE.BoxGeometry(9, 9, 0.1)));
          cover.visible = !hidden;
          made.group.add(cover);
          return { ...made, parts: { ...made.parts, cover } };
        };
        const r = shot(s, said("s01", { still: true, objects: { gate: { make, state: {} } }, focus: ["gate/arm", "gate/cover"] }));
        return Math.hypot(...r.camera.pos.map((v: number, i: number) => v - r.camera.look[i]));
      };
      expect(far(true)).toBeLessThan(far(false) / 2);
    } finally { err.mockRestore(); }
  });
  it("points a label at one of many small copies where the copies are, not where the first was made", () => {
    const { s, labels } = kit(), g = gate();
    const make = (f: { THREE: typeof THREE }, parent: Any) => {
      const made = g.make(f, parent), grains = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial(), 4);
      for (let i = 0; i < 4; i++) grains.setMatrixAt(i, new THREE.Matrix4().makeTranslation(1 + i * 0.1, 1.5, 0.3));
      made.group.add(grains);
      return { ...made, parts: { ...made.parts, grains } };
    };
    shot(s, said("s01", { still: true, objects: { gate: { make, state: {} } }, focus: ["gate"], labels: { Grains: "gate/grains" }, camera: { pos: [0, 1, 6], look: [1, 1, 0] } }));
    expect(labels[0]!.point.y).toBeGreaterThan(1.4);
    expect(labels[0]!.point.x).toBeGreaterThan(0.9);
  });
  it("looks down into a box that is open at the top when its front hides what the shot is about", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { s } = kit();
      const make = (_: unknown, parent: Any) => {
        const group = new THREE.Group(), side = (w: number, d: number, x: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d)); m.position.set(x, 0.5, z); group.add(m); };
        side(1, 0.05, 0, 0.5); side(1, 0.05, 0, -0.5); side(0.05, 1, 0.5, 0); side(0.05, 1, -0.5, 0);
        const coin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5));
        coin.position.y = 0.4;
        group.add(coin);
        parent.add(group);
        return { group, parts: { coin }, set() {}, paths: {} };
      };
      const { camera } = shot(s, said("s01", { still: true, framing: "close-up", objects: { tray: { make, state: {} } }, focus: ["tray/coin"] }));
      const d = camera.pos.map((v: number, i: number) => v - camera.look[i]);
      expect(d[1] / Math.hypot(...d)).toBeGreaterThan(0.7);
    } finally { err.mockRestore(); }
  });
  it("uses the place's own camera for a shot with no object in it", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { s } = kit();
      expect(shot(s, said("s01", { still: true })).camera).toEqual({ pos: [0, 1, 6], look: [0, 0.5, 0] });
    } finally { err.mockRestore(); }
  });
  it("points two labels of one thing at two places on it", () => {
    const { s, labels } = kit(), g = gate();
    shot(s, said("s01", { still: true, objects: { gate: { ...g, state: {} } }, focus: ["gate"], labels: { One: "gate/arm", Two: "gate/arm" }, camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    expect(labels[0]!.point.distanceTo(labels[1]!.point)).toBeGreaterThan(0.3);
  });
  it("starts a push-in from as far back as is clear: never from behind a wall", () => {
    const start = (wallAt: number | null) => {
      const { s } = kit(), g = gate();
      s.moves = { pushIn: (c: { pos: number[]; look: number[] }, u: number) => ({ pos: [c.pos[0], c.pos[1], c.pos[2]! + 4 * (1 - u)], look: c.look }) } as never;
      if (wallAt !== null) { const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 0.2)); wall.position.z = wallAt; s.far.add(wall); }
      const r = shot(s, said("s01", { move: "push-in", objects: { gate: { ...g, state: {} } }, focus: ["gate"], camera: { pos: [0, 1, 5], look: [0, 1, 0] } }));
      return r.animate(0)?.camera?.pos[2] ?? 5;
    };
    expect(start(null)).toBeCloseTo(9);
    expect(start(7.5)).toBeCloseTo(7);
    expect(start(5.5)).toBeCloseTo(5);
  });
  it("stands a second object beside the first, never inside it", () => {
    const { s } = kit(), a = gate(), b = gate();
    const r = shot(s, said("s01", { still: true, objects: { gate: { ...a, state: {} }, sign: { ...b, state: {} } }, focus: ["gate"], camera: { pos: [0, 1, 5], look: [1, 1, 0] } }));
    const [one, two] = r.objects.map((o: Any) => new THREE.Box3().setFromObject(o));
    expect(one.intersectsBox(two)).toBe(false);
  });
  it("gives a card shot its card over the place, and no headline, focus or objects", () => {
    const { s } = kit(), card = { layout: "number", items: ["7"] };
    const r = shot(s, { id: "s02", place: "yard", card });
    expect(r).toEqual({ card, camera: { pos: [0, 1, 6], look: [0, 0.5, 0] } });
  });
});
