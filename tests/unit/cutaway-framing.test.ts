import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { cutJumps, fastTurn, judge, judgeMoving, measure, repeatedCameras, unseenChange, underHeadline } from "../../engine-kit/anything-3d/starter-cutaway/framing.js";
import { snapshot } from "../../engine-kit/anything-3d/starter-cutaway/stage.js";

// What the page measures of a shot's approved picture, in shares of the frame.
const good = { box: { x0: 0.2, y0: 0.3, x1: 0.8, y1: 0.7 }, seen: 0.9, hidden: [] };

describe("framing faults of a shot", () => {
  it("passes a subject that is large, whole and in plain view", () => {
    expect(judge("s01", good)).toEqual([]);
    expect(judge("s01", { ...good, box: { x0: 0.4, y0: 0.2, x1: 0.6, y1: 0.6 } })).toEqual([]); // tall counts too
  });

  it("names a shot with no subject, a small one, a cut one, a covered one and a label on a covered thing", () => {
    expect(judge("s01", null).join()).toContain("focus");
    expect(judge("s01", { ...good, box: { x0: 0.4, y0: 0.45, x1: 0.6, y1: 0.55 } }).join()).toMatch(/s01: .*20% of the width/);
    expect(judge("s01", { ...good, box: { x0: -0.1, y0: 0.3, x1: 0.8, y1: 0.7 } }).join()).toContain("cut off");
    expect(judge("s01", { ...good, seen: 0.3 }).join()).toContain("30%");
    expect(judge("s01", { ...good, seen: 0.3 }).join()).toContain("never what holds the subject");
    expect(judge("s01", { ...good, hidden: ["Spark"] }).join()).toContain('"Spark"');
  });
});

describe("things that rest on nothing", () => {
  it("names each floating object of a shot", () => {
    expect(judge("s02", { ...good, floating: ["sensor"] }).join()).toMatch(/s02: sensor floats/);
    expect(judge("s02", { ...good, floating: [] })).toEqual([]);
  });
});

describe("automatic label and gauge overlap checks", () => {
  it("reports overlapping labels/gauges and more than three labels", () => {
    expect(judge("s01", { ...good, overlaps: [["Toothed wheel", "Pull"]] }).join()).toContain('"Toothed wheel" overlaps "Pull"');
    expect(judge("s01", { ...good, labelCount: 4 }).join()).toContain("4 labels shown (max 3)");
    expect(judge("s01", { ...good, overlaps: [], labelCount: 3 })).toEqual([]);
  });
});

