import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { flatBackdrop, judge } from "../../engine-kit/anything-3d/starter-cutaway/framing.js";
import { builtSpec, judgePlace, measurePlace, standIn } from "../../engine-kit/anything-3d/starter-cutaway/place-check.js";

const lift = { name: "lift-shaft", about: "a lift shaft", mounts: ["car-rails"], covers: ["front-wall"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] };
const entry = { stand: [0, 0, 0], camera: { pos: [0, 1.5, 5], look: [0, 1, 0] }, about: "a lift shaft", anchors: { "car-top": [0, 2.2, 0] }, layers: { "car-rails": "mount", "front-wall": "cover", pit: "context" } };
const view = { id: "camera", seen: 0.9, blockers: [], bare: 0.1, backdrop: null };
const good = { stand: { on: "pit", role: "context" }, parts: ["car-rails", "front-wall", "pit"], unroled: [], anchors: { "car-top": "car-rails" }, views: [view] };
const faults = (m: object, e: object = entry, spec: object = lift) => judgePlace(spec, e, { ...good, ...m });

describe("a place built at its scale", () => {
  it("a place's stand-in is built at its scale", () => {
    const spec = builtSpec({ ...lift, size: [0.01, 0.005, 0.01] }, 100);
    expect(spec.size).toEqual([1, 0.5, 1]);
    expect(builtSpec(lift, 1)).toBe(lift);
  });
});

describe("faults of a new place", () => {
  it("passes a clean place", () => {
    expect(judgePlace(lift, entry, good)).toEqual([]);
  });
  it("a stand point in the air", () => {
    expect(faults({ stand: { on: null, role: null } })).toContain("PLACE lift-shaft: the stand point [0, 0, 0] is in the air: put it on a mount or on the floor");
  });
  it("a part with no role", () => {
    expect(faults({ unroled: ["beam"] })).toContain("PLACE lift-shaft: part beam has no role: name it in mounts, covers or context, or leave it out");
  });
  it("a role with no part", () => {
    expect(faults({ parts: ["car-rails", "pit"] })).toContain("PLACE lift-shaft: the role list names front-wall but the place has no part of that name");
  });
  it("a part whose role in the entry is not the storyboard's", () => {
    expect(faults({}, { ...entry, layers: { ...entry.layers, "car-rails": "cover" } })).toContain("PLACE lift-shaft: film/places/lift-shaft.json gives car-rails the role cover, but the storyboard says mount");
  });
  it("an anchor missing from the entry", () => {
    expect(faults({ anchors: {} }, { ...entry, anchors: {} })).toContain("PLACE lift-shaft: the point car-top is missing from film/places/lift-shaft.json anchors");
  });
  it("an anchor not on a mount", () => {
    expect(faults({ anchors: { "car-top": null } })).toContain("PLACE lift-shaft: the point car-top is not on a mount: move it onto what holds the subject");
  });
  it("a box mostly out of view", () => {
    expect(faults({ views: [{ ...view, seen: 0.4 }] })).toContain("PLACE lift-shaft (view camera): only 40% of the subject's box can be seen: move the camera or what covers it");
  });
  it("a mount or context part in the way", () => {
    const got = faults({ views: [{ ...view, blockers: ["car-rails", "pit"] }] });
    expect(got).toContain("PLACE lift-shaft (view camera): car-rails (a mount) stands between the camera and the subject: move it or the camera");
    expect(got).toContain("PLACE lift-shaft (view camera): pit (a context part) stands between the camera and the subject: move it or the camera");
  });
  it("too much bare floor or sky", () => {
    expect(faults({ views: [{ ...view, bare: 0.31 }] })).toContain("PLACE lift-shaft (view camera): 31% of the picture is bare floor or sky: bring the camera in or fill the place round the subject");
    expect(faults({ views: [{ ...view, bare: 0.25 }] }).join()).not.toContain("bare floor");
  });
  it("a flat backdrop, as the shots' rule says it", () => {
    const backdrop = { share: 0.5, dominant: 0.9 };
    const line = flatBackdrop("x", backdrop)[0]!.replace(/^x: /, "");
    expect(faults({ views: [{ ...view, id: "front", backdrop }] })).toContain(`PLACE lift-shaft (view front): ${line}`);
    expect(judge("s01", { box: { x0: 0.2, y0: 0.3, x1: 0.8, y1: 0.7 }, seen: 0.9, hidden: [], backdrop })).toContain(`s01: ${line}`);
    expect(flatBackdrop("x", { share: 0.2, dominant: 0.9 })).toEqual([]);
  });
});

