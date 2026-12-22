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
  // A snow film's flakes and cloud hang in the air on purpose: the object marks itself so the shots' floating check skips it,
  // and the mark is measured against the storyboard, so a grounded thing cannot use it to hide a real float.
  it("asks a free object to mark itself free, and a grounded one not to", () => {
    expect(faults({ ...good, free: false }, { ...lamp, free: true })).toContain("set group.userData.free = true");
    expect(faults({ ...good, free: true }, { ...lamp, free: true })).toBe("");
    expect(faults({ ...good, free: true })).toContain("remove group.userData.free");
    expect(faults({ ...good, free: false })).toBe("");
  });
  it("counts a part that only grows from nothing as built, and sizes the object by its biggest state", () => {
    const seedOnly = { base: box(0.19, 0, 0.21, 0.02) };
    const grown = { base: box(0.19, 0, 0.21, 0.02), pole: box(0.18, 0.02, 0.22, 1) };
    const spec = { ...lamp, parts: [{ name: "base", on: "ground" }, { name: "pole", on: "base" }] };
    expect(faults({ rest: seedOnly, full: grown, moves: { tip: { changed: true, at: [grown] } } }, spec)).toBe("");
    expect(faults({ rest: seedOnly, full: seedOnly, moves: { tip: { changed: true, at: [seedOnly] } } }, spec)).toContain("pole was not built");
  });
  it("lets a part grow on a holder that is still growing, and names one that comes loose from a grown holder", () => {
    const full = { base: box(0, 0, 0.4, 0.1), pole: box(0.18, 0.1, 0.22, 1) };
    const growing = { base: box(0.19, 0, 0.21, 0.01), pole: box(0.3, 0.1, 0.34, 1) };
    const loose = { base: box(0, 0, 0.4, 0.1), pole: box(0.7, 0.1, 0.75, 1) };
    expect(faults({ rest: full, full, moves: { tip: { changed: true, at: [growing] } } })).toBe("");
    expect(faults({ rest: full, full, moves: { tip: { changed: true, at: [loose] } } })).toContain("comes loose from base during tip");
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

  // Film d4e3b220: a snow crystal built full, whose set("grow-arms", 0) took its arms away, was measured full and passed, while
  // its pictures (every move at 0) showed a bare seed. Rest is now measured as the pictures show it; a part that only grows
  // from nothing counts as built, and the size is the biggest state's.
  const crystal = (dodge = false) => {
    const group = new THREE.Group(), seed = new THREE.Mesh(new THREE.SphereGeometry(0.01), new THREE.MeshStandardMaterial());
    const arms = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.01), new THREE.MeshStandardMaterial());
    seed.position.y = 0.01; arms.position.y = 0.01; group.add(seed, arms);
    return { group, parts: { seed, arms }, set: (move: string, u: number) => { if (move === "grow-arms") arms.visible = u > 0; if (dodge && move === "tumble") arms.visible = true; } };
  };
  const growSpec = { name: "crystal", size: [0.12, 0.02, 0.12], parts: [{ name: "seed", on: "ground" }, { name: "arms", on: "seed" }], moves: [{ name: "grow-arms", part: "arms", how: "grow" }] };

  it("measures rest with every move at 0, as the pictures show it", () => {
    const m = measureObject(THREE, crystal(), growSpec) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(m.rest.arms).toBeUndefined();
    expect(m.full.arms).toBeDefined();
    expect(judgeObject(growSpec, m)).toEqual([]);
  });

  it("resets the moves in the pictures' order, so a move that regrows the rest is seen as the pictures see it", () => {
    const spec = { ...growSpec, moves: [...growSpec.moves, { name: "tumble", part: "seed" }] };
    const m = measureObject(THREE, crystal(true), spec) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(m.rest.arms).toBeDefined();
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

describe.skipIf(!existsSync(path.resolve("engine-kit/mango/node_modules/three/build/three.module.js")))("an object seen from the cameras of the shots that show its parts", async () => {
  const T = await import(/* @vite-ignore */ path.resolve("engine-kit/mango/node_modules/three/build/three.module.js"));
  const { viewFaults } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  const spec = { name: "caliper", size: [0.2, 0.12, 0.12], parts: [{ name: "housing", on: "ground" }, { name: "piston", on: "housing" }], moves: [{ name: "squeeze", part: "piston" }] };
  /** A closed housing with a round piston inside; squeeze moves the piston out along +z. */
  const caliper = (cut: boolean) => {
    const group = new T.Group(), housing = new T.Group();
    housing.add(new T.Mesh(new T.BoxGeometry(0.2, 0.12, 0.12), new T.MeshStandardMaterial()));
    const piston = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.04, 24), new T.MeshStandardMaterial());
    group.add(housing, piston);
    if (cut) section({ THREE: T, renderer: null }, housing, { toward: [0, 0, -5] }); // cut facing away: the check must turn it
    const moved: number[] = [];
    return { group, parts: { housing, piston }, set: (_: string, u: number) => { moved.push(u); piston.position.z = 0.02 * u; }, moved };
  };
  const view = { id: "s03", place: "car-wheel", parts: ["piston"], from: [[0, 0.2, 1]], state: { squeeze: 1 } };

  it("finds a part the shot must show that its camera cannot see, and says which shot and how to open it", () => {
    const out = viewFaults(T, caliper(false), spec, [view]).join(" | ");
    expect(out).toBe("caliper: from s03's camera (the car-wheel view) these parts it names are hidden (share in view, and what stands in front): piston 0% behind housing. Open what stands in front: a closed body round them is cut with machine.section(f, thatBody), which turns the cut to each shot's camera; a part they sit behind (a disc, a cover) is moved or cut back so they show; never make anything see-through");
  });
  it("names the part in front when it is not the housing, so the fix opens the right one", () => {
    const made = caliper(true), disc = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.01, 32), new T.MeshStandardMaterial());
    disc.rotation.x = Math.PI / 2; disc.position.z = 0.1; // a disc between the camera and the cut housing
    made.group.add(disc);
    const out = viewFaults(T, { ...made, parts: { ...made.parts, disc } }, spec, [view]).join();
    expect(out).toContain("piston 0% behind disc");
    expect(out).not.toContain("behind housing");
  });
  it("sees it through a housing cut with machine.section, which turns to that camera", () => {
    expect(viewFaults(T, caliper(true), spec, [view])).toEqual([]);
  });
  it("puts the object in the shot's end state to look, and back at rest after", () => {
    const made = caliper(true);
    viewFaults(T, made, spec, [view]);
    expect(made.moved).toEqual([1, 0]);
  });
  it("lets a place with two sides pass when the part shows from one of them", () => {
    const made = caliper(false);
    made.parts.housing.position.z = -0.2; // the piston sits in front of the housing, seen from +z only
    expect(viewFaults(T, made, spec, [{ ...view, from: [[0, 0, -1], [0, 0, 1]] }])).toEqual([]);
    expect(viewFaults(T, caliper(false), spec, [{ ...view, from: [[0, 0, -1], [0, 0, 1]] }]).join()).toContain("(the car-wheel view from either side)");
  });
  it("leaves a part that was not built to the other checks", () => {
    expect(viewFaults(T, caliper(false), spec, [{ ...view, parts: ["pad"] }])).toEqual([]);
  });
});

