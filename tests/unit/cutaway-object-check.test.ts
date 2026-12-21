import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { closeUp, judgeObject, measureObject, plainParts, tealParts } from "../../engine-kit/anything-3d/starter-cutaway/object-check.js";

const box = (x0: number, y0: number, x1: number, y1: number) => ({ min: [x0, y0, 0], max: [x1, y1, 0.1] });
const lamp = { name: "lamp", size: [0.4, 1, 0.1], parts: [{ name: "base", on: "ground" }, { name: "pole", on: "base" }], moves: [{ name: "tip", part: "pole" }] };
const rest = { base: box(0, 0, 0.4, 0.1), pole: box(0.18, 0.1, 0.22, 1) };
const good = { rest, moves: { tip: { changed: true, at: [rest] } } };
const faults = (m: object, spec: object = lamp) => judgeObject(spec, m).join(" | ");

describe("faults of one object", () => {
  it("passes a joined object that stands and moves", () => {
    expect(judgeObject(lamp, good)).toEqual([]);
  });
  it("names a listed part that was not built", () => {
    expect(faults({ ...good, rest: { base: rest.base } })).toMatch(/pole.*not built/);
  });
  it("names an object of which nothing was drawn", () => {
    expect(faults({ rest: {}, moves: {} })).toContain("nothing was drawn");
  });
  it("names a part that touches nothing it is on", () => {
    expect(faults({ ...good, rest: { ...rest, pole: box(0.18, 0.4, 0.22, 1.1) } })).toContain("pole does not touch base");
  });
  it("names a part that comes loose during its move", () => {
    expect(faults({ ...good, moves: { tip: { changed: true, at: [{ ...rest, pole: box(0.7, 0.1, 0.75, 1) }] } } })).toContain("comes loose from base during tip");
  });
  it("accepts a part fixed to a ceiling or a wall: whether it rests on something is checked in the shot", () => {
    const up = { base: box(0, 2, 0.4, 2.1), pole: box(0.18, 1.1, 0.22, 2) };
    expect(faults({ ...good, rest: up, moves: { tip: { changed: true, at: [up] } } })).toBe("");
  });
  it("names a move that changes nothing, and one that was not measured", () => {
    expect(faults({ ...good, moves: { tip: { changed: false, at: [rest] } } })).toContain("tip changes nothing");
    expect(faults({ ...good, moves: {} })).toContain("tip changes nothing");
  });
  it("names a size more than double or under half of the listed one", () => {
    expect(faults(good, { ...lamp, size: [0.4, 3, 0.1] })).toContain("size");
    expect(faults(good, { ...lamp, size: [0.4, 0.3, 0.1] })).toContain("size");
  });
});

describe("the close picture of a move", () => {
  const wall = { panel: box(0, 0, 4, 3), rotor: box(1, 1, 3, 2), pin: box(3.9, 2.9, 4, 3) };

  it("frames the moving part, over everywhere it goes", () => {
    const m = { rest: wall, moves: { spin: { changed: true, at: [{ ...wall, rotor: box(1, 1, 3.4, 2.6) }] } } };
    const view = closeUp(m, { name: "spin", part: "rotor" })!;
    expect(view.mid[0]).toBeCloseTo(2.2);
    expect(view.size).toBeCloseTo(2.4);
  });
  it("never goes closer than about a third of the object, and never zooms way past the whole object", () => {
    expect(closeUp({ rest: wall, moves: {} }, { name: "tap", part: "pin" })!.size).toBeCloseTo(1.4);
    const huge = { rest: wall, moves: { grow: { changed: true, at: [{ ...wall, rotor: box(-10, 0, 10, 10) }] } } };
    expect(closeUp(huge, { name: "grow", part: "rotor" })!.size).toBeCloseTo(4.4); // 1.1 * whole side (4)
  });
  it("looks across the way the part moves, never along it", () => {
    const rest = { hood: { min: [0, 0, 1], max: [1, 0.2, 2] } };
    const after = (hood: object) => closeUp({ rest, moves: { go: { changed: true, at: [{ hood }] } } }, { name: "go", part: "hood" })!.turn;
    expect(after({ min: [0, 0, 1], max: [1, 0.2, 1.7] })).toBeGreaterThan(1.1); // shortens front to back: seen from the side
    expect(after({ min: [0.4, 0, 1], max: [1.4, 0.2, 2] })).toBeLessThan(0.4); // slides sideways: seen from the front
    expect(after(rest.hood)).toBeCloseTo(Math.PI / 5); // turns or glows in place
  });
  it("keeps a readable three-quarter angle on thin front-facing objects when a move extends in +Z", () => {
    const phone = { frame: { min: [-0.035, 0, -0.004], max: [0.035, 0.14, 0.004] }, field: { min: [-0.03, 0.02, 0.004], max: [0.03, 0.12, 0.006] } };
    const afterField = { ...phone, field: { min: [-0.03, 0.02, 0.004], max: [0.03, 0.12, 0.02] } };
    const turn = closeUp({ rest: phone, moves: { pulse: { changed: true, at: [afterField] } } }, { name: "pulse", part: "field" })!.turn;
    expect(turn).toBeCloseTo(0.62);
  });
  it("shows the whole object when the part was not built", () => {
    expect(closeUp({ rest: wall, moves: {} }, { name: "tap", part: "gone" })).toBeNull();
  });
});

