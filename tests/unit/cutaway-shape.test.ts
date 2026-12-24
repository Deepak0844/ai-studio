import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

type Geometry = InstanceType<NonNullable<typeof THREE>["BufferGeometry"]>;
const f = { THREE };
const point = (g: Geometry, i: number) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i);
/** Ring j of a loft built with `sides` points per ring: its centre and its points. */
const ring = (g: Geometry, j: number, sides: number) => {
  const pts = Array.from({ length: sides }, (_, i) => point(g, j * sides + i));
  const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(sides);
  return { c, pts, mean: pts.reduce((s, p) => s + p.distanceTo(c), 0) / sides };
};

describe("noise", async () => {
  const { noise3, fbm3 } = await import("../../engine-kit/anything-3d/starter-cutaway/noise.js");
  it("noise is smooth and in range", () => {
    for (let i = 0; i < 1000; i++) {
      const x = i * 0.137, y = i * 0.071 - 3, z = Math.sin(i) * 5;
      const n = noise3(x, y, z);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(Math.abs(n - noise3(x + 1e-4, y, z))).toBeLessThan(1e-2);
      const b = fbm3(x, y, z);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
    }
    expect(noise3(0.3, 0.4, 0.5)).toBe(noise3(0.3, 0.4, 0.5));
  });
});