describe("two shots in a row with the same camera", () => {
  const cam = (pos: number[], look: number[] = [0, 0, 0]) => ({ camera: { pos, look } });
  it("names the later shot, and asks for a different framing", () => {
    const out = repeatedCameras([{ id: "s01", ...cam([0.2, 3.4, 6]) }, { id: "s02", ...cam([0.2, 3.4, 6]) }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^s02: .*same camera as s01/);
  });
  it("also catches a camera that differs by a hair", () => {
    expect(repeatedCameras([{ id: "s01", ...cam([0.2, 3.4, 6]) }, { id: "s02", ...cam([0.21, 3.41, 6.02]) }])).toHaveLength(1);
    // A fix shown in its break's view is meant to look the same.
    expect(repeatedCameras([{ id: "s01", ...cam([0.2, 3.4, 6]) }, { id: "s02", ...cam([0.2, 3.4, 6]), holds: true }])).toEqual([]);
  });
  it("lets a real change of distance, side or target through", () => {
    expect(repeatedCameras([{ id: "s01", ...cam([0, 3, 6]) }, { id: "s02", ...cam([0, 3, 3]) }])).toEqual([]); // closer
    expect(repeatedCameras([{ id: "s01", ...cam([0, 3, 6]) }, { id: "s02", ...cam([4, 3, 6]) }])).toEqual([]); // from the side
    expect(repeatedCameras([{ id: "s01", ...cam([0, 3, 6]) }, { id: "s02", ...cam([0, 3, 6], [1.5, 0, 0]) }])).toEqual([]); // looks elsewhere
  });
  it("compares only neighbours, and skips a shot that names no camera", () => {
    const a = { id: "s01", ...cam([0, 3, 6]) }, b = { id: "s02", ...cam([0, 3, 3]) }, c = { id: "s03", ...cam([0, 3, 6]) };
    expect(repeatedCameras([a, b, c])).toEqual([]);
    expect(repeatedCameras([a, { id: "s02" }, { ...c }])).toEqual([]);
  });
});

describe("two shots in a row that look the same from one place", () => {
  const at = (place: string, pos: number[], look: number[]) => ({ place, camera: { pos, look } });
  it("names the later shot when it stands on the same side at the same distance (the ocean film's s02 and s03)", () => {
    const out = repeatedCameras([{ id: "s02", ...at("beach", [14.5, 9.5, 13], [1.6, 1.5, -1.5]) }, { id: "s03", ...at("beach", [13, 10, 16.5], [3.7, 1.8, 0.3]) }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^s03: looks the same as s02/);
  });
  it("names the water tank film's close-up and medium shot taken from one spot", () => {
    expect(repeatedCameras([{ id: "s03", ...at("rooftop", [1.3, 1.7, 4.3], [0, 0.85, 0]) }, { id: "s04", ...at("rooftop", [0.9, 1.7, 4.4], [-0.2, 1.05, 0]) }])).toHaveLength(1);
  });
  it("lets a turn to another side, a push-in or another place through", () => {
    expect(repeatedCameras([{ id: "s01", ...at("beach", [0, 3, 6], [0, 0, 0]) }, { id: "s02", ...at("beach", [4, 3, 6], [0, 0, 0]) }])).toEqual([]); // from the side
    expect(repeatedCameras([{ id: "s01", ...at("beach", [0, 3, 6], [0, 0, 0]) }, { id: "s02", ...at("beach", [0, 3, 3], [0, 0, 0]) }])).toEqual([]); // closer
    expect(repeatedCameras([{ id: "s01", ...at("beach", [14.5, 9.5, 13], [1.6, 1.5, -1.5]) }, { id: "s02", ...at("underwater", [13, 10, 16.5], [3.7, 1.8, 0.3]) }])).toEqual([]);
  });
  it("judges shots with no named place by the exact camera only", () => {
    expect(repeatedCameras([{ id: "s01", camera: { pos: [14.5, 9.5, 13], look: [1.6, 1.5, -1.5] } }, { id: "s02", camera: { pos: [13, 10, 16.5], look: [3.7, 1.8, 0.3] } }])).toEqual([]);
  });
});

describe("an object that jumps at a cut", () => {
  const part = (c: number[], s: number[], on = true, label = "") => ({ c, s, on, label });
  const tank = (water: number, stream = true) => ({ size: 1.2, parts: { "/0": part([0, 0.6, 0], [1, 1.2, 1], true, "shell"), "/1": part([0, water / 2, 0], [0.9, water, 0.9], true, "water"), "/2": part([0, 1, 0], [0.02, 0.3, 0.02], stream, "stream") } });
  const cut = (end: ReturnType<typeof tank>, start: ReturnType<typeof tank>) => cutJumps([{ from: "s02", to: "s03", name: "water-tank", end, start }]);
  it("names the later shot when a part starts far from where the shot before left it (the tank film: full, then a third full)", () => {
    const out = cut(tank(1.2), tank(0.36));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^s03: at the cut from s02, water-tank jumps \(its water moves 70% of its size\)/);
  });
  it("names a part that appears or vanishes at the cut", () => {
    expect(cut(tank(1.2, false), tank(1.2, true))[0]).toContain("its stream appears");
  });
  it("lets a cut through where everything carries on, or wobbles a little", () => {
    expect(cut(tank(0.96), tank(0.96))).toEqual([]);
    expect(cut(tank(0.96), tank(1.0))).toEqual([]); // 3%: a ripple, not a jump
  });
  it("leaves out small parts that move through every shot on their own (flow dots, drops)", () => {
    const dots = (y: number) => ({ ...tank(1), parts: { ...tank(1).parts, "/7": part([0, y, 0], [0.06, 0.06, 0.06]) } });
    expect(cut(dots(0.1), dots(1.1))).toEqual([]);
  });
  it("leaves parts out that only one shot has (a shot's own extra pieces) and parts hidden in both", () => {
    const extra = { ...tank(1), parts: { ...tank(1).parts, "/9": part([5, 5, 5], [1, 1, 1]) } };
    expect(cut(tank(1), extra)).toEqual([]);
    expect(cut(tank(1, false), { ...tank(1, false), parts: { ...tank(1, false).parts, "/2": part([3, 3, 3], [0.02, 0.3, 0.02], false) } })).toEqual([]);
  });
});

describe("a backdrop that reads as one flat wall", () => {
  it("names a shot whose backdrop is mostly one surface", () => {
    expect(judge("s01", { ...good, backdrop: { share: 0.4, dominant: 0.93 } }).join()).toMatch(/s01: .*backdrop.*93%/);
  });
  it("lets through a backdrop with several things in it, or one that hardly shows", () => {
    expect(judge("s01", { ...good, backdrop: { share: 0.75, dominant: 0.26 } })).toEqual([]);
    expect(judge("s01", { ...good, backdrop: { share: 0.1, dominant: 0.95 } })).toEqual([]); // a close-up with a sliver behind it
    expect(judge("s01", { ...good, backdrop: null })).toEqual([]); // the shot draws no backdrop
  });
});

// Film 58567410: s04's counterweight stayed outside the picture for its first two seconds, with its labels pointing at the edge;
// every check looked only at the shot's end. A moving shot is now also measured at its start and in its middle, held only to
// what a viewer cannot follow (the subject out of the picture or behind things, a label pointing outside), never to size or
// backdrop: movement may pull wide.
describe("a moving shot measured at its start and in its middle", () => {
  const m = { ...good, inFrame: 1, offFrame: [] };
  it("passes a subject in the picture, even a small one against a plain wall", () => {
    expect(judgeMoving("s04", "start", m)).toEqual([]);
    expect(judgeMoving("s04", "middle", { ...m, box: { x0: 0.45, y0: 0.45, x1: 0.55, y1: 0.55 }, backdrop: { share: 0.6, dominant: 0.95 }, overlaps: [["A", "B"]] })).toEqual([]);
    expect(judgeMoving("s04", "start", null)).toEqual([]); // no focus: the end check says so
  });
  it("names a subject mostly outside the picture, one mostly hidden, and a label that points outside the picture", () => {
    expect(judgeMoving("s04", "start", { ...m, inFrame: 0.2 })).toEqual(["s04: at the start of the shot only 20% of the focus is in the picture: keep what the shot is about in the picture from its first frame to its last (start it in view, or move the camera with it)"]);
    expect(judgeMoving("s04", "start", { ...m, inFrame: 0.5 })).toEqual([]); // half in is still something to follow
    expect(judgeMoving("s04", "middle", { ...m, seen: 0.2 })).toEqual(["s04: in the middle of the shot only 20% of the focus can be seen, the rest is behind other things: turn the camera, or cut away or remove what covers it, never what holds the subject"]);
    expect(judgeMoving("s04", "middle", { ...m, seen: 0.3 })).toEqual([]);
    expect(judgeMoving("s04", "start", { ...m, offFrame: ["Iron plates"] })).toEqual(['s04: at the start of the shot the label "Iron plates" points outside the picture: show it only while its part is in view']);
    expect(judgeMoving("s04", "middle", { ...m, hidden: ["Iron plates"] })).toEqual(['s04: in the middle of the shot the label "Iron plates" points at something hidden behind another part: keep its part in view while the label shows']);
  });
});

describe("a picture that is mostly empty sky", () => {
  it("names a shot with more than a quarter of nothing in it", () => {
    expect(judge("s02", { ...good, sky: 0.67 }).join()).toMatch(/s02: 67% of the picture is empty sky/);
    expect(judge("s02", { ...good, sky: 0.25 })).toEqual([]);
    expect(judge("s02", good)).toEqual([]);
  });
});

describe("a thing the shot is about that other things cover", () => {
  it("names each one that is mostly hidden", () => {
    expect(judge("s01", { ...good, hiddenObjects: [{ name: "phone", seen: 0.4 }] }).join()).toMatch(/s01: phone is only 40% in view/);
    expect(judge("s01", { ...good, hiddenObjects: [] })).toEqual([]);
    expect(judge("s01", { ...good, cutObjects: ["ring"] }).join()).toMatch(/s01: ring is cut off by the frame/);
  });
});

const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

type Obj = { add(...o: unknown[]): void; position: { set(x: number, y: number, z: number): void }; name: string };
describe.skipIf(!THREE)("measuring a real scene", () => {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, parent: Obj, name = "") => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial());
    m.position.set(x, y, z); m.name = name; parent.add(m); return m;
  };
  const camera = () => { const c = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 500); c.position.set(0, 0, 10); c.lookAt(0, 0, 0); c.updateMatrixWorld(true); return c; };
  it("leaves out a part that one of the two shots hides because it belongs to another shot", () => {
    const pose = (away: boolean) => {
      const group = new THREE.Group(), box = (name: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); m.name = name; group.add(m); return m; };
      box("brush");
      const bucket = box("bucket");
      bucket.visible = !away;
      if (away) bucket.userData.away = true;
      box("post");
      return snapshot(THREE, group);
    };
    const jumps = (end: boolean, start: boolean) => cutJumps([{ from: "s02", to: "s03", name: "brush-arm", end: pose(end), start: pose(start) }]);
    expect(jumps(false, true)).toEqual([]);
    expect(jumps(true, false)).toEqual([]);
    expect(Object.values(pose(true).parts).map((x) => (x as { label: string }).label)).toEqual(["brush", "post"]);
  });

  it("says when the person covers the subject, and when the frame cuts their head but not when it leaves the head out", () => {
    const run = (headY: number, bodyZ: number) => {
      const g = new THREE.Group(), subject = box(1, 1, 1, 0, 0, 0, g), person = new THREE.Group(), head = new THREE.Bone();
      person.userData.person = "hero"; head.name = "head"; head.position.set(0.6, headY, 0); person.add(head); g.add(person);
      box(3, 3, 0.1, 0, 0, bodyZ, person);
      g.updateMatrixWorld(true);
      return measure(THREE, camera(), [g], [subject], [], [], null, [])!;
    };
    expect(run(1, 3)).toMatchObject({ behindPerson: true, headCut: false }); // the camera sees 2.68 m up at the subject
    expect(judge("s01", run(1, 3)).join()).toContain("the rest is behind the person");
    expect(run(1, -3)).toMatchObject({ seen: 1, behindPerson: false, headCut: false });
    expect(run(2.5, -3).headCut).toBe(true);
    expect(judge("s01", run(2.5, -3)).join()).toContain("the frame cuts the person's head");
    expect(run(4, -3).headCut).toBe(false);
  });

  it("measures how much of the picture nothing is drawn in: a wall or the ground fills it, glass and a hidden part do not", () => {
    const subject = new THREE.Group(); box(1, 1, 1, 0, 0, 0, subject);
    const run = (far: Obj, objects: unknown[] = []) => { const things = [subject, far]; things.forEach((o) => o.updateMatrixWorld(true)); return measure(THREE, camera(), things, [subject], [], objects as never, far as never, [])!.sky as number; };
    const none = new THREE.Group(), wall = new THREE.Group(), half = new THREE.Group(), glass = new THREE.Group(), hidden = new THREE.Group();
    box(60, 40, 1, 0, 0, -20, wall);
    box(60, 40, 1, 0, -20, -20, half); // its top edge at the middle of the picture
    box(60, 40, 1, 0, 0, -20, glass).material = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2, userData: { seeThrough: true } });
    box(60, 40, 1, 0, 0, -20, hidden).visible = false;
    expect(run(none)).toBeGreaterThan(0.9);
    expect(run(wall)).toBe(0);
    expect(run(half)).toBeGreaterThan(0.4); expect(run(half)).toBeLessThan(0.55);
    expect(run(glass)).toBeGreaterThan(0.9);
    expect(run(hidden)).toBeGreaterThan(0.9);
    // a thing that hangs in the air on purpose stands in the sky: that is its place
    const cloud = new THREE.Group(); cloud.userData.free = true;
    expect(run(none, [cloud])).toBe(0);
  });
  it("finds a backdrop that is one wall, and not one with a window, a lamp and a bench in view", () => {
    const flat = new THREE.Group(); box(60, 40, 1, 0, 0, -20, flat);
    const rich = new THREE.Group(); // three shop fronts side by side, with a lamp post in front
    for (const x of [-3, 0, 3]) box(3, 40, 1, x, 0, -20, rich);
    box(0.4, 12, 0.4, 1, 0, -15, rich);
    const subject = new THREE.Group(); box(2, 2, 2, 0, 0, 0, subject);
    const run = (far: Obj) => { const things = [subject, far]; things.forEach((o) => o.updateMatrixWorld(true)); return measure(THREE, camera(), things, [subject], [], [], far as never, []); };
    expect(run(flat)!.backdrop!.dominant).toBeGreaterThan(0.9);
    expect(run(rich)!.backdrop!.dominant).toBeLessThan(0.6);
    expect(judge("s01", run(flat)).join()).toContain("backdrop");
    expect(judge("s01", run(rich)).join()).not.toContain("backdrop");
  });

  it("finds an object a bigger thing stands in front of, and passes one in plain view", () => {
    const g = new THREE.Group();
    const phone = new THREE.Group(); phone.name = "phone"; box(1, 2, 0.1, 0, 0, 0, phone);
    const glove = new THREE.Group(); glove.name = "glove"; box(3, 3, 0.5, 0, 0, 3, glove);
    g.add(phone, glove);
    const run = (objects: Obj[]) => { g.updateMatrixWorld(true); return measure(THREE, camera(), [g], [phone], [], objects, null, []); };
    const covered = run([phone, glove]);
    expect(covered!.hiddenObjects!.map((o: { name: string }) => o.name)).toEqual(["phone"]);
    glove.position.set(5, 0, 3);
    expect(run([phone, glove])!.hiddenObjects).toEqual([]);
  });

  // Film b95e04b2: the drawing made the caliper, disc and pad 14-22% see-through to show the pistons, and the measurement let
  // it pass. A part made see-through on the fly covers what is behind it; glass, a liquid or an effect meant to be seen through
  // (material.userData.seeThrough, or an effects.js group) does not.
  it("counts a part made see-through on the fly as covering, and glass or an effect meant to be seen through as not", () => {
    const seenBehind = (cover: (g: Obj) => void) => {
      const g = new THREE.Group();
      const piston = new THREE.Group(); box(1, 1, 0.2, 0, 0, 0, piston);
      g.add(piston);
      cover(g);
      g.updateMatrixWorld(true);
      return measure(THREE, camera(), [g], [piston], [], [], null, [])!.seen;
    };
    const ghosted = (g: Obj) => {
      const m = box(3, 3, 0.1, 0, 0, 2, g) as unknown as { material: { transparent: boolean; opacity: number; depthWrite: boolean } };
      m.material.transparent = true; m.material.opacity = 0.16; m.material.depthWrite = false;
    };
    const glass = (g: Obj) => {
      const m = box(3, 3, 0.1, 0, 0, 2, g) as unknown as { material: { transparent: boolean; opacity: number; userData: Record<string, unknown> } };
      m.material.transparent = true; m.material.opacity = 0.14; m.material.userData.seeThrough = true;
    };
    const effect = (g: Obj) => {
      const fx = new THREE.Group(); fx.userData.effect = true; g.add(fx);
      const m = box(3, 3, 0.1, 0, 0, 2, fx) as unknown as { material: { transparent: boolean; opacity: number } };
      m.material.transparent = true; m.material.opacity = 0.3;
    };
    expect(seenBehind(ghosted)).toBeLessThan(0.2);
    expect(seenBehind(glass)).toBeGreaterThan(0.9);
    expect(seenBehind(effect)).toBeGreaterThan(0.9);
  });

  it("measures how much of the focus is inside the picture, and which labels point outside it", () => {
    const g = new THREE.Group();
    const weight = new THREE.Group(); weight.name = "counterweight"; box(1, 2, 0.5, 6, 0, 0, weight); // right of the picture
    g.add(weight);
    const label = { el: { style: { display: "" }, textContent: "Iron plates" }, point: new THREE.Vector3(6, 0, 0) };
    const run = () => { g.updateMatrixWorld(true); return measure(THREE, camera(), [g], [weight], [label], [], null, [])!; };
    expect(run().inFrame).toBeLessThan(0.1);
    expect(run().offFrame).toEqual(["Iron plates"]);
    weight.position.set(-6, 0, 0); label.point.set(0, 0, 0); // now in the middle of the picture
    expect(run().inFrame).toBe(1);
    expect(run().offFrame).toEqual([]);
    label.el.style.display = "none"; label.point.set(6, 0, 0); // a label not shown is not held to it
    expect(run().offFrame).toEqual([]);
  });

  // Film d4e3b220: s05's crystal sat inside the cloud balls of the shot's far layer and was reported 0% seen, though the page
  // draws the far layer first, soft, and the subject sharp over it: nothing in the far layer can cover the subject on screen.
  it("never counts the far layer as covering the subject, and still counts a near thing", () => {
    const g = new THREE.Group(), far = new THREE.Group();
    const flake = new THREE.Group(); flake.name = "flake"; box(1, 1, 0.1, 0, 0, 0, flake);
    g.add(flake);
    const cloud = box(4, 4, 1, 0, 0, 3, far);
    const run = () => { [g, far].forEach((o) => o.updateMatrixWorld(true)); return measure(THREE, camera(), [g, far], [flake], [], [flake], far as never, [])!; };
    expect(run().seen).toBe(1);
    expect(run().hiddenObjects).toEqual([]);
    g.add(cloud);
    expect(run().seen).toBe(0);
  });

  it("names an object that floats, and not one marked free (a cloud, a falling flake)", () => {
    const g = new THREE.Group();
    const flake = new THREE.Group(); flake.name = "flake"; box(0.2, 0.2, 0.2, 0, 3, 0, flake);
    g.add(flake);
    const run = () => { g.updateMatrixWorld(true); return measure(THREE, camera(), [g], [flake], [], [flake], null, [])!.floating; };
    expect(run()).toEqual(["flake"]);
    (flake as unknown as { userData: Record<string, unknown> }).userData.free = true;
    expect(run()).toEqual([]);
  });

  it("lets a background object be cropped, and names one that is mostly out of the picture", () => {
    const g = new THREE.Group();
    const plug = new THREE.Group(); plug.name = "plug"; box(1, 1, 0.2, 0, 0, 0, plug);
    const kettle = new THREE.Group(); kettle.name = "kettle"; box(2, 3, 0.2, 1.2, 0, -1, kettle);
    g.add(plug, kettle);
    const run = () => { g.updateMatrixWorld(true); return measure(THREE, camera(), [g], [plug], [], [plug, kettle], null, []); };
    expect(run()!.cutObjects).toEqual([]);
    kettle.position.set(3, 0, 0);
    expect(run()!.cutObjects).toEqual(["kettle"]);
  });
});

