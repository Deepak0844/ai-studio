import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { zoomPose } from "../../engine-kit/anything-3d/starter-cutaway/layout.js";

const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

describe("a zoom between sizes", () => {
  const cam = { pos: [0, 0, 10], look: [0, 0, 0] }, part = [1, 0, 0];
  it("the outer shot is at its approved pose at 0.9 and pushes most of the way into the part by its end", () => {
    expect(zoomPose(cam, 0.9, { into: part })).toEqual(cam);
    const end = zoomPose(cam, 1, { into: part });
    expect(1 - dist(end.pos, part) / dist(cam.pos, part)).toBeGreaterThanOrEqual(0.8);
  });
  it("the inner shot starts three times as far out and is at its pose by 0.15", () => {
    expect(dist(zoomPose(cam, 0, { wide: true }).pos, cam.look)).toBeCloseTo(30, 6);
    expect(zoomPose(cam, 0.15, { wide: true })).toEqual(cam);
  });
  it("a shot with no zoom is untouched", () => {
    expect(zoomPose(cam, 1, {})).toEqual(cam);
    expect(zoomPose(cam, 0, {})).toEqual(cam);
  });
});

describe.skipIf(!THREE)("the stage zooms and checks the part it pushes into", async () => {
  const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
  const board = (await import("../../engine-kit/anything-3d/starter-cutaway/board.js")).default as { shots: Record<string, unknown> };
  const saved = board.shots;
  afterEach(() => { board.shots = saved; });
  const run = (veinAt: number[], t: number) => {
    board.shots = { s01: { line: "n01", into: "arm/vein" }, s02: { line: "n02" } };
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
    const f = { THREE, scene, far, words: [] as unknown[], labels: [] as unknown[], camera, draw() {}, headline() {} };
    const arm = ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
      const a = new THREE.Group(); a.name = "arm";
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial()); vein.name = "vein"; vein.position.set(...veinAt);
      a.add(vein); group.add(a);
      return { camera: { pos: [0, 0, 4], look: [0, 0, 0] }, headline: "", focus: [a], objects: [], animate: () => ({}) };
    };
    const inside = () => ({ camera: { pos: [0, 0, 4], look: [0, 0, 0] }, headline: "", animate: () => ({}) });
    const out: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { out.push(String(m)); });
    const render = stage(f, [{ id: "s01", line: "n01", place: arm }, { id: "s02", line: "n02", place: inside }], { n01: 0, n02: 4 }, 8);
    render(3.6); // u 0.9 of s01: its still, and its check
    render(t);
    spy.mockRestore();
    return { said: out.join("\n"), at: camera.position.toArray() };
  };
  it("pushes into the part at the outer shot's end", () => {
    expect(dist(run([0.5, 0, 0], 3.99).at, [0.5, 0, 0])).toBeLessThan(0.25 * dist([0, 0, 4], [0.5, 0, 0]));
  });
  it("starts the inner shot wide", () => {
    expect(dist(run([0.5, 0, 0], 4).at, [0, 0, 0])).toBeGreaterThan(10);
  });
  it("says when the part it pushes into cannot be seen at the still", () => {
    expect(run([40, 0, 0], 3.6).said).toContain("SHOT s01: the shot pushes into arm/vein at its end, but arm/vein cannot be seen there: frame it");
    expect(run([0.5, 0, 0], 3.6).said).not.toContain("pushes into");
  });
});
