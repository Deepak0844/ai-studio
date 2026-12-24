import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

type Mesh = InstanceType<NonNullable<typeof THREE>["Mesh"]>;
const fake = () => ({ THREE, scene: new THREE.Scene(), renderer: { localClippingEnabled: false }, mats: { paint: () => new THREE.MeshStandardMaterial() } });
const cube = (color: string, x = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color }));
  m.position.x = x;
  return m;
};
type Film = ReturnType<typeof fake>;
// A closed part's cut face is a stencil cap in the film's cut-caps group (reveal.js), not a child of the part.
const capsFor = (f: Film, m: unknown) => (f.scene.getObjectByName("cut-caps")?.children ?? []).filter((o: { name: string; userData: Record<string, unknown> }) => o.name === "cut-face" && o.userData.of === m && !o.userData.line) as Mesh[];
const cap = (f: Film, m: Mesh) => capsFor(f, m)[0]!.material as InstanceType<typeof THREE.MeshStandardMaterial>;

describe.skipIf(!THREE)("each cut part shows its own solid cut face", async () => {
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const { cutFaceColor } = await import("../../engine-kit/anything-3d/starter-cutaway/reveal.js");

  it("each cut part gets its own cut colour", () => {
    const root = new THREE.Group(), red = cube("#c0392b"), blue = cube("#2e6fd8", 0.2);
    root.add(red, blue);
    root.updateMatrixWorld(true);
    const f = fake();
    section(f, root, { toward: [0, 0, 1] });
    expect(cap(f, red).color.getHexString()).not.toBe(cap(f, blue).color.getHexString());
    expect(cap(f, red).color.getHexString()).toBe(new THREE.Color(cutFaceColor(new THREE.MeshStandardMaterial({ color: "#c0392b" }))).getHexString());
  });
  it("an explicit colour still paints every cut face", () => {
    const root = new THREE.Group(), red = cube("#c0392b"), blue = cube("#2e6fd8", 0.2);
    root.add(red, blue);
    const f = fake();
    section(f, root, { color: "#9aa1a9", toward: [0, 0, 1] });
    expect(cap(f, red).color.getHexString()).toBe("9aa1a9");
    expect(cap(f, blue).color.getHexString()).toBe("9aa1a9");
  });
  it("userData.cut sets a part's cut colour", () => {
    const m = cube("#c0392b");
    (m.material as { userData: Record<string, string> }).userData.cut = "#ffeeaa";
    const f = fake();
    section(f, m, { toward: [0, 0, 1] });
    expect(cap(f, m).color.getHexString()).toBe("ffeeaa");
  });
  it("a textured material's cut colour comes from its paint, not its white base colour", () => {
    // the kit's textured materials (rubber, texturedPaint, brushed, tissue, rock...) carry their colour in a texture
    const mat = new THREE.MeshStandardMaterial({ color: "#ffffff" });
    mat.userData.paint = "#7a5a3a";
    expect(cutFaceColor(mat)).toBe(cutFaceColor(new THREE.MeshStandardMaterial({ color: "#7a5a3a" })));
  });
  it("material arrays and shared geometry", () => {
    const root = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), [new THREE.MeshStandardMaterial({ color: "#aa0000" }), new THREE.MeshStandardMaterial({ color: "#00aa00" })]);
    const own = new THREE.MeshStandardMaterial({ color: "#0000aa" });
    const b = new THREE.Mesh(a.geometry, own);
    b.position.x = 0.3;
    root.add(a, b);
    const f = fake();
    const cut = section(f, root, { toward: [0, 0, 1] });
    for (const mat of a.material as { clippingPlanes: unknown[] }[]) expect(mat.clippingPlanes).toEqual([cut.plane]);
    expect((b.material as { clippingPlanes: unknown[] }).clippingPlanes).toEqual([cut.plane]);
    expect(capsFor(f, a)).toHaveLength(1);
    expect(capsFor(f, b)).toHaveLength(1);
    expect(own.clippingPlanes).toBeNull(); // cloned, never changed in place
  });
});