describe("parts a shot draws by hand", () => {
  const kit = new URL("../../engine-kit/anything-3d/starter-cutaway/", import.meta.url).href;
  const at = (...urls: string[]) => ["Error", ...urls.map((u) => `    at fn (${u}:10:5)`)].join("\n");
  it("names the film file that added a mesh, past the kit and three.js", async () => {
    const { addedBy } = await import("../../engine-kit/anything-3d/starter-cutaway/framing.js");
    const film = "http://127.0.0.1:5000/@film/";
    expect(addedBy(at(`${film}node_modules/three/build/three.module.js`, `${kit}kit.js`, `${film}shots/arm.js`, `${film}shots/s03.js`, `${kit}stage.js`))).toBe("shots/arm.js");
    expect(addedBy(at(`${kit}kit.js`, `${film}objects/germ.js`, `${film}shots/s03.js`))).toBe("object");
    expect(addedBy(at(`${film}places/chest.js`, `${kit}places.js`, `${film}shots/s01.js`))).toBe("place");
    expect(addedBy(at(`${kit}places/ready-kitchen.js`, `${kit}places.js`, `${film}shots/s01.js`))).toBe("place");
    expect(addedBy(at(`${film}heartshot.js`, `${film}shots/s05.js`))).toBe("heartshot.js");
    expect(addedBy(at(`${kit}kit.js`, `${kit}stage.js`))).toBeNull();
  });
});