const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("measuring a real place", () => {
  type O = { add(...o: unknown[]): void; name: string; userData: Record<string, unknown>; updateMatrixWorld(f: boolean): void };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, parent: O, name = "") => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial());
    m.position.set(x, y, z); m.name = name; parent.add(m); return m;
  };
  /** A shaft: a floor (pit), two rails up the sides (mount), a back wall, a front wall in front of the box (cover). */
  const scene = (o: { front?: boolean; stand?: number; roles?: Record<string, string> } = {}) => {
    const front = new THREE.Group() as O, far = new THREE.Group() as O;
    front.userData = { near: true, roles: o.roles ?? entry.layers };
    box(4, 0.1, 4, 0, -0.05, 0, front, "pit");
    const rails = new THREE.Group(); rails.name = "car-rails"; front.add(rails);
    box(0.1, 3, 0.1, -0.8, 1.5, 0, rails, "rail-left"); box(0.1, 3, 0.1, 0.8, 1.5, 0, rails, "rail-right");
    if (o.front !== false) box(4, 3, 0.1, 0, 1.5, 1.2, front, "front-wall");
    box(0.3, 0.3, 0.3, 1.5, 0.15, -1, front, "bucket"); // named, with no role
    for (const x of [-2, -1, 0, 1, 2]) box(0.9, 4, 0.2, x, 2, -3, far);
    const subject = box(1.4, 2.2, 1.4, 0, 1.1 + (o.stand ?? 0), 0, new THREE.Group() as O);
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 500);
    front.updateMatrixWorld(true); far.updateMatrixWorld(true); subject.updateMatrixWorld(true);
    return { front, far, box: subject, camera };
  };
  const views = [{ id: "camera", pos: [0, 1.5, 9], look: [0, 1.1, 0] }];
  const run = (o?: Parameters<typeof scene>[0], v = views, stand = [0, 0, 0]) => measurePlace(THREE, { ...scene(o), stand, anchors: { "car-top": [0.8, 2.2, 0] }, views: v }, lift);

  it("finds what the stand point stands on, the parts and what has no role", () => {
    const m = run();
    expect(m.stand.on).toBe("pit");
    expect(m.parts).toEqual(expect.arrayContaining(["pit", "car-rails", "front-wall", "bucket"]));
    expect(m.unroled).toEqual(["bucket"]); // rail-left sits inside a part with a role
    expect(m.anchors["car-top"]).toBe("car-rails");
  });
  it("a stand point in the air", () => {
    expect(run({}, views, [0, 4, 0]).stand.on).toBeNull(); // above the rails (3 m, and a quarter of the 2.2 m subject round them)
  });
  it("a stand point on a mount, off the floor (a disc on a hub, a car between its rails)", () => {
    expect(run({}, views, [0.8, 1, 0]).stand).toEqual({ on: "car-rails", role: "mount" });
    expect(run({}, views, [0, 1, 0]).stand).toEqual({ on: "car-rails", role: "mount" });
  });
  it("opens the front wall to see the box, and measures the view", () => {
    const [v] = run().views;
    expect(v!.id).toBe("camera");
    expect(v!.seen).toBeGreaterThan(0.6);
    expect(v!.blockers).toEqual([]);
    expect(v!.bare).toBeLessThan(0.5);
  });
  it("a mount in the way is a blocker", () => {
    const [v] = run({ front: false }, [{ id: "side", pos: [9, 1.1, 0], look: [0, 1.1, 0] }]).views;
    expect(v!.blockers).toContain("car-rails");
  });
  it("counts the box's faces, not only its corners: thin bands over its top and bottom edges hide little", () => {
    // The lift film: a 12 m box from the pit floor into the machine room; the landing floor and the machine room floor
    // hid its 8 corners, and a box measured by its corners alone was "50% seen" while most of it was in plain view.
    const front = new THREE.Group() as O, far = new THREE.Group() as O;
    front.userData = { near: true, roles: { pit: "context", sill: "context", slab: "context" } };
    box(4, 0.1, 4, 0, -0.05, 0, front, "pit");
    box(4, 0.3, 0.2, 0, 0.15, 1.0, front, "sill");
    box(4, 0.3, 0.2, 0, 2.85, 1.0, front, "slab");
    const subject = standIn(THREE, [1.4, 3, 1.4]);
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 500);
    front.updateMatrixWorld(true); subject.updateMatrixWorld(true);
    const [v] = measurePlace(THREE, { front, far, box: subject, camera, stand: [0, 0, 0], views: [{ id: "camera", pos: [0, 1.5, 9], look: [0, 1.5, 0] }] }, lift).views;
    expect(v!.seen).toBeGreaterThan(0.6);
  });
  it("the stand-in stands on the stand point, at the subject's size", () => {
    const b = standIn(THREE, [1.4, 3, 1.4]);
    b.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(b);
    expect([bb.min.y, bb.max.y]).toEqual([0, 3]);
    expect(bb.max.x - bb.min.x).toBeCloseTo(1.4);
  });
  it("a camera looking at the sky sees it bare", () => {
    const [v] = run({}, [{ id: "up", pos: [0, 0.5, 9], look: [0, 6, 0] }]).views;
    expect(v!.bare).toBeGreaterThan(0.25);
  });
});