// Three.js is the engine's own install (engine-kit/mango); where that is not installed, only the rules above run.
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("measuring one object", () => {
  const made = () => {
    const group = new THREE.Group(), rim = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 8, 32), new THREE.MeshStandardMaterial());
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial());
    rim.add(ring, hub);
    rim.position.y = 1.1;
    group.add(rim);
    return { group, parts: { rim, hub }, set: (move: string, u: number) => { if (move === "spin") rim.rotation.z = u; } };
  };
  const spec = { name: "wheel", size: [2.2, 2.2, 0.2], parts: [{ name: "rim", on: "ground" }, { name: "hub", on: "rim" }], moves: [{ name: "spin", part: "rim" }, { name: "none", part: "hub" }] };

  it("boxes each part without the parts inside it, sees a turn, and leaves the object at rest", () => {
    const thing = made();
    const m = measureObject(THREE, thing, spec) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(m.rest.hub!.max[0]).toBeCloseTo(0.1);
    expect(m.rest.rim!.max[0]).toBeCloseTo(1.1);
    expect(m.moves.spin!.changed).toBe(true); // a ring turned about its centre has the same box
    expect(m.moves.none!.changed).toBe(false);
    expect(thing.parts.rim.rotation.z).toBe(0);
  });
});

describe("a main part that is only a bare shape", () => {
  /** Just enough of three.js for the walk: a part is a tree of objects, some of them meshes. */
  const node = (children: unknown[] = []) => ({ visible: true, children, updateWorldMatrix() {} });
  const mesh = (type: string, o: { transparent?: boolean } = {}) => ({ ...node(), isMesh: true, geometry: { type, attributes: { position: { count: 0 } } }, material: { transparent: !!o.transparent } });
  const bare = (rest: Record<string, ReturnType<typeof box>>, meshes: Record<string, unknown>) => judgeObject({ name: "fan", size: [1, 1, 1], parts: Object.keys(rest).map((name) => ({ name, on: "ground" })) }, { rest, moves: {}, plain: plainParts({ parts: meshes }, Object.keys(rest)) }).join(" | ");
  const cube = (side: number) => ({ min: [0, 0, 0], max: [side, side, side] });

  it("names a big part that is one bare box, cylinder or sphere", () => {
    for (const type of ["BoxGeometry", "CylinderGeometry", "SphereGeometry"]) expect(bare({ motor: cube(1) }, { motor: node([mesh(type)]) }), type).toContain("motor is only a bare");
  });
  it("passes a detailed part, a shaped one and a small one", () => {
    expect(bare({ motor: cube(1) }, { motor: node([mesh("CylinderGeometry"), mesh("TorusGeometry")]) })).toBe("");
    expect(bare({ motor: cube(1) }, { motor: node([mesh("LatheGeometry")]) })).toBe("");
    expect(bare({ motor: cube(1), pin: cube(0.1) }, { motor: node([mesh("LatheGeometry")]), pin: node([mesh("BoxGeometry")]) })).toBe("");
  });
  it("passes a thin plate or screen, a wire and a glass cover", () => {
    expect(bare({ board: { min: [0, 0, 0], max: [1, 0.02, 0.7] } }, { board: node([mesh("BoxGeometry")]) })).toBe("");
    expect(bare({ wire: { min: [0, 0, 0], max: [1, 0.03, 0.03] } }, { wire: node([mesh("CylinderGeometry")]) })).toBe("");
    expect(bare({ glass: cube(1) }, { glass: node([mesh("SphereGeometry", { transparent: true })]) })).toBe("");
  });
  it("does not count another listed part inside it as its detail", () => {
    const chip = node([mesh("LatheGeometry")]);
    expect(bare({ motor: cube(1), chip: cube(0.1) }, { motor: node([mesh("BoxGeometry"), chip]), chip })).toContain("motor is only a bare");
  });
});

describe("the starter's teal on an object", () => {
  const rest = { motor: { min: [0, 0, 0], max: [1, 1, 1] } };
  const check = (color?: string) => judgeObject({ name: "fan", size: [1, 1, 1], parts: [{ name: "motor", on: "ground", color }] }, { rest, moves: {}, teal: ["motor"] }).join(" | ");
  it("is a fault unless the storyboard chose that colour", () => {
    expect(check("#d9d4c5")).toContain("motor is the starter's teal");
    expect(check("#128577")).toBe("");
  });
  it("is found on any mesh of a part", () => {
    const made = { parts: { motor: { visible: true, children: [{ visible: true, children: [], isMesh: true, material: { color: { getHexString: () => "128577" } } }] } } };
    expect(tealParts(made, ["motor"])).toEqual(["motor"]);
  });
});