describe.skipIf(!THREE)("the ways in", async () => {
  const reveal = await import("../../engine-kit/anything-3d/starter-cutaway/reveal.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const { firstSolid } = await import("../../engine-kit/anything-3d/starter-cutaway/place-view.js");
  /** A closed 0.2 m box, centred on the origin, in its own group. */
  const target = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: "#d9d4c5" })));
    g.updateMatrixWorld(true);
    return g;
  };
  const v = (p: number[]) => new THREE.Vector3(...p);
  type Plane = InstanceType<typeof THREE.Plane>;
  const allClip = (planes: Plane[], p: number[]) => planes.every((pl) => pl.distanceToPoint(v(p)) < 0);
  const anyClip = (planes: Plane[], p: number[]) => planes.some((pl) => pl.distanceToPoint(v(p)) < 0);

  it("quarter cut removes the wedge facing the camera and keeps the rest", () => {
    const cut = reveal.quarterCut(fake(), target(), { toward: [0, 0, 1] });
    expect(allClip(cut.planes, [0, 0, 0.09])).toBe(true);
    expect(allClip(cut.planes, [0.05, 0, -0.09])).toBe(false);
    expect(allClip(cut.planes, [-0.09, 0, 0])).toBe(false);
  });
  it("every aimed tool turns to a new camera", () => {
    const cut = reveal.quarterCut(fake(), target(), { toward: [0, 0, 1] });
    cut.aim([1, 0, 0]);
    expect(allClip(cut.planes, [0.09, 0, 0])).toBe(true);
    expect(allClip(cut.planes, [0, 0, 0.09])).toBe(false);
  });
  it("window removes only the near wall inside the opening", () => {
    const cut = reveal.windowCut(fake(), target(), { size: [0.08, 0.08], toward: [0, 0, 1] });
    expect(allClip(cut.planes, [0, 0, 0.1])).toBe(true);
    expect(allClip(cut.planes, [0.09, 0, 0.1])).toBe(false);
    expect(allClip(cut.planes, [0, 0, -0.1])).toBe(false);
  });
  it("window works from straight above", () => {
    const cut = reveal.windowCut(fake(), target(), { size: [0.08, 0.08], toward: [0, 1, 0] });
    expect(allClip(cut.planes, [0, 0.1, 0])).toBe(true);
    expect(allClip(cut.planes, [0, -0.1, 0])).toBe(false);
  });
  it("peel cuts outer layers further back than inner ones", () => {
    const g = new THREE.Group();
    const layers = [0.2, 0.14, 0.08].map((s) => {
      const l = new THREE.Group();
      l.add(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshStandardMaterial()));
      g.add(l);
      return l;
    });
    g.updateMatrixWorld(true);
    reveal.peel(fake(), layers, { toward: [0, 0, 1] });
    const planesOf = (l: InstanceType<typeof THREE.Group>) => ((l.children[0] as Mesh).material as { clippingPlanes: Plane[] }).clippingPlanes;
    expect(anyClip(planesOf(layers[0]!), [0, 0, -0.03])).toBe(true); // the outer layer is cut back past the middle
    expect(anyClip(planesOf(layers[1]!), [0, 0, -0.03])).toBe(false);
    expect(anyClip(planesOf(layers[2]!), [0, 0, 0.01])).toBe(true); // the inner one is cut through its middle
    expect(g.userData.section).toBeDefined();
  });
  it("peel cuts each layer alone, never a layer nested in its tree", () => {
    const outer = new THREE.Group(), inner = new THREE.Group();
    outer.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial()));
    inner.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()));
    outer.add(inner);
    outer.updateMatrixWorld(true);
    reveal.peel(fake(), [outer, inner], { toward: [0, 0, 1] });
    const own = ((inner.children[0] as Mesh).material as { clippingPlanes: Plane[] }).clippingPlanes;
    const theirs = ((outer.children[0] as Mesh).material as { clippingPlanes: Plane[] }).clippingPlanes;
    expect(own).toHaveLength(1);
    expect(own[0]).not.toBe(theirs[0]);
  });
  it("slice keeps a slab and caps both faces", () => {
    const g = target();
    const f = fake();
    const cut = reveal.slice(f, g, { thickness: 0.02, toward: [0, 0, 1] });
    expect(anyClip(cut.planes, [0, 0, 0])).toBe(false);
    expect(anyClip(cut.planes, [0, 0, 0.05])).toBe(true);
    expect(anyClip(cut.planes, [0, 0, -0.05])).toBe(true);
    expect(capsFor(f, g.children[0])).toHaveLength(2); // one on each face
  });
  it("slide-off moves the cover along its path and back", () => {
    const lid = new THREE.Group();
    lid.position.set(0, 0.1, 0);
    const slide = reveal.slideOff(lid, { to: [0, 0.3, 0] });
    slide.set(1);
    expect(lid.position.y).toBeCloseTo(0.4);
    slide.set(0);
    expect(lid.position.y).toBeCloseTo(0.1);
    slide.set(2);
    expect(lid.position.y).toBeCloseTo(0.4);
  });
  it("a second tool replaces the first", () => {
    const g = target();
    const f = fake();
    section(f, g, { toward: [0, 0, 1] });
    const win = reveal.windowCut(f, g, { size: [0.08, 0.08], toward: [0, 0, 1] });
    expect(capsFor(f, g.children[0])).toHaveLength(5); // the window's five planes, none left from the flat cut
    expect(g.userData.section).toBe(win);
  });
  it("firstSolid skips a hit inside a quarter cut's wedge and keeps one outside it", () => {
    const g = target();
    reveal.quarterCut(fake(), g, { toward: [0, 0, 1] });
    const box = g.children[0];
    const inWedge = { object: box, point: v([0, 0, 0.1]), distance: 1 };
    const outside = { object: box, point: v([-0.1, 0, 0.05]), distance: 2 };
    expect(firstSolid([inWedge, outside])).toBe(outside);
  });
});