describe.skipIf(!THREE)("what a shot draws by hand, measured", () => {
  it("measures how much of the picture hand-drawn parts cover and how many are in view, leaving out effects, cut faces and size cues", async () => {
    const { handDrawn, judgeHand } = await import("../../engine-kit/anything-3d/starter-cutaway/framing.js");
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
    camera.position.set(0, 0, 3); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    const root = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), mat); // a big slab the shot built
    const beads = Array.from({ length: 7 }, (_, i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.02), mat); b.position.set(-0.3 + i * 0.1, -0.75, 0); return b; });
    const fx = new THREE.Group(); fx.userData.effect = true;
    const arrow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.1), mat); arrow.position.z = 0.5; fx.add(arrow);
    root.add(slab, ...beads, fx);
    root.updateMatrixWorld(true);
    const hand = new Map<unknown, string>([[slab, "shots/arm.js"], ...beads.map((b) => [b, "shots/s05.js"] as [unknown, string]), [arrow, "shots/s05.js"]]);
    // the effect in front covers the slab, so only the beads count
    const m = handDrawn(THREE, camera, [root], hand)!;
    expect(m.count).toBe(7);
    expect(m.share).toBeLessThan(0.05);
    expect(judgeHand("s05", m).join()).toContain("s05: the shot draws 7 parts itself (shots/s05.js)");
    fx.visible = false;
    const big = handDrawn(THREE, camera, [root], new Map([[slab, "shots/arm.js"]]))!;
    expect(big.share).toBeGreaterThan(0.1);
    expect(judgeHand("s03", big).join()).toMatch(/s03: the shot draws 1 part itself \(shots\/arm\.js\), covering \d+% of the picture/);
    expect(judgeHand("s03", { count: 2, share: 0.04, files: ["shots/s03.js"] })).toEqual([]);
    expect(handDrawn(THREE, camera, [root], new Map())).toBeNull();
    // a place the shot stands in is a clone made by places.js backdrop() (userData.place): it is the place's, not the shot's
    const placed = new THREE.Group(); placed.userData.place = "room";
    root.remove(slab); placed.add(slab); root.add(placed); root.updateMatrixWorld(true);
    expect(handDrawn(THREE, camera, [root], new Map([[slab, "shots/s01.js"]]))).toBeNull();
  });
  it("is said by the stage for a shot whose own code builds a big part, and not for its objects", async () => {
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    const f = { THREE, scene, far, words: [] as unknown[], labels: [] as unknown[], camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), draw() {}, headline() {} };
    const shot = {
      id: "s01", line: "n01",
      place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.1), new THREE.MeshStandardMaterial());
        wall.position.z = -1;
        const subject = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial());
        group.add(wall, subject);
        return { camera: { pos: [0, 0, 3], look: [0, 0, 0] }, headline: "", focus: [subject], objects: [] };
      },
    };
    const out: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { out.push(String(m)); });
    stage(f, [shot], { n01: 0 }, 4)(3.6);
    spy.mockRestore();
    expect(out.join("\n")).toMatch(/SHOT s01: the shot draws 2 parts itself \(unit\/cutaway-framing\.test\.ts\), covering \d+% of the picture/);
    expect(THREE.Object3D.prototype.add.name).toBe("add"); // the stage puts three's own add back
  });
});

