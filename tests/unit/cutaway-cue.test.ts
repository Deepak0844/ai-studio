import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { niceLength, realLabel, toShot } from "../../engine-kit/anything-3d/starter-cutaway/scale.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe("real lengths in words", () => {
  it("picks the unit that reads best, to two figures", () => {
    expect(realLabel(1e-5)).toBe("10 µm");
    expect(realLabel(5e-4)).toBe("0.5 mm");
    expect(realLabel(0.02)).toBe("2 cm");
    expect(realLabel(150)).toBe("150 m");
    expect(realLabel(12000)).toBe("12 km");
    expect(realLabel(2e-8)).toBe("20 nm");
  });
  it("a nice length is the largest 1, 2 or 5 of its power of ten under it", () => {
    expect(niceLength(5e-6)).toBe(5e-6);
    expect(niceLength(7e-6)).toBe(5e-6);
    expect(niceLength(0.03)).toBe(0.02);
    expect(niceLength(150)).toBe(100);
    expect(niceLength(1)).toBe(1);
  });
});

describe.skipIf(!THREE)("the size cue", async () => {
  const { sizeCue } = await import("../../engine-kit/anything-3d/starter-cutaway/scale.js");
  const said: string[] = [];
  const f = { THREE, label: (text: string) => { said.push(text); return { show() {} }; } };
  const longest = (o: InstanceType<typeof THREE.Object3D>) => Math.max(...new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).toArray());
  it("an object built at its own scale is shown at its shot's", () => {
    const g = new THREE.Group();
    toShot(g, 1, 1e5);
    expect(g.scale.x).toBeCloseTo(1e5);
    toShot(g, 1e5, 1e4);
    expect(g.scale.x).toBeCloseTo(1e4);
  });
  it("a bar half the subject's size, rounded down, labelled in real units", () => {
    const parent = new THREE.Group();
    const { group } = sizeCue(f, parent, { real: 1e-5, scale: 1e5 });
    expect(group.parent).toBe(parent);
    expect(group.userData.sizeCue).toEqual({ real: 1e-5 });
    expect(longest(group)).toBeCloseTo(0.5, 2);
    expect(said.at(-1)).toBe("5 µm");
  });
  it("a hair beside a subject from 10 µm to 1 mm", () => {
    const { group } = sizeCue(f, new THREE.Group(), { real: 2e-4, scale: 1e4, kind: "hair" });
    const box = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()).toArray().sort((a: number, b: number) => a - b);
    expect(box[0]).toBeCloseTo(0.7, 2); // 70 µm thick, at 10000×
    expect(said.at(-1)).toBe("a hair");
  });
});
