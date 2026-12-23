import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("part builds, by how a thing is made", async () => {
  const builds = await import("../../engine-kit/anything-3d/starter-cutaway/builds.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const { openCuts } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
  const f = () => ({ THREE, renderer: null, mats: { paint: (hex: string) => new THREE.MeshStandardMaterial({ color: hex }) } });
  type Obj = InstanceType<typeof THREE.Object3D>;
  const boxOf = (o: Obj) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };

  it("layeredSolid nests each layer inside the one around it, every layer closed", () => {
    const parent = new THREE.Group();
    const g = builds.layeredSolid(f(), parent, { layers: [{ size: [0.2, 0.3, 0.2], color: "#eeeeee" }, { size: [0.14, 0.2, 0.14], color: "#e8c890", round: true }, { size: [0.06, 0.1, 0.06], color: "#d06070" }], seed: 1 });
    expect(g.parent).toBe(parent);
    const names = ["layer-0", "layer-1", "layer-2"];
    expect(Object.keys(g.parts)).toEqual(names);
    for (const n of names) expect(g.parts[n].parent).toBe(g); // siblings, so peel cuts each alone
    names.slice(1).forEach((n, i) => expect(boxOf(g.parts[names[i] as string]).containsBox(boxOf(g.parts[n]))).toBe(true));
    expect(boxOf(g).min.y).toBeCloseTo(0);
    for (const n of names) section(f(), g.parts[n], { toward: [0, 0, 1] });
    expect(openCuts({ group: g, parts: g.parts }, names)).toEqual([]);
  });
  it("branches start where their parent ends, and the same seed gives the same tree", () => {
    const g = builds.branches(f(), new THREE.Group(), { from: [0, 0, 0], dir: [0, 1, 0], length: 0.3, levels: 3, split: 2, r: 0.02, color: "#7a4a2a", seed: 3 });
    const segs = g.userData.segments as { from: number[]; to: number[]; level: number }[];
    expect(segs.filter((s) => s.level === 0)).toHaveLength(1);
    expect(segs).toHaveLength(1 + 2 + 4);
    for (const s of segs.filter((s) => s.level > 0)) {
      const parent = segs.find((p) => p.level === s.level - 1 && p.to.every((v, i) => Math.abs(v - s.from[i]!) < 1e-6));
      expect(parent, JSON.stringify(s)).toBeDefined();
    }
    const again = builds.branches(f(), new THREE.Group(), { from: [0, 0, 0], dir: [0, 1, 0], length: 0.3, levels: 3, split: 2, r: 0.02, color: "#7a4a2a", seed: 3 });
    expect(again.userData.segments).toEqual(segs);
    expect(g.parts.trunk).toBeDefined();
    expect(g.parts.tips).toBeDefined();
  });
  it("sheet is thin and closed", () => {
    const g = builds.sheet(f(), new THREE.Group(), { w: 0.3, h: 0.2, thickness: 0.004, color: "#4f8f3a" });
    const size = boxOf(g).getSize(new THREE.Vector3());
    expect(size.y).toBeCloseTo(0.004, 4);
    expect(size.x).toBeCloseTo(0.3, 4);
    const bent = builds.sheet(f(), new THREE.Group(), { w: 0.3, h: 0.2, bend: 1, color: "#4f8f3a" });
    expect(boxOf(bent).getSize(new THREE.Vector3()).y).toBeGreaterThan(0.02);
  });
  it("particles stay inside their box, with count instances", () => {
    const g = builds.particles(f(), new THREE.Group(), { count: 40, r: 0.01, box: [0.2, 0.1, 0.2], color: "#cccccc", seed: 2 });
    const mesh = g.children.find((c: Obj & { isInstancedMesh?: boolean }) => c.isInstancedMesh) as InstanceType<typeof THREE.InstancedMesh>;
    expect(mesh.count).toBe(40);
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < 40; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(0.1);
      expect(p.y).toBeGreaterThanOrEqual(0.01 - 1e-9);
      expect(p.y).toBeLessThanOrEqual(0.09 + 1e-9);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(0.1);
    }
  });
  it("groundLayers stack down from y = 0 in order", () => {
    const g = builds.groundLayers(f(), new THREE.Group(), { w: 1, d: 0.6, layers: [{ depth: 0.1, color: "#5a4030" }, { depth: 0.3, color: "#8a7060" }, { depth: 0.2, color: "#777777" }] });
    const tops = ["layer-0", "layer-1", "layer-2"].map((n) => boxOf(g.parts[n]).max.y);
    expect(tops[0]).toBeCloseTo(0);
    expect(tops[1]).toBeCloseTo(-0.1);
    expect(tops[2]).toBeCloseTo(-0.4);
    expect(boxOf(g).max.z).toBeCloseTo(0.3); // the cut face, flat at the front
  });
  it("ray is not see-through", () => {
    const g = builds.ray(f(), new THREE.Group(), { from: [0, 1, 0], to: [0.5, 0, 0] });
    const mesh = g.children[0] as InstanceType<typeof THREE.Mesh>;
    const mat = mesh.material as { transparent: boolean; opacity: number };
    expect(mat.transparent && mat.opacity < 1).toBe(false);
    expect(boxOf(g).max.y).toBeCloseTo(1, 1);
  });
});