// Car wash film e82b4cb3: the first drafts came close on the mirror as planned, and "brush-arm is cut off by the frame: move the
// camera back" made the AI pull out until the mirror, the film's subject, was lost beside the brush.
describe("the one part a shot is about", () => {
  const near = { ...good, main: { name: "car/mirror", w: 0.4, h: 0.2 } };
  it("names it when it is small, even where the whole focus is large", () => {
    expect(judge("s01", near, "close-up")).toEqual([]);
    expect(judge("s01", { ...good, main: { name: "car/mirror", w: 0.16, h: 0.05 } }, "close-up").join()).toMatch(/s01: this shot is about car\/mirror, which is only 16% of the width and 5% of the height/);
    expect(judge("s02", { ...good, main: { name: "car/mirror", w: 0.07, h: 0.04 } }, "medium").join()).toMatch(/about car\/mirror/);
    // the storyboard's framing counts, not the one a shot's file was given later
    expect(judge("s01", { ...good, main: { name: "car/mirror", w: 0.2, h: 0.05, framing: "close-up" } }, "medium").join()).toMatch(/at least 25% of the width/);
    expect(judge("s13", { ...good, main: { name: "brush-arm/motor", w: 0.12, h: 0.1 } }, "wide")).toEqual([]); // a wide shot shows the whole
  });
  it("holds a small part to its own size only, so what it touches can stay in the picture beside it", () => {
    const small = { x0: 0.15, y0: 0.45, x1: 0.42, y1: 0.53 };
    expect(judge("s01", { ...good, box: small, main: { name: "car/mirror", w: 0.27, h: 0.08 } }, "close-up")).toEqual([]);
    expect(judge("s01", { ...good, box: small, main: { name: "car/mirror", w: 0.16, h: 0.05 } }, "close-up")).toHaveLength(1); // said once
    expect(judge("s01", { ...good, box: small, main: { name: "car/mirror", w: 0.27, h: 0.08 } }, "wide").join()).toContain("too small to read");
    expect(judge("s01", { ...good, box: small }, "close-up").join()).toContain("too small to read"); // no planned part: as before
  });
  it("lets the big things round it run out of the picture, but not be gone from it", () => {
    expect(judge("s01", { ...near, cutObjects: ["brush-arm", "car"], outObjects: [] }, "close-up")).toEqual([]);
    expect(judge("s01", { ...near, cutObjects: ["brush-arm"], outObjects: ["brush-arm"] }, "close-up").join()).toMatch(/brush-arm is cut off/);
    expect(judge("s03", { ...near, cutObjects: ["car"], outObjects: [] }, "wide").join()).toMatch(/car is cut off/);
  });
});

