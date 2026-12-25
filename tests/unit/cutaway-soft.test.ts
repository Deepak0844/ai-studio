import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("soft moves", async () => {
  const soft = await import("../../engine-kit/anything-3d/starter-cutaway/soft.js");
  const { openCuts } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
  const f = { THREE, renderer: null };
  type Obj = InstanceType<typeof THREE.Object3D>;
  /** A part: a box w x h x d standing on y = 0, with enough segments to bend. */
  const part = (w = 0.2, h = 1, d = 0.2) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 24, 4), new THREE.MeshStandardMaterial({ color: "#888888" }));
    m.position.y = h / 2;
    g.add(m);
    g.updateMatrixWorld(true);
    return g;
  };
  const box = (o: Obj) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
  const size = (o: Obj) => box(o).getSize(new THREE.Vector3());
  const verts = (o: Obj) => { const out: number[] = []; o.traverse((m: Obj & { isMesh?: boolean; geometry?: { attributes: { position: { array: ArrayLike<number> } } } }) => { if (m.isMesh && m.name !== "cut-face") out.push(...Array.from(m.geometry!.attributes.position.array, Number)); }); return out.map((v) => v.toFixed(5)).join(); };

  it("squeeze keeps the volume", () => {
    const p = part(0.4, 1, 0.4);
    const before = size(p), s = soft.squeeze(f, p, { axis: "y", to: 0.6 });
    s.set(1);
    const after = size(p);
    expect(after.y).toBeCloseTo(before.y * 0.6, 3);
    expect(after.x * after.y * after.z).toBeCloseTo(before.x * before.y * before.z, 2);
    expect(box(p).min.y).toBeCloseTo(0, 5); // it stays standing where it stood
  });
  it("bend keeps the base and moves the tip", () => {
    const p = part(0.2, 1, 0.2);
    const mesh = p.children[0] as Obj & { geometry: { attributes: { position: { count: number; getY(i: number): number; getX(i: number): number } } } };
    const s = soft.bend(f, p, { axis: "y", angle: 60 });
    const pos = mesh.geometry.attributes.position; // read after: a soft move gives the part its own copy of its shape
    const baseBefore = Array.from({ length: pos.count }, (_, i) => i).filter((i) => pos.getY(i) < -0.49).map((i) => [pos.getX(i) + 0, pos.getY(i)]);
    s.set(1);
    const baseAfter = Array.from({ length: pos.count }, (_, i) => i).filter((i) => pos.getY(i) < -0.49).map((i) => [pos.getX(i) + 0, pos.getY(i)]);
    expect(baseAfter).toEqual(baseBefore);
    // The top face turned: its two x edges (as they were at rest) now differ in height by sin(60°) of its width.
    const was = (mesh as unknown as { userData: { rest: Float32Array } }).userData.rest;
    const top = Array.from({ length: pos.count }, (_, i) => i).filter((i) => was[i * 3 + 1]! > 0.49);
    const lo = top.reduce((a, b) => (was[b * 3]! < was[a * 3]! ? b : a)), hi = top.reduce((a, b) => (was[b * 3]! > was[a * 3]! ? b : a));
    const turn = Math.atan2(Math.abs(pos.getY(hi) - pos.getY(lo)), Math.abs(pos.getX(hi) - pos.getX(lo))) * 180 / Math.PI;
    expect(Math.abs(turn - 60)).toBeLessThan(3);
  });
  it("two moves on one part add up, in any order of setting, and each lets go on its own", () => {
    const p = part(0.2, 1, 0.2), across = soft.swell(f, p, { to: 1.5 }), down = soft.squeeze(f, p, { axis: "y", to: 0.5 });
    const start = verts(p);
    across.set(1); down.set(1);
    const both = verts(p), tall = size(p).y;
    expect(tall).toBeCloseTo(1 * 1.5 * 0.5, 1); // grown, then squeezed: not only the last one
    down.set(0); across.set(0);
    expect(verts(p)).toEqual(start);
    down.set(1); across.set(1);
    expect(verts(p)).toEqual(both);
    down.set(0);
    expect(size(p).y).toBeCloseTo(1.5, 3);
  });
  it("swell grows the part about its middle", () => {
    const p = part(0.2, 0.2, 0.2);
    const mid = box(p).getCenter(new THREE.Vector3());
    soft.swell(f, p, { to: 1.4 }).set(1);
    expect(size(p).x).toBeCloseTo(0.28, 3);
    expect(box(p).getCenter(new THREE.Vector3()).distanceTo(mid)).toBeLessThan(1e-6);
  });
  it("split shows two closed halves apart", () => {
    const p = part(0.4, 0.4, 0.4), whole = new THREE.Group();
    whole.add(p);
    const s = soft.split(f, p, { axis: "x", gap: 0.3 });
    s.set(1);
    const halves = s.halves as Obj[];
    expect(halves).toHaveLength(2);
    const apart = Math.abs(box(halves[1]!).getCenter(new THREE.Vector3()).x - box(halves[0]!).getCenter(new THREE.Vector3()).x);
    expect(apart).toBeGreaterThanOrEqual(0.29 * 0.4);
    expect(openCuts({ group: whole, parts: { lump: p } }, ["lump"])).toEqual([]);
  });
  it("melt keeps the base on its plane", () => {
    const p = part(0.4, 1, 0.4);
    const before = size(p);
    soft.melt(f, p, { sag: 0.5 }).set(1);
    const b = box(p);
    expect(b.min.y).toBeCloseTo(0, 5);
    expect(b.max.y).toBeCloseTo(0.5, 2);
    expect(size(p).x).toBeGreaterThan(before.x);
  });
  it("each soft move gives the same shape for the same u", () => {
    for (const make of [(p: Obj) => soft.squeeze(f, p, {}), (p: Obj) => soft.bend(f, p, {}), (p: Obj) => soft.swell(f, p, {}), (p: Obj) => soft.melt(f, p, {})]) {
      const p = part(), s = make(p);
      s.set(0.4);
      const one = verts(p);
      s.set(0.9);
      s.set(0.4);
      expect(verts(p)).toBe(one);
      s.set(0);
      expect(verts(p)).toBe(verts(part()));
    }
    const p = part(), s = soft.split(f, p, {}), at = () => (s.halves as Obj[]).map((h) => h.position.toArray().join()).join();
    s.set(0.4);
    const one = at();
    s.set(0.9);
    s.set(0.4);
    expect(at()).toBe(one);
  });
});