describe.skipIf(!THREE)("shapes from numbers", async () => {
  const shape = await import("../../engine-kit/anything-3d/starter-cutaway/shape.js");
  const rows = [[0, 0, 0, 0.1], [0, 0.3, 0, 0.14], [0.05, 0.6, 0, 0.08]];

  it("a loft is closed with round ends and open ends closed flat", () => {
    const g = shape.loft(f, rows);
    expect(shape.isClosed(g)).toBe(true);
    expect(shape.isClosed(shape.loft(f, rows, { round: [false, false] }))).toBe(true);
    expect(g.attributes.normal).toBeTruthy();
    const v = g.attributes.uv;
    let lo = 1, hi = 0;
    for (let i = 0; i < v.count; i++) { lo = Math.min(lo, v.getY(i)); hi = Math.max(hi, v.getY(i)); }
    expect(lo).toBe(0);
    expect(hi).toBe(1);
  });

  it("skins face outward, whichever way their rings run", () => {
    const out = (g: Geometry) => {
      g.computeBoundingBox();
      const mid = g.boundingBox!.getCenter(new THREE.Vector3()), p = point(g, 30);
      return new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 30).dot(p.sub(mid)) > 0;
    };
    expect(out(shape.loft(f, rows, { round: [false, false] }))).toBe(true);
    expect(out(shape.loft(f, rows))).toBe(true);
    expect(out(shape.surface(f, (a: number, v: number) => [Math.cos(a) * 0.2, v, Math.sin(a) * 0.2], { rows: 8, sides: 16 }))).toBe(true);
    expect(out(shape.surface(f, (a: number, v: number) => [Math.sin(a) * 0.2, v, Math.cos(a) * 0.2], { rows: 8, sides: 16 }))).toBe(true);
  });

  it("a row outline shapes its ring", () => {
    const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const g = shape.loft(f, [[0, 0, 0, 0.5, 0.5, square], [0, 1, 0, 0.5, 0.5, square]], { round: [false, false], sides: 40, steps: 8 });
    const { c, pts } = ring(g, 4, 40);
    const radius = (k: number) => pts[k]!.distanceTo(c);
    expect(radius(0)).toBeCloseTo(0.5, 3); // a = 0, the middle of a side
    expect(radius(5)).toBeCloseTo(Math.SQRT2 * 0.5, 3); // a = 45 degrees, the corner
  });

  it("outlines blend from row to row", () => {
    const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const circle = Array.from({ length: 64 }, (_, i) => [Math.cos((i / 64) * Math.PI * 2), Math.sin((i / 64) * Math.PI * 2)]);
    const g = shape.loft(f, [[0, 0, 0, 0.5, 0.5, circle], [0, 0.5, 0, 0.5, 0.5], [0, 1, 0, 0.5, 0.5, square]], { round: [false, false], sides: 40, steps: 8 });
    const at45 = (j: number) => { const r = ring(g, j, 40); return r.pts[5]!.distanceTo(r.c); };
    expect(at45(0)).toBeCloseTo(0.5, 2);
    expect(at45(8)).toBeCloseTo(Math.SQRT2 * 0.5, 2);
    expect(at45(6)).toBeGreaterThan(0.5 + 0.01);
    expect(at45(6)).toBeLessThan(Math.SQRT2 * 0.5 - 0.01);
  });

  it("a walled loft is a closed hollow shell", () => {
    const g = shape.loft(f, [[0, 0, 0, 0.5], [0, 1, 0, 0.5]], { wall: 0.05, sides: 40, steps: 8 });
    expect(shape.isClosed(g)).toBe(true);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
    const hits = new THREE.Raycaster(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1, 0, 0)).intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.distance).toBeCloseTo(0.45, 2); // the inner skin faces the hollow
    const inside = new THREE.Raycaster(new THREE.Vector3(0.475, 0.5, 0), new THREE.Vector3(1, 0, 0)).intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.BackSide })));
    expect(inside[0]!.distance).toBeCloseTo(0.025, 2); // inside the wall, the outer skin is a back face
  });

  it("ring radii follow the rows", () => {
    const g = shape.loft(f, [[0, 0, 0, 0.1], [0, 0.5, 0, 0.2], [0, 1, 0, 0.3]], { round: [false, false], sides: 24, steps: 32 });
    let last = 0;
    for (let j = 0; j <= 32; j++) {
      const { mean } = ring(g, j, 24);
      expect(mean).toBeGreaterThanOrEqual(last - 1e-6);
      last = mean;
    }
    expect(ring(g, 0, 24).mean).toBeCloseTo(0.1, 2);
    expect(ring(g, 32, 24).mean).toBeCloseTo(0.3, 2);
  });

  it("a round end meets a widening skin without a step", () => {
    const sides = 24;
    const g = shape.loft(f, [[0, 0, 0, 0.24], [0, 0.12, 0, 0.38], [0, 0.5, 0, 0.6]], { round: [true, false], sides, steps: 64 });
    const lastCap = ring(g, 9, sides).mean, firstBody = ring(g, 10, sides).mean;
    expect(lastCap).toBeLessThan(firstBody);
    expect(lastCap).toBeGreaterThan(firstBody * 0.97);
  });

  it("a flat skin ends with a short flat end", () => {
    const g = shape.loft(f, [[0, 0, 0, 0.45, 0.12], [0, 1, 0, 0.45, 0.12]], { sides: 24, steps: 16 });
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y - 1).toBeLessThanOrEqual(0.13);
    expect(-g.boundingBox!.min.y).toBeLessThanOrEqual(0.13);
  });

  it("frames do not twist on a bent path", () => {
    const sides = 24, steps = 200;
    const g = shape.loft(f, [[0, 0, 0, 0.05], [0.3, 0.3, 0.1, 0.05], [0, 0.6, 0.2, 0.05], [0.3, 0.9, 0, 0.05]], { round: [false, false], sides, steps });
    let prev = null as InstanceType<typeof THREE.Vector3> | null;
    for (let j = 0; j <= steps; j++) {
      const { c, pts } = ring(g, j, sides);
      const across = pts[0]!.clone().sub(c).normalize();
      if (prev) expect((Math.acos(Math.min(1, across.dot(prev))) * 180) / Math.PI).toBeLessThan(10);
      prev = across;
    }
  });

  it("a spun outline is closed and its bumps rise", () => {
    const cup = [[0, -0.04], [0.5, -0.02], [0.56, 0], [0.7, 0.22], [0.74, 0.42], [0.68, 0.66], [0.55, 0.86], [0.42, 0.96], [0.3, 0.92], [0.16, 0.8], [0, 0.76]];
    const g = shape.layer(f, cup, { bumps: 4, at: 7, height: 0.14 });
    expect(shape.isClosed(g)).toBe(true);
    const sides = 96, p = g.attributes.position;
    let top0 = -1, top45 = -1;
    for (let i = 0; i < p.count; i++) {
      if (i % sides === 0) top0 = Math.max(top0, p.getY(i));
      if (i % sides === 12) top45 = Math.max(top45, p.getY(i));
    }
    expect(top0).toBeGreaterThan(top45);
  });

  it("a surface from a function is closed, displace moves it out and tint colours it", () => {
    const g = shape.surface(f, (a: number, v: number) => [Math.cos(a) * 0.2, v, Math.sin(a) * 0.2], { rows: 8, sides: 16 });
    expect(shape.isClosed(g)).toBe(true);
    const before = point(g, 3).length();
    shape.displace(g, () => 0.01);
    expect(point(g, 3).length()).toBeGreaterThan(before);
    shape.tint(f, g, (_x: number, y: number) => new THREE.Color(y, 0, 0));
    expect(g.attributes.color.count).toBe(g.attributes.position.count);
  });
});