describe("the side a shot is planned from", () => {
  const at = (from: string, az: number, up: number) => judge("s03", { ...good, view: { from, az, up } }).join();
  it("names a shot drawn from above that was planned from a side, and one drawn from the wrong side", () => {
    expect(at("left", -68, 72)).toMatch(/s03: the storyboard sees this from the left, but the camera looks down from above/);
    expect(at("left", 60, 10)).toMatch(/s03: the storyboard sees this from the left, but the camera stands/);
    expect(at("top", 26, 20)).toMatch(/s03: the storyboard sees this from above/);
  });
  it("lets a camera a little round the corner and a little above through", () => {
    for (const [from, az, up] of [["left", -101, 11], ["left", -63, 20], ["front", 26, 46], ["front", -32, 12], ["right", 120, 40], ["top", 26, 63]] as const) expect(at(from, az, up)).toBe("");
  });
});

describe("a thing that belongs to another shot", () => {
  it("is named while it is in the picture", () => {
    expect(judge("s03", { ...good, strangers: ["brush-arm/mop-bucket"] }).join()).toMatch(/s03: brush-arm\/mop-bucket belongs to another shot: hide it here/);
  });
});

describe.skipIf(!THREE)("measuring a shot against its plan", () => {
  it("measures the planned part alone, the camera's side, and another shot's things", () => {
    const part = (name: string, size: number, x: number, parent: InstanceType<typeof THREE.Group>) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial());
      m.position.x = x; m.name = name; parent.add(m); return m;
    };
    const root = new THREE.Group(), car = new THREE.Group(), brush = new THREE.Group();
    car.name = "car"; brush.name = "brush-arm"; root.add(car, brush);
    const mirror = part("mirror", 0.2, -1, car), strips = part("foam-strips", 2, 0.5, brush), bucket = part("mop-bucket", 0.3, -0.5, brush);
    const run = (pos: [number, number, number]) => {
      const c = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100); c.position.set(...pos); c.lookAt(0, 0, 0); c.updateMatrixWorld(true);
      return measure(THREE, c, [root], [mirror, strips], [], [brush, car], null, [], { on: "car/mirror", from: "left", hide: ["brush-arm/mop-bucket"] })!;
    };
    const m = run([-10, 1, 0]);
    expect(m.main!.name).toBe("car/mirror");
    expect(m.main!.w).toBeLessThan(0.15); // of the focus's much larger box
    expect(m.view!.from).toBe("left"); expect(m.view!.az).toBeCloseTo(-90, 0); expect(m.view!.up).toBeLessThan(10);
    expect(run([-3, 10, 0]).view!.up).toBeGreaterThan(65);
    expect(m.strangers).toEqual(["brush-arm/mop-bucket"]);
    bucket.visible = false;
    expect(run([-10, 1, 0]).strangers).toEqual([]);
    const plain = measure(THREE, new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), [root], [mirror], [], [car], null, [])!;
    expect(plain).not.toHaveProperty("main"); expect(plain).not.toHaveProperty("view"); // a page with no storyboard is judged as before
  });
});

describe.skipIf(!THREE)("a part drawn as many copies", () => {
  it("is measured where its copies stand, not further out", () => {
    const grains = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial(), 9);
    for (let i = 0; i < 9; i++) grains.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i - 4) * 0.1, 0, 0));
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
    const root = new THREE.Group();
    root.add(grains);
    const { x0, x1 } = measure(THREE, camera, [root], [grains], [])!.box;
    // 0.9 m across, 4 m away: about 0.75 of the width.
    expect(x1 - x0).toBeGreaterThan(0.7);
    expect(x1 - x0).toBeLessThan(0.8);
  });
});

describe("the headline over the opening's subject", () => {
  const head = { dataset: { headline: "1" }, style: {}, textContent: "A chair on a clothesline?", getBoundingClientRect: () => ({ left: 50, top: 150, right: 1030, bottom: 350, width: 980, height: 200 }) };
  it("counts the share of the focus under its words, and none when it is hidden", () => {
    const points = [{ x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }];
    expect(underHeadline([head], points, 1080, 1920)).toBe(0.5);
    expect(underHeadline([{ ...head, textContent: "" }], points, 1080, 1920)).toBe(0);
  });
  it("is a fault on the first shot only, past a sliver", () => {
    const m = { box: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }, seen: 1, hidden: [], underHeadline: 0.3 };
    expect(judge("s01", m).join()).toContain("the headline lies over 30% of the focus");
    expect(judge("s02", m)).toEqual([]);
    expect(judge("s01", { ...m, underHeadline: 0.1 })).toEqual([]);
  });
});

