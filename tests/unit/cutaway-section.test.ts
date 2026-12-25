import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { firstSolid } from "../../engine-kit/anything-3d/starter-cutaway/place-view.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("machine.section cuts a housing open on the side the camera looks from", async () => {
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const { measure } = await import("../../engine-kit/anything-3d/starter-cutaway/framing.js");
  const fake = () => ({ THREE, scene: new THREE.Scene(), renderer: { localClippingEnabled: false }, mats: { paint: () => new THREE.MeshStandardMaterial() } });
  /** A closed housing (a solid box) with a round piston inside it, and nothing else. */
  const caliper = () => {
    const root = new THREE.Group(), housing = new THREE.Group();
    housing.name = "housing";
    housing.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.12), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })));
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 24), new THREE.MeshStandardMaterial());
    piston.name = "piston";
    root.add(housing, piston);
    root.updateMatrixWorld(true);
    return { root, housing, piston };
  };
  const camera = (pos: [number, number, number]) => {
    const c = new THREE.PerspectiveCamera(30, 9 / 16, 0.01, 100);
    c.position.set(...pos); c.lookAt(0, 0, 0); c.updateMatrixWorld(true);
    return c;
  };

  it("runs through the point it is given, in the housing's own metres, wherever the middle of its box is", () => {
    const { root, housing } = caliper();
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.4), new THREE.MeshStandardMaterial());
    tail.position.z = -0.2; // a pipe out of the back: it pulls the middle of the box behind the body
    housing.add(tail);
    root.position.set(1, 2, 3); root.updateMatrixWorld(true);
    const where = (options: object) => section(fake(), housing, { ...options, toward: [1, 2, 20] }).plane.distanceToPoint(new THREE.Vector3(1, 2, 3)); // the body's middle, in the world
    expect(Math.abs(where({}))).toBeGreaterThan(0.1);
    expect(where({ at: [0, 0, 0] })).toBeCloseTo(0);
  });
  it("clips only the housing, keeping the half away from the camera, and fills the cut walls with a solid face", () => {
    const f = fake(), { housing, piston } = caliper();
    const cut = section(f, housing, { toward: [0, 0, 1] });
    expect(f.renderer.localClippingEnabled).toBe(true);
    expect(cut.plane.normal.z).toBeCloseTo(-1, 6); // the near half (+z, the camera's) is cut away
    expect(cut.plane.distanceToPoint(new THREE.Vector3(0, 0, -0.05))).toBeGreaterThan(0); // the far half stays
    const shell = housing.children[0] as InstanceType<typeof THREE.Mesh>;
    expect((shell.material as { clippingPlanes: unknown[] }).clippingPlanes).toEqual([cut.plane]);
    expect((shell.material as { side: number }).side).toBe(THREE.FrontSide);
    // a closed shell's cut face is a stencil cap on the plane, in the film's cut-caps group (reveal.js)
    const layer = f.scene.getObjectByName("cut-caps") as InstanceType<typeof THREE.Group>;
    const counters = layer.children.filter((o: { name: string; geometry: unknown }) => o.name === "cut-count" && o.geometry === shell.geometry) as InstanceType<typeof THREE.Mesh>[];
    expect(counters).toHaveLength(2);
    for (const c of counters) expect((c.material as { clippingPlanes: unknown[] }).clippingPlanes).toEqual([cut.plane]);
    // the piston is whole inside the housing: the housing shows its inside (back faces in the cut colour), never a flat slab
    expect(layer.children.filter((o: { name: string; visible: boolean; userData: { of?: unknown } }) => o.name === "cut-face" && o.userData.of === shell && o.visible)).toEqual([]);
    const inside = shell.getObjectByName("cut-face") as InstanceType<typeof THREE.Mesh>;
    expect(inside.visible).toBe(true);
    expect((inside.material as { side: number }).side).toBe(THREE.BackSide);
    expect((piston.material as { clippingPlanes: unknown }).clippingPlanes).toBeNull(); // what is inside stays whole and round
  });
  it("turns the cut when it is aimed from another side", () => {
    const { housing } = caliper();
    const cut = section(fake(), housing, { toward: [0, 0, 1] });
    cut.aim([1, 0, 0]);
    expect(cut.plane.normal.x).toBeCloseTo(-1, 6);
    expect(housing.userData.section).toBe(cut);
  });
  it("lets the frame check see the piston through the cut, and not through a closed housing", () => {
    const cam = camera([0, 0.05, 0.6]);
    const closed = caliper();
    expect(measure(THREE, cam, [closed.root], [closed.piston], [])!.seen).toBeLessThan(0.2);
    const open = caliper();
    section(fake(), open.housing, { toward: cam.position.toArray() });
    expect(measure(THREE, cam, [open.root], [open.piston], [])!.seen).toBeGreaterThan(0.8);
  });
  it("skips a hit on what the cut took away", () => {
    const { housing } = caliper();
    const cut = section(fake(), housing, { toward: [0, 0, 1] });
    const shell = housing.children[0];
    const near = { object: shell, point: new THREE.Vector3(0, 0, 0.06), distance: 1 };
    const back = { object: shell, point: new THREE.Vector3(0, 0, -0.06), distance: 2 };
    expect(firstSolid([near, back])).toBe(back);
    expect(cut.plane.distanceToPoint(near.point)).toBeLessThan(0);
  });

  it("is aimed by the stage at each shot's own camera", async () => {
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    const f = { ...fake(), scene, far, words: [] as unknown[], labels: [] as unknown[], camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), draw() {}, headline() {} };
    const parts: Record<string, InstanceType<typeof THREE.Group>> = {};
    const shot = (id: string, pos: number[]) => ({
      id, line: id === "s01" ? "n01" : "n02",
      place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
        const made = caliper();
        group.add(made.root);
        section(f, made.housing); // no side given: the stage aims it
        parts[id] = made.housing;
        return { camera: { pos, look: [0, 0, 0] }, headline: "", focus: [made.piston], objects: [] };
      },
    });
    const render = stage(f, [shot("s01", [0, 0, 3]), shot("s02", [3, 0, 0])], { n01: 0, n02: 2 }, 4);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(1.8);
    render(3.8);
    quiet.mockRestore();
    expect(parts.s01!.userData.section.plane.normal.z).toBeLessThan(-0.9);
    expect(parts.s02!.userData.section.plane.normal.x).toBeLessThan(-0.9);
  });
});