describe("two faces in the same place", () => {
  it("says which parts have them and how to fix it", () => {
    const m = { ...good, overlaps: [["disc", "heat-ring"]] };
    expect(faults(m)).toContain("lamp: disc and heat-ring have faces in the same place, so they flicker: move one off the other by a millimetre, or light the part itself with fx.heat");
    expect(faults({ ...good, overlaps: [["disc", "disc"]] })).toContain("lamp: disc has two faces in the same place, so they flicker:");
  });
});

describe.skipIf(!existsSync(path.resolve("engine-kit/mango/node_modules/three/build/three.module.js")))("finding faces in the same place, and heat that lights the part itself", async () => {
  const T = await import(/* @vite-ignore */ path.resolve("engine-kit/mango/node_modules/three/build/three.module.js"));
  const { sameFaces } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
  const { heat } = await import("../../engine-kit/anything-3d/starter-cutaway/effects.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  /** A disc plate with a glow ring laid on its front face (z = 0.005), or lifted off it by gap. */
  const brake = (gap: number) => {
    const group = new T.Group(), disc = new T.Group(), ring = new T.Group();
    const plate = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 0.01, 48), new T.MeshStandardMaterial());
    plate.rotation.x = Math.PI / 2;
    disc.add(plate);
    const glow = new T.Mesh(new T.RingGeometry(0.08, 0.14, 48), new T.MeshBasicMaterial({ transparent: true, opacity: 0.6, side: T.DoubleSide }));
    glow.position.z = 0.005 + gap;
    ring.add(glow);
    group.add(disc, ring);
    group.updateMatrixWorld(true);
    return { group, parts: { disc, "heat-ring": ring } };
  };
  it("is measured with the rest of the object, so the page says it", async () => {
    const { measureObject } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
    const spec = { name: "brake", size: [0.3, 0.3, 0.01], parts: [{ name: "disc", on: "ground" }, { name: "heat-ring", on: "disc" }], moves: [] };
    expect(measureObject(T, brake(0), spec).overlaps).toEqual([["disc", "heat-ring"]]);
  });
  it("finds a glow laid flat on a face, by the parts it belongs to, also inside one part", () => {
    expect(sameFaces(T, brake(0))).toEqual([["disc", "heat-ring"]]);
    const one = brake(0);
    expect(sameFaces(T, { group: one.group, parts: { disc: one.group } })).toEqual([["disc", "disc"]]);
  });
  it("lets through faces in the same place that look the same (one rubber boot's cap on its sleeve), since nothing shows", () => {
    const group = new T.Group(), rubber = new T.MeshStandardMaterial({ color: "#1c1c1e" });
    const sleeve = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.024, 20), rubber);
    const cap = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.003, 20), new T.MeshStandardMaterial({ color: "#1c1c1e" }));
    cap.position.y = 0.0105; // its top on the sleeve's top
    group.add(sleeve, cap);
    expect(sameFaces(T, { group, parts: { boot: group } })).toEqual([]);
  });
  it("lets through parts that only touch back to back, like a bolt head sitting on a plate", () => {
    const group = new T.Group(), plate = new T.Mesh(new T.BoxGeometry(0.2, 0.01, 0.2), new T.MeshStandardMaterial({ color: "#3a6ea5", side: T.DoubleSide }));
    const head = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.01, 6), new T.MeshStandardMaterial({ color: "#c0c4ca", side: T.DoubleSide }));
    head.position.y = 0.01; // its underside on the plate's top
    group.add(plate, head);
    expect(sameFaces(T, { group, parts: { plate, bolt: head } })).toEqual([]);
  });
  it("lets through a glow lifted a millimetre off, and a housing's own cut faces", () => {
    expect(sameFaces(T, brake(0.001))).toEqual([]);
    const made = brake(0.001);
    section({ THREE: T, renderer: null }, made.parts.disc, { toward: [0, 0, 5] });
    expect(sameFaces(T, made)).toEqual([]);
  });
  it("heats the part's own surface, with nothing laid over it", () => {
    const shared = new T.MeshStandardMaterial({ color: "#888888" });
    const disc = new T.Group(), other = new T.Mesh(new T.BoxGeometry(), shared);
    disc.add(new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 0.01, 48), shared));
    const before = disc.children.length;
    const hot = heat({ THREE: T }, disc, { color: "#ff5a1f" });
    expect(disc.children.length).toBe(before);
    const mat = (disc.children[0] as InstanceType<typeof T.Mesh>).material as InstanceType<typeof T.MeshStandardMaterial>;
    hot.set(0);
    expect(mat.emissiveIntensity).toBe(0);
    hot.set(1);
    expect(mat.emissiveIntensity).toBeGreaterThan(1);
    expect(mat.emissive.getHexString()).toBe("ff5a1f");
    expect(shared.emissiveIntensity).toBe(1); // a material another part shares is never heated with it
    expect((other.material as typeof shared).emissive.getHexString()).toBe("000000");
  });
});
