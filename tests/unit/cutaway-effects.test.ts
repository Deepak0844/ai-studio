import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("what passes, drawn along a path", async () => {
  const fx = await import("../../engine-kit/anything-3d/starter-cutaway/effects.js");
  const f = { THREE };
  type Obj = InstanceType<typeof THREE.Object3D>;
  const points = [[0, 0, 0], [0.5, 0, 0], [1, 0.2, 0]];
  const shown = (g: Obj) => g.children.filter((c: Obj) => c.visible).length;
  /** Every mesh's world position and colour, in order: the same u must give the same picture. */
  const picture = (g: Obj) => {
    g.updateMatrixWorld(true);
    const out: string[] = [];
    g.traverse((o: Obj & { isMesh?: boolean; material?: { color?: { getHexString(): string }; opacity?: number }; geometry?: { attributes: { color?: { array: ArrayLike<number> } } } }) => {
      if (!o.isMesh) return;
      const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
      out.push(`${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)},${o.scale.x.toFixed(4)},${o.visible},${o.material?.color?.getHexString()},${o.material?.opacity},${Array.from(o.geometry?.attributes.color?.array ?? []).slice(0, 12).map((v) => Number(v).toFixed(3)).join("/")}`);
    });
    return out.join("|");
  };

  it("along records its process, world path and amount", () => {
    const parent = new THREE.Group();
    parent.position.set(0, 1, 0);
    const a = fx.along(f, parent, { process: "supply", points });
    a.set(0.3, 0.5);
    const rec = a.group.userData.flow;
    expect(rec.process).toBe("supply");
    expect(rec.points[0]).toEqual([0, 1, 0]);
    expect(rec.points).toHaveLength(3);
    expect(rec.amount).toBe(0.5);
  });
  it("along shows fewer drops for less amount", () => {
    const a = fx.along(f, new THREE.Group(), { process: "supply", points, count: 14 });
    a.set(0.3, 1);
    const all = shown(a.group);
    a.set(0.3, 0.25);
    expect(shown(a.group)).toBeLessThan(all / 2);
    expect(shown(a.group)).toBeGreaterThan(0);
  });
  it("at(u) moves from the first point toward the last", () => {
    const a = fx.along(f, new THREE.Group(), { process: "supply", points });
    a.set(0);
    const from = (u: number) => new THREE.Vector3(...a.group.userData.flow.at(u)).distanceTo(new THREE.Vector3(...points[0]!));
    expect(from(0.4)).toBeGreaterThan(from(0.2));
  });
  it("a pulse along the path is brighter for more amount", () => {
    const a = fx.along(f, new THREE.Group(), { process: "signal", points, look: "pulse" });
    const opacity = () => { let o = 0; a.group.traverse((m: Obj & { material?: { opacity: number } }) => { if (m.material) o += m.material.opacity; }); return o; };
    a.set(0.3, 1);
    const full = opacity();
    a.set(0.3, 0.3);
    expect(opacity()).toBeLessThan(full);
  });
  it("each new effect gives the same picture for the same u", () => {
    const part = () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2), new THREE.MeshStandardMaterial({ color: "#888888" }))); return g; };
    const made = [
      fx.pulse(f, new THREE.Group(), { points }),
      fx.cross(f, new THREE.Group(), { at: [0, 0, 0], normal: [0, 0, 1], w: 0.3, h: 0.2 }),
      fx.gradient(f, part(), { from: "#2255ff", to: "#ff3322", axis: "y" }),
      fx.bubbles(f, new THREE.Group(), { at: [0, 0, 0], w: 0.2, h: 0.3 }),
      fx.bubbles(f, new THREE.Group(), { at: [0, 0, 0], w: 0.2, h: 0.3, steam: true }),
    ];
    for (const e of made) {
      e.set(0.37);
      const one = picture(e.group);
      e.set(0.8);
      e.set(0.37);
      expect(picture(e.group)).toBe(one);
    }
  });
  it("a ribbon along a bent path stays on the path, and waves less for less amount", () => {
    const bent = [[-0.22, -0.12, 0], [-0.08, -0.12, 0], [0, 0, 0], [0.08, 0.12, 0], [0.22, 0.12, 0]];
    const curve = new THREE.CatmullRomCurve3(bent.map((p) => new THREE.Vector3(...p)));
    const near = curve.getSpacedPoints(400);
    const farthest = (amount: number) => {
      const parent = new THREE.Group(), a = fx.along(f, parent, { process: "signal", points: bent, look: "ribbon", r: 0.012 });
      a.set(0.3, amount);
      let worst = 0;
      const core = a.group.children[0] as Obj & { geometry: { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } } };
      const pos = core.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += 7) { v.set(pos.getX(i), pos.getY(i), pos.getZ(i)); worst = Math.max(worst, Math.min(...near.map((q: typeof v) => q.distanceTo(v)))); }
      return worst;
    };
    expect(farthest(1)).toBeLessThan(0.04); // inside a pipe of radius 0.04 round the path
    expect(farthest(0.3)).toBeLessThan(farthest(1) * 0.7);
  });
  it("gradient adds no mesh and moves from one colour to the other", () => {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2), new THREE.MeshStandardMaterial({ color: "#888888" }));
    g.add(mesh);
    const e = fx.gradient(f, g, { from: "#0000ff", to: "#ff0000", axis: "y" });
    expect(g.children).toHaveLength(1);
    const colours = () => Array.from((mesh.geometry.attributes.color as { array: ArrayLike<number> }).array);
    e.set(0);
    expect(Math.max(...colours().filter((_, i) => i % 3 === 0))).toBeLessThan(0.05); // no red at 0
    e.set(1);
    expect(Math.min(...colours().filter((_, i) => i % 3 === 0))).toBeGreaterThan(0.95); // all red at 1
  });
});