describe("a camera that turns too fast to follow (car wash film e82b4cb3: round the brush in half a second)", () => {
  const round = (deg: number) => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)] as [number, number, number];
  const turning = (degrees: (u: number) => number) => Array.from({ length: 25 }, (_, k) => round(degrees(k / 24)));
  it("names a turn to another side inside a moment", () => {
    expect(fastTurn("s02", turning((u) => 90 * Math.max(0, Math.min(1, (u - 0.72) / 0.13))), 3.3).join()).toMatch(/^s02: as it moves, the camera turns \d+ degrees in about half a second/);
  });
  it("lets a slow turn over the whole shot, a small one and a still camera through", () => {
    expect(fastTurn("s02", turning((u) => 90 * u), 3.3)).toEqual([]);
    expect(fastTurn("s02", turning((u) => (u > 0.5 ? 25 : 0)), 3.3)).toEqual([]);
    expect(fastTurn("s10", turning((u) => { const x = Math.max(0, Math.min(1, (u - 0.67) / 0.18)); return 42 * x * x * (3 - 2 * x); }), 4.4)).toHaveLength(1); // its shot 10, over 0.8 s
    expect(fastTurn("s02", turning(() => 0), 3.3)).toEqual([]);
  });
});

describe("what changes in a shot, seen as it changes", () => {
  it("names a part that is behind other things at that moment, and no other", () => {
    expect(unseenChange("s12", { name: "car/mirror", at: 0.75, seen: 0.05 }).join()).toMatch(/^s12: as it moves, car\/mirror changes 75% of the way through, but only 5% of it can be seen while it does/);
    expect(unseenChange("s02", { name: "car/mirror", at: 0.6, seen: 0.6 })).toEqual([]);
  });
});

describe("a label on the headline", () => {
  it("is a fault while the shot moves too", () => {
    expect(judgeMoving("s13", "middle", { seen: 1, hidden: [], onHeadline: ["motor"] }).join()).toContain('in the middle of the shot "motor" lies on the headline');
  });
});

describe.skipIf(!THREE)("the page's own checks of a moving shot", () => {
  const films = async (shots: Record<string, object>, run: (stage: (...a: unknown[]) => (t: number) => void) => void) => {
    vi.resetModules();
    vi.doMock("../../engine-kit/anything-3d/starter-cutaway/board.js", () => ({ default: { shots } }));
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    run(stage as never);
    const out = said.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith("SHOT"));
    said.mockRestore();
    vi.doUnmock("../../engine-kit/anything-3d/starter-cutaway/board.js");
    return out.join("\n");
  };
  const text = (content: string, rect: object, headline = false) => ({ dataset: headline ? { headline: "1" } : {}, style: { display: "" } as Record<string, string>, textContent: content, getBoundingClientRect: () => rect });
  const kit = () => {
    const scene = new THREE.Scene(), far = new THREE.Group(), camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
    scene.add(far);
    const head = text("Too slow", { left: 100, top: 150, right: 900, bottom: 260, width: 800, height: 110 }, true);
    return { THREE, scene, far, camera, words: [head] as unknown[], labels: [] as unknown[], draw() { camera.updateMatrixWorld(true); }, headline() {} };
  };
  // A car whose mirror swings down half way through, with or without a wall before it then; the wall is gone at the end.
  const breaks = (walled: boolean) => (s: { group: Obj }) => {
    const box = (w: number, x: number, z: number, name: string, parent: Obj) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, w, w), new THREE.MeshStandardMaterial()); m.position.set(x, 0.5, z); m.name = name; parent.add(m); return m; };
    const car = new THREE.Group(), other = new THREE.Group();
    car.name = "car"; other.name = "brush"; s.group.add(car); s.group.add(other);
    const body = new THREE.Group(); car.add(body); // what the car's own "drive" moves, with all that is on it
    box(0.2, 0, -1, "door", body);
    const mirror = box(1, 0, 0, "mirror", body), wall = box(2, 0, 2, "wall", other);
    return {
      camera: { pos: [0, 0.5, 8], look: [0, 0.5, 0] }, headline: "Too slow", framing: "medium", focus: [mirror], objects: [car, other],
      animate: (u: number) => { mirror.rotation.z = u < 0.5 ? 0 : 1.4; body.position.x = u < 0.85 ? -0.8 : 0; wall.position.x = walled && u < 0.8 ? 0 : 6; },
    };
  };
  const frames = (stage: (...a: unknown[]) => (t: number) => void, place: unknown, f = kit()) => { const render = stage(f, [{ id: "s01", line: "n01", place }], { n01: 0 }, 4); render(3.6); return f; };
  it("says when what the shot is about breaks unseen, though its end shows it, and leaves the picture as it was", async () => {
    const shots = { s01: { line: "n01", changes: [{ part: "car/mirror", on: "car/door" }] } };
    let end = 0;
    expect(await films(shots, (stage) => { const f = frames(stage, breaks(true)); end = f.camera.position.z; })).toContain("SHOT s01: as it moves, car/mirror changes");
    expect(end).toBeCloseTo(8);
    expect(await films(shots, (stage) => frames(stage, breaks(false)))).not.toContain("changes");
    expect(await films({ s01: { line: "n01" } }, (stage) => frames(stage, breaks(true)))).not.toContain("changes");
  });
  it("lets a part pass behind something on its way (garbage chute film 296768fc: a bag falling past a floor)", async () => {
    const falls = (s: { group: Obj }) => {
      const made = breaks(false)(s), [car, other] = made.objects as [InstanceType<typeof THREE.Group>, InstanceType<typeof THREE.Group>];
      const bag = car.getObjectByName("mirror")!, floor = other.getObjectByName("wall")!;
      return { ...made, animate: (u: number) => { bag.position.set(0, 1.8 - 2.6 * u, 0); floor.position.set(0, 0.5, 2); floor.scale.set(1, 0.15, 1); } };
    };
    expect(await films({ s01: { line: "n01", changes: [{ part: "car/mirror" }] } }, (stage) => frames(stage, falls))).not.toContain("changes");
  });
  it("lets the last shot of a looping film go back to the first picture", async () => {
    const turns = (s: { group: Obj }) => { const made = breaks(false)(s); return { ...made, animate: (u: number) => ({ camera: { pos: u > 0.6 ? [8, 0.5, 0] : [0, 0.5, 8], look: [0, 0.5, 0] } }) }; };
    expect(await films({ s01: { line: "n01" } }, (stage) => frames(stage, turns))).toContain("the camera turns 90 degrees");
    expect(await films({ s01: { line: "n01", loop: true } }, (stage) => frames(stage, turns))).not.toContain("the camera turns");
  });
  it("holds a label to the headline, which belongs to no shot", async () => {
    const place = (at: number) => (s: { f: ReturnType<typeof kit>; group: Obj }) => { const made = breaks(false)(s); s.f.words.push(text("motor", { left: 200, top: at, right: 400, bottom: at + 60, width: 200, height: 60 })); return { ...made, animate: undefined }; };
    expect(await films({ s01: { line: "n01" } }, (stage) => frames(stage, place(230)))).toMatch(/"(motor|Too slow)" overlaps "(motor|Too slow)"/);
    expect(await films({ s01: { line: "n01" } }, (stage) => frames(stage, place(300)))).not.toContain("overlaps");
  });
});

