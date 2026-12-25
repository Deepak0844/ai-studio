import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

// A film with a scene and the kit's cut-caps group, as createFilm makes it; draws collects the draw hooks.
function film() {
  const scene = new THREE.Scene(), draws: Array<() => void> = [];
  // three.js comes in by path, untyped: the film is as loose as it is
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const f: Record<string, any> = { THREE, scene, renderer: { localClippingEnabled: false }, onDraw: (fn: () => void) => draws.push(fn), mats: { paint: () => new THREE.MeshStandardMaterial() } };
  return { f, draws, sync: () => draws.forEach((d) => d()) };
}
const cube = (size = 0.1, color = "#c0392b") => new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial({ color }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const capsOf = (f: Record<string, any>, name: string): any[] => {
  const layer = f.scene.getObjectByName("cut-caps");
  if (layer) expect(layer.userData.kitLayer).toBe(true);
  return (layer?.children ?? []).filter((o: { name: string }) => o.name === name);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!THREE)("true cut faces: stencil caps on the cut plane", async () => {
  const { grow, isClosed } = await import("../../engine-kit/anything-3d/starter-cutaway/shape.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const { quarterCut } = await import("../../engine-kit/anything-3d/starter-cutaway/reveal.js");

  it("a closed box is closed and a plane is not", () => {
    expect(isClosed(new THREE.BoxGeometry(1, 1, 1))).toBe(true);
    expect(isClosed(new THREE.PlaneGeometry(1, 1))).toBe(false);
    expect(isClosed(new THREE.SphereGeometry(1, 16, 12).toNonIndexed())).toBe(true);
    expect(isClosed(new THREE.CylinderGeometry(1, 1, 2, 12, 1, true))).toBe(false);
  });

  it("a very detailed skin can be cut: its outline copy is made without running out of stack", () => {
    const g = grow(new THREE.PlaneGeometry(1, 1, 450, 450), 0.01); // 203,401 points, as many as a fine blob has
    expect(g.attributes.position.getZ(0)).toBeCloseTo(0.01);
  });

  it("a cut closed mesh gets counters and a cap in the caps group, not under the object", () => {
    const { f } = film(), root = new THREE.Group(), m = cube();
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    expect(capsOf(f, "cut-count").length).toBeGreaterThanOrEqual(2);
    expect(capsOf(f, "cut-face").length).toBeGreaterThanOrEqual(1);
    expect(m.getObjectByName("cut-face")).toBeUndefined();
  });

  it("an open mesh keeps the back-face cut colour", () => {
    const { f } = film(), root = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshStandardMaterial());
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    expect((m.getObjectByName("cut-face") as InstanceType<typeof THREE.Mesh>).material.side).toBe(THREE.BackSide);
    expect(capsOf(f, "cut-face").length).toBe(0);
  });

  it("many copies of one shape (instanced) and a posed body get no flat cap at the shape's own middle", () => {
    const { f } = film(), root = new THREE.Group();
    const many = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial(), 3);
    root.add(many); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    expect(capsOf(f, "cut-face")).toEqual([]);
    const inside = many.getObjectByName("cut-face") as any;
    expect(inside.isInstancedMesh && inside.instanceMatrix === many.instanceMatrix).toBe(true); // and its inside sits in every copy
  });

  it("a second cut frees what the first one drew with", () => {
    const { f } = film(), root = new THREE.Group();
    root.add(cube()); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    const first = [...capsOf(f, "cut-face"), ...capsOf(f, "cut-count")], freed = new Set();
    for (const h of first) h.material.addEventListener("dispose", () => freed.add(h));
    section(f, root, { toward: [0, 0, 1] });
    expect(freed.size).toBe(first.length);
  });

  it("a part taken out of the scene takes its cap with it, and a cut part in the soft background shows its inside instead", () => {
    const { f, sync } = film(), root = new THREE.Group(), m = cube();
    f.far = new THREE.Group(); f.scene.add(f.far);
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    expect(capsOf(f, "cut-face").some((c: any) => c.visible)).toBe(true);
    f.scene.remove(root); sync();
    expect(capsOf(f, "cut-face").some((c: any) => c.visible)).toBe(false);
    f.far.add(root); sync();
    expect(capsOf(f, "cut-face").some((c: any) => c.visible)).toBe(false); // it would be drawn sharp over the soft part
    expect((m.getObjectByName("cut-face") as any).visible).toBe(true);
  });

  it("a cut does not change the object's box", () => {
    const { f, sync } = film(), root = new THREE.Group();
    root.add(cube(0.1), cube(0.04)); f.scene.add(root); root.updateMatrixWorld(true);
    const before = new THREE.Box3().setFromObject(root);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    const after = new THREE.Box3().setFromObject(root);
    expect(after.min.distanceTo(before.min) + after.max.distanceTo(before.max)).toBeLessThan(1e-9);
  });

  it("the cap follows aim and a move", () => {
    const { f, sync } = film(), root = new THREE.Group(), m = cube();
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    const handle = section(f, root, { toward: [0, 0, 1] });
    handle.aim([1, 0, 0]);
    root.position.x = 1;
    root.updateMatrixWorld(true);
    handle.aim([2, 0, 0]);
    sync();
    const cap = capsOf(f, "cut-face").at(-1);
    cap.updateMatrixWorld(true);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(cap.getWorldQuaternion(new THREE.Quaternion()));
    expect(normal.x).toBeGreaterThan(0.99);
    expect(cap.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(0, 6);
    expect(Math.abs(cap.getWorldPosition(new THREE.Vector3()).x - 1)).toBeLessThan(0.051);
  });

  it("a hidden part shows no cap", () => {
    const { f, sync } = film(), root = new THREE.Group();
    root.add(cube()); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    root.visible = false;
    sync();
    expect([...capsOf(f, "cut-face"), ...capsOf(f, "cut-count")].every((o) => !o.visible)).toBe(true);
  });

  it("smaller parts draw their caps later", () => {
    const { f } = film(), root = new THREE.Group(), big = cube(0.2), small = cube(0.05);
    root.add(big, small); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    const faces = capsOf(f, "cut-face").filter((o) => !o.userData.line);
    const orderOf = (mesh: unknown) => faces.find((o) => o.userData.of === mesh).renderOrder;
    expect(orderOf(small)).toBeGreaterThan(orderOf(big));
  });

  it("caps never catch a raycast", () => {
    const { f, sync } = film(), root = new THREE.Group();
    root.add(cube()); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    f.cutCaps.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(f.cutCaps, true)).toEqual([]);
  });

  it("a quarter cut clips each cap by the other plane negated", () => {
    const { f, sync } = film(), root = new THREE.Group();
    root.add(cube()); f.scene.add(root); root.updateMatrixWorld(true);
    const handle = quarterCut(f, root, { toward: [0, 0, 1] });
    sync();
    const faces = capsOf(f, "cut-face").filter((o) => !o.userData.line);
    expect(faces.length).toBe(2);
    const clip = faces[0].material.clippingPlanes[0];
    expect(clip.normal.dot(handle.planes[1].normal)).toBeCloseTo(-1, 6);
  });

  it("a cut part gets a thin dark line drawn before its cap", () => {
    const { f } = film(), root = new THREE.Group(), m = cube();
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    const line = capsOf(f, "cut-face").find((o) => o.userData.line), face = capsOf(f, "cut-face").find((o) => !o.userData.line);
    expect(line.renderOrder).toBeLessThan(face.renderOrder);
    const hsl = { h: 0, s: 0, l: 0 }, hsl2 = { h: 0, s: 0, l: 0 };
    line.material.color.getHSL(hsl); face.material.color.getHSL(hsl2);
    expect(hsl.l).toBeLessThan(hsl2.l);
  });

  // Final review, finding 1: a closed housing cut open to show what is inside must not become a solid slab.
  const housingFilm = (opts: Record<string, unknown> = {}, rooms = false) => {
    const { f, sync } = film(), housing = new THREE.Group(), shell = cube(0.2, "#2e6fd8"), inner = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshStandardMaterial());
    housing.add(shell);
    if (rooms) shell.geometry.userData.rooms = true;
    f.scene.add(housing, inner); // the inside part is not the housing's: it stays whole
    f.scene.updateMatrixWorld(true);
    section(f, housing, { toward: [0, 0, 1], ...opts });
    sync();
    const shown = (o: { visible: boolean; parent: unknown }) => { for (let p: any = o; p; p = p.parent) if (!p.visible) return false; return true; };
    return { f, shell, faces: capsOf(f, "cut-face").filter((o) => o.userData.of === shell && shown(o)), inside: shell.getObjectByName("cut-face") };
  };
  it("a blob with rooms keeps its flat face when a part (a valve, a fill) sits in a room", () => {
    const { faces, inside } = housingFilm({}, true), plain = housingFilm({ fill: true });
    expect(faces).toHaveLength(plain.faces.length);
    expect(faces.length).toBeGreaterThan(0);
    expect(inside?.visible ?? false).toBe(plain.inside?.visible ?? false);
  });
  it("a closed housing with parts inside shows them instead of a solid face", () => {
    const { faces, inside } = housingFilm();
    expect(faces).toEqual([]);
    expect(inside?.visible).toBe(true);
    expect(inside.material.side).toBe(THREE.BackSide);
  });
  it("a hollow part cut open gets a soft light at its middle, so its inner walls are never black", () => {
    const { shell } = housingFilm();
    const light = shell.getObjectByName("cut-light") as InstanceType<typeof THREE.PointLight>;
    expect(light?.isPointLight).toBe(true);
    expect(light.visible && light.parent.visible).toBe(true);
    expect(light.castShadow).toBe(false);
    const at = light.getWorldPosition(new THREE.Vector3()), r = Math.sqrt(3) * 0.1; // the 0.2 m cube's middle and radius
    expect(at.length()).toBeLessThan(1e-6);
    expect(light.distance).toBeCloseTo(2 * r, 3); // it reaches the walls and fades before anything outside
    expect(light.intensity).toBeGreaterThan(0);
    // a solid face (fill: true) needs no light inside
    const solid = housingFilm({ fill: true }).shell.getObjectByName("cut-light");
    expect(!solid || !solid.visible || !solid.parent.visible).toBe(true);
  });
  it("fill: true gives a housing a solid face, fill: false leaves a solid part hollow", () => {
    expect(housingFilm({ fill: true }).faces.length).toBeGreaterThan(0);
    const { f, sync } = film(), root = new THREE.Group(), m = cube();
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1], fill: false });
    sync();
    expect(capsOf(f, "cut-face").filter((o) => o.visible)).toEqual([]);
    expect(m.getObjectByName("cut-face")?.visible).toBe(true);
  });
  it("a see-through part never gets a solid face", () => {
    const { f, sync } = film(), root = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), Object.assign(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 }), { userData: { seeThrough: true } }));
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    expect(capsOf(f, "cut-face").filter((o) => o.visible)).toEqual([]);
  });

  // Final review, finding 2: parts of the same size must not share render orders (one's stencil clear wipes the other's faces).
  const ranges = (f: Record<string, any>, meshes: unknown[]): number[][] => meshes.map((m) => {
    const orders = f.scene.getObjectByName("cut-caps").children.filter((o: any) => o.userData.of === m).map((o: any) => o.renderOrder);
    return [Math.min(...orders), Math.max(...orders)];
  });
  it("same-size parts get render orders of their own", () => {
    const { f, sync } = film(), root = new THREE.Group(), a = cube(0.1, "#ff0000"), b = cube(0.1, "#00ff00");
    b.position.x = 0.2;
    root.add(a, b); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    const [ra, rb] = ranges(f, [a, b]);
    expect(ra![1]! < rb![0]! || rb![1]! < ra![0]!).toBe(true);
  });
  it("very big nested parts still draw smaller ones later, each in its own range", () => {
    const { f, sync } = film(), root = new THREE.Group(), parts = [20, 15, 12].map((s) => cube(s));
    root.add(...parts); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    const [big, mid, small] = ranges(f, parts);
    expect(big![1]!).toBeLessThan(mid![0]!);
    expect(mid![1]!).toBeLessThan(small![0]!);
  });

  // Final review, finding 3: a part that changes shape after the cut.
  it("the cut and its dark line follow a part's new shape", () => {
    const { f, sync } = film(), root = new THREE.Group(), m = cube();
    root.add(m); f.scene.add(root); root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    sync();
    const helpers = f.scene.getObjectByName("cut-caps").children.filter((o: any) => o.userData.of === m);
    expect(helpers.filter((o: any) => o.userData.line).every((o: any) => o.visible)).toBe(true);
    m.geometry = new THREE.BoxGeometry(0.1, 0.05, 0.1); // a soft move swaps in its own copy
    sync();
    for (const c of helpers.filter((o: any) => o.name === "cut-count" && !o.userData.line)) expect(c.geometry).toBe(m.geometry);
    const lines = helpers.filter((o: any) => o.userData.line), top = () => { const g = lines.find((o: any) => o.name === "cut-count").geometry; g.computeBoundingBox(); return g.boundingBox.max.y; };
    expect(lines.every((o: any) => o.visible)).toBe(true);
    expect(top()).toBeGreaterThan(0.025); // just outside the new top, not the old one at 0.05
    expect(top()).toBeLessThan(0.028);
    m.geometry.attributes.position.setY(0, 0.04); // a soft move goes on in the same geometry
    m.geometry.attributes.position.needsUpdate = true;
    sync();
    expect(top()).toBeGreaterThan(0.039);
    m.geometry = new THREE.BoxGeometry(0.1, 0.05, 0.1, 2, 2, 2); // another mesh altogether: no line until it is cut again
    sync();
    expect(lines.every((o: any) => !o.visible)).toBe(true);
    const fresh = section(f, root, { toward: [0, 0, 1] }); // cut again: a new line for the shape as it is now
    sync();
    expect(fresh).toBeTruthy();
    expect(f.scene.getObjectByName("cut-caps").children.filter((o: any) => o.userData.of === m && o.userData.line).every((o: any) => o.visible)).toBe(true);
  });
});
