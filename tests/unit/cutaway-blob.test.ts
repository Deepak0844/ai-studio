import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;
const addon = path.resolve("engine-kit/mango/node_modules/three/examples/jsm/objects/MarchingCubes.js");
const MC = THREE && existsSync(addon) ? (await import(/* @vite-ignore */ addon)).MarchingCubes : null;

describe.skipIf(!THREE)("seamless blob joins", async () => {
  const { sd, smin, shapeOf, field, blob } = await import("../../engine-kit/anything-3d/starter-cutaway/blob.js");
  const finger = [[0, 0, 0, 0.02], [0, 0.04, 0, 0.018], [0.005, 0.08, 0, 0.015]];
  const thumb = [[0.03, 0, 0, 0.022], [0.06, 0.03, 0.01, 0.02]];

  it("distances are right for simple shapes", () => {
    expect(sd.cone([0, 2, 0], [0, 0, 0], [0, 1, 0], 0.5, 0.5)).toBeCloseTo(0.5); // 1 m past the end, less the radius
    expect(sd.cone([2, 0.5, 0], [0, 0, 0], [0, 1, 0], 0.5, 0.5)).toBeCloseTo(1.5);
    expect(sd.box([0, 0, 0], [0, 0, 0], [1, 1, 1], 0.1)).toBeCloseTo(-1);
    expect(sd.ellipsoid([2, 0, 0], [0, 0, 0], [1, 1, 1])).toBeCloseTo(1);
    expect(sd.chain([0, 0.04, 0.1], finger)).toBeCloseTo(0.1 - 0.018, 3);
  });

  it("smin melts two shapes together", () => {
    expect(smin(0.1, 0.1, 0.2)).toBeLessThan(0.1);
    expect(smin(0.1, 1, 0.05)).toBe(0.1);
  });

  it("shapeOf puts every part inside its box", () => {
    const { d, c, s } = shapeOf([{ chain: finger }, { chain: thumb, k: 0.01 }]);
    for (const [x, y, z, r] of [...finger, ...thumb]) {
      for (let i = 0; i < 3; i++) expect(Math.abs([x, y, z][i]! - c[i]!) + r!).toBeLessThan(s - 0.01);
      expect(d([x, y, z])).toBeLessThan(0);
    }
    expect(d([c[0]! + s, c[1]! + s, c[2]! + s])).toBeGreaterThan(0);
  });

  it("field samples the distance on the grid", () => {
    const res = 8, v = field((p: number[]) => Math.hypot(p[0]!, p[1]!, p[2]!) - 0.5, { c: [0, 0, 0], s: 1, res });
    expect(v).toHaveLength(res ** 3);
    expect(v[4 + 4 * res + 4 * res * res]).toBeCloseTo(0.5); // the grid point (0, 0, 0): -d
    expect(v[0]).toBeLessThan(0); // a corner, outside
    // x runs fastest: grid point (5, 4, 4) sits at x = 0.25
    expect(v[5 + 4 * res + 4 * res * res]).toBeCloseTo(0.25);
  });

  it("a shape that leaves its box fails", () => {
    const fakeF = { THREE, MarchingCubes: MC ?? class {} };
    expect(() => blob(fakeF, (p: number[]) => sd.ellipsoid(p, [0, 0, 0], [2, 2, 2]), { c: [0, 0, 0], s: 1, res: 48 })).toThrow(/leaves its box/);
  });

  it("a function needs its box", () => {
    expect(() => blob({ THREE, MarchingCubes: MC ?? class {} }, (p: number[]) => sd.ellipsoid(p, [0, 0, 0], [0.5, 0.5, 0.5]))).toThrow(/c and s/);
  });

  it("blob without the add-on fails clearly", () => {
    expect(() => blob({ THREE }, [{ chain: finger }])).toThrow(/MarchingCubes is missing/);
  });

  it.skipIf(!MC)("blob makes one skin of the joined parts, in kit units", () => {
    const g = blob({ THREE, MarchingCubes: MC }, [{ chain: finger }, { chain: thumb }], { res: 48 });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.min.x).toBeCloseTo(-0.02, 2);
    expect(b.max.y).toBeCloseTo(0.08 + 0.015, 2);
    expect(g.attributes.normal.count).toBe(g.attributes.position.count);
    expect(g.attributes.position.count % 3).toBe(0);
  });
});