describe.skipIf(!THREE)("a film that loops", () => {
  it("ends its last shot on the first frame's camera, only where the subject is on the same spot", async () => {
    vi.resetModules();
    vi.doMock("../../engine-kit/anything-3d/starter-cutaway/board.js", () => ({ default: { shots: { s02: { loop: true } } } }));
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const ends = (shift: number) => {
      const scene = new THREE.Scene(), far = new THREE.Group();
      scene.add(far);
      const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
      const f = { THREE: { ...THREE, Raycaster: undefined }, scene, far, words: [] as unknown[], labels: [] as unknown[], camera, draw() {}, headline() {} };
      const shot = (id: string, x: number, at: number) => ({
        id, line: id,
        place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
          const subject = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
          subject.position.x = x;
          group.add(subject);
          return { camera: { pos: [at, 0, 5], look: [0, 0, 0] }, headline: "", focus: [subject], objects: [] };
        },
      });
      stage(f, [shot("s01", 0, 2), shot("s02", shift, -2)], { s01: 0, s02: 2 }, 4)(3.999);
      return camera.position.x;
    };
    expect(ends(0)).toBeGreaterThan(1.8); // s01's camera, at x about 2
    expect(ends(10)).toBeLessThan(-1.8);
    vi.doUnmock("../../engine-kit/anything-3d/starter-cutaway/board.js");
  });
  // Car wash film e82b4cb3: shot 1 named only the mirror as its focus and the last shot the mirror and the brush, so the film no
  // longer came back to its first picture; before that its last still, a hair past 0.9, counted as on its way and was never measured.
  it("comes back when both shots are about one part whatever else they show, and still measures the last still", async () => {
    vi.resetModules();
    const about = { on: "car/mirror", from: "front", framing: "close-up" };
    vi.doMock("../../engine-kit/anything-3d/starter-cutaway/board.js", () => ({ default: { shots: { s01: about, s02: { ...about, loop: true } } } }));
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const run = (t: number, Raycaster?: unknown) => {
      const scene = new THREE.Scene(), far = new THREE.Group();
      scene.add(far);
      const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100);
      const f = { THREE: { ...THREE, Raycaster }, scene, far, words: [] as unknown[], labels: [] as unknown[], camera, draw() { camera.updateMatrixWorld(true); }, headline() {} };
      const shot = (id: string, at: number, brushToo: boolean) => ({
        id, line: id,
        place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
          const box = (size: number, x: number, name: string, parent: InstanceType<typeof THREE.Group>) => { const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial()); m.position.x = x; m.name = name; parent.add(m); return m; };
          const car = new THREE.Group(), brush = new THREE.Group();
          car.name = "car"; brush.name = "brush"; group.add(car, brush);
          const mirror = box(0.2, 0, "mirror", car), strips = box(2, 1.5, "strips", brush);
          return { camera: { pos: [at, 0, 12], look: [0, 0, 0] }, headline: "", framing: "close-up", focus: brushToo ? [mirror, strips] : [mirror], objects: [car, brush] };
        },
      });
      stage(f, [shot("s01", 2, false), shot("s02", -2, true)], { s01: 0, s02: 2 }, 4)(t);
      return camera.position.x;
    };
    expect(run(3.999)).toBeGreaterThan(1.8);
    said.mockClear();
    run(3.804, THREE.Raycaster); // the app's still of this shot: u 0.902, its time rounded to hundredths
    expect(said.mock.calls.join("\n")).toContain("SHOT s02: this shot is about car/mirror");
    said.mockRestore();
    vi.doUnmock("../../engine-kit/anything-3d/starter-cutaway/board.js");
  });
});

describe("what a close-up takes in, and a view shown again and again", () => {
  it("holds a close-up to one part", () => {
    expect(judge("s19", { ...good, span: 0.9 }, "close-up").join(" ")).toContain("about one part");
    expect(judge("s19", { ...good, span: 0.3 }, "close-up")).toEqual([]);
    expect(judge("s19", { ...good, span: 0.9 }, "wide")).toEqual([]);
  });
  it("lets a view come back twice more, then names it", () => {
    const wide = { pos: [0, 3, 6], look: [0, 0, 0] }, near = { pos: [0, 1, 2], look: [0, 0, 0] };
    const run = (n: number) => repeatedCameras(Array.from({ length: n * 2 }, (_, i) => ({ id: `s0${i + 1}`, place: "roof", camera: i % 2 ? near : wide })));
    expect(run(3)).toEqual([]);
    expect(run(4).join(" ")).toContain("shown 3 times already");
  });
});
