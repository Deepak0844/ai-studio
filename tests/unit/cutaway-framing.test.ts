import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { judge, measure, repeatedCameras } from "../../engine-kit/anything-3d/starter-cutaway/framing.js";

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
