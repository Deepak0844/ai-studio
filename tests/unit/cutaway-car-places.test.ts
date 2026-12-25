import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { piston } from "../../engine-kit/anything-3d/starter-cutaway/machine.js";
import { flow } from "../../engine-kit/anything-3d/starter-cutaway/effects.js";
import { measure } from "../../engine-kit/anything-3d/starter-cutaway/framing.js";
import { openCovers, ROLES } from "../../engine-kit/anything-3d/starter-cutaway/place-view.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const NM = path.resolve("engine-kit/mango/node_modules/three");
const THREE = existsSync(`${NM}/build/three.module.js`) ? await import(/* @vite-ignore */ `${NM}/build/three.module.js`) : null;
const PLACES = path.resolve("engine-kit/anything-3d/starter-cutaway/places");

type O = { name: string; visible: boolean; children: O[]; parent: O | null; traverse(f: (o: O) => void): void; position: { x: number; y: number; z: number }; getObjectByName(n: string): O | undefined; updateMatrixWorld(force: boolean): void };
/** A code-built place, with "three" pointed at the real copy (the page gets it from its import map). */
async function place(name: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "car-place-"));
  const three = pathToFileURL(`${NM}/build/three.module.js`).href, addons = pathToFileURL(`${NM}/examples/jsm/`).href;
  for (const file of ["ready-kit.js", `ready-${name}.js`]) {
    const src = readFileSync(path.join(PLACES, file), "utf8").replaceAll('from "three"', `from "${three}"`).replaceAll('"three/addons/', `"${addons}`);
    writeFileSync(path.join(dir, file), src);
  }
  const mod = await import(/* @vite-ignore */ pathToFileURL(path.join(dir, `ready-${name}.js`)).href);
  const built = mod.default() as { near: O; far: O };
  built.near.updateMatrixWorld(true);
  built.far.updateMatrixWorld(true);
  return { mod, ...built };
}
const box = (o: O) => new THREE.Box3().setFromObject(o);
const fake = () => ({ THREE, mats: { chrome: new THREE.MeshStandardMaterial(), paint: () => new THREE.MeshStandardMaterial(), rubber: () => new THREE.MeshStandardMaterial() } });

describe("the car places in the index", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"));
  it.each(["car-wheel", "car-footwell"])("%s is ready, with a stand point, a camera, and an about saying what not to build", (name) => {
    const p = index[name];
    expect(p.ready).toBe(true);
    expect(p.stand).toHaveLength(3);
    expect(p.camera.pos).toHaveLength(3);
    expect(p.about).toMatch(/never/i);
  });
});

describe.skipIf(!THREE)("the car-wheel place holds the hub's parts in a real wheel", () => {
  it("has the tyre on the road, the knuckle behind the hub, the strut above it, the arch and the body round it", async () => {
    const { mod, near } = await place("car-wheel");
    for (const n of ["road", "tyre", "rim", "knuckle", "strut", "lower-arm", "tie-rod", "arch-liner", "body"]) expect(near.getObjectByName(n), n).toBeTruthy();
    const [hx, hy, hz] = mod.HUB as [number, number, number];
    const tyre = new THREE.Box3(), road = box(near.getObjectByName("road")!);
    near.traverse((o: O) => { if (o.name === "tyre") tyre.union(box(o)); }); // the tyre is built in four quarters
    expect(Math.abs(tyre.min.y - road.max.y)).toBeLessThan(0.02); // sits on the road, not over it
    expect((tyre.max.y + tyre.min.y) / 2).toBeCloseTo(hy, 1);
    const knuckle = box(near.getObjectByName("knuckle")!);
    expect(knuckle.containsPoint(new THREE.Vector3(hx, hy, knuckle.min.z))).toBe(true); // at the hub's height and place
    expect(knuckle.max.z).toBeLessThan(hz + 0.02); // behind the hub face, where the disc mounts
    expect(box(near.getObjectByName("strut")!).min.y).toBeGreaterThan(hy - 0.05); // above the hub
    const body = box(near.getObjectByName("body")!);
    expect(body.max.y).toBeGreaterThan(tyre.max.y); // the wing rises over the wheel: the wheel is in a car
  });
});

describe.skipIf(!THREE)("the car places' roles and points", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"));
  it.each(["car-wheel", "car-footwell"])("%s gives every role to a part it really has, and only known roles", async (name) => {
    const { near } = await place(name);
    for (const [part, role] of Object.entries(index[name].layers as Record<string, string>)) {
      expect(near.getObjectByName(part), part).toBeTruthy();
      expect(ROLES).toContain(role);
    }
  });
  it("holds the brake's mounts and never lets them open: the knuckle, strut and arms; the firewall", () => {
    for (const part of ["knuckle", "strut", "lower-arm", "tie-rod"]) expect(index["car-wheel"].layers[part]).toBe("mount");
    expect(Object.entries(index["car-footwell"].layers).filter(([, r]) => r === "mount").map(([p]) => p)).toEqual(["firewall"]); // only the firewall holds what is bolted to it
    expect(index["car-wheel"].layers["wheel-bottom"]).toBe("context"); // the quarter on the road holds the car up
    for (const part of ["body", "arch-lip"]) expect(index["car-wheel"].layers[part]).toBe("context"); // the car round the wheel always shows, so nothing looks loose
  });
  it("puts its points where the place files say: the hub, and the middle of the firewall's window", async () => {
    expect(index["car-wheel"].anchors.hub).toEqual((await place("car-wheel")).mod.HUB);
    const { mod } = await place("car-footwell");
    const { x, y } = mod.WINDOW as { x: [number, number]; y: [number, number] };
    const want = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, mod.FIREWALL_Z];
    (index["car-footwell"].anchors.firewall as number[]).forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));
  });
});

describe.skipIf(!THREE)("the car wheel in quarters", () => {
  it("is four quarters that together make the whole round tyre, so a close view can open only the one in its way", async () => {
    const { near } = await place("car-wheel");
    const quarters = ["wheel-front", "wheel-top", "wheel-back", "wheel-bottom"].map((n) => near.getObjectByName(n));
    expect(quarters.every(Boolean)).toBe(true);
    const tyre = new THREE.Box3();
    near.traverse((o: O) => { if (o.name === "tyre") tyre.union(box(o)); });
    expect(tyre.min.x).toBeCloseTo(-0.33, 2);
    expect(tyre.max.x).toBeCloseTo(0.33, 2);
    expect(tyre.min.y).toBeCloseTo(0, 2);
    expect(tyre.max.y).toBeCloseTo(0.66, 2);
    const exact = (o: O) => new THREE.Box3().setFromObject(o, true);
    const top = exact(near.getObjectByName("wheel-top")!), bottom = exact(near.getObjectByName("wheel-bottom")!);
    expect(top.min.y).toBeGreaterThan(0.33); // the top quarter is above the hub
    expect(bottom.max.y).toBeLessThan(0.33); // the bottom quarter, on the road, below it
  });
  it("closes each quarter's ends with a cut face, so the wheel looks cut, not hollow, when the quarter beside it opens", async () => {
    const { near } = await place("car-wheel");
    near.getObjectByName("wheel-front")!.visible = false; // opened for a close view
    const top = near.getObjectByName("wheel-top")!;
    const meshes: unknown[] = [];
    top.traverse((o: O & { isMesh?: boolean }) => { if (o.isMesh) meshes.push(o); });
    // a short chord through the tyre's rubber, from the opened front quarter into the top one, across their border (45°)
    const at = (a: number) => new THREE.Vector3(0.27 * Math.cos(a), 0.33 + 0.27 * Math.sin(a), -0.03);
    const from = at(Math.PI / 4 - 0.15), to = at(Math.PI / 4 + 0.15);
    const hit = new THREE.Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to)).intersectObjects(meshes, false)[0];
    expect(hit, "the top quarter's end is open").toBeTruthy();
    expect(hit.distance).toBeCloseTo(from.distanceTo(to) / 2, 2); // on the border itself
    expect(hit.object.material.color.getHexString()).not.toBe("1b1c1e"); // the cut colour, not the tyre's outside
    // the end of the rim barrel is closed too
    const rimFrom = new THREE.Vector3(0.2025 * Math.cos(Math.PI / 4 - 0.1), 0.33 + 0.2025 * Math.sin(Math.PI / 4 - 0.1), -0.03);
    const rimTo = new THREE.Vector3(0.2025 * Math.cos(Math.PI / 4 + 0.1), 0.33 + 0.2025 * Math.sin(Math.PI / 4 + 0.1), -0.03);
    expect(new THREE.Raycaster(rimFrom, rimTo.clone().sub(rimFrom).normalize(), 0, rimFrom.distanceTo(rimTo)).intersectObjects(meshes, false)[0]).toBeTruthy();
  });
});

describe.skipIf(!THREE)("the car-footwell place holds the pedal box against the firewall", () => {
  it("has the floor at 0, the firewall at FIREWALL_Z with a window for the cylinder, the dash and tunnel", async () => {
    const { mod, near } = await place("car-footwell");
    for (const n of ["floor", "toe-board", "firewall", "dashboard", "steering-column", "tunnel"]) expect(near.getObjectByName(n), n).toBeTruthy();
    expect(box(near.getObjectByName("floor")!).max.y).toBeCloseTo(0, 1);
    const fw = box(near.getObjectByName("firewall")!);
    expect((fw.min.z + fw.max.z) / 2).toBeCloseTo(mod.FIREWALL_Z, 1);
    expect(fw.min.y).toBeLessThan(0.02); // no gap under the firewall
    // nothing of the firewall's panels covers the middle of its window
    const { x, y } = mod.WINDOW as { x: [number, number]; y: [number, number] };
    const mid = new THREE.Vector3((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, mod.FIREWALL_Z);
    const panels: O[] = near.getObjectByName("firewall")!.children;
    expect(panels.some((p) => box(p).containsPoint(mid))).toBe(false);
    expect(box(near.getObjectByName("dashboard")!).min.y).toBeGreaterThan(y[1] - 0.05); // the dash is over the pedal box
  });
});

describe.skipIf(!THREE)("machine.piston", () => {
  it("is round, and slides only along its own axis by at most its travel, with the fluid filling behind it", () => {
    const g = piston(fake(), new THREE.Group(), { r: 0.02, length: 0.03, travel: 0.01 });
    const p = g.parts.piston;
    const geo = p.children[0].geometry;
    expect(geo.type).toBe("CylinderGeometry");
    expect(geo.parameters.radiusTop).toBe(geo.parameters.radiusBottom);
    g.slide(0);
    const at0 = p.position.clone();
    g.slide(1);
    const moved = p.position.clone().sub(at0);
    expect(moved.x).toBe(0);
    expect(moved.z).toBe(0);
    expect(moved.y).toBeCloseTo(0.01, 6);
    g.slide(5); // never past its travel
    expect(p.position.y - at0.y).toBeCloseTo(0.01, 6);
    expect(g.parts.fluid.scale.y).toBeCloseTo(p.position.y, 6); // the fluid reaches the piston's back
    expect(g.parts.seal.position.y).toBe(piston(fake(), new THREE.Group(), { r: 0.02, length: 0.03, travel: 0.01 }).parts.seal.position.y); // the seal holds still
  });
});

describe.skipIf(!THREE)("effects.flow (fluid and pressure)", () => {
  it("draws slim arrows, never wider than the r it is given, each pointing along the path", () => {
    const r = 0.01;
    const { group, set } = flow(fake(), new THREE.Group(), { points: [[0, 0, 0], [0.1, 0, 0], [0.2, 0, 0]], count: 4, r });
    set(0.3);
    const drops = group.children;
    expect(drops).toHaveLength(4);
    for (const d of drops) {
      const solids = d.children.filter((m: { material: { transparent: boolean } }) => !m.material.transparent);
      for (const m of solids) {
        const w = m.geometry.parameters.radiusBottom ?? m.geometry.parameters.radius;
        expect(w).toBeLessThan(r);
      }
      const ahead = new THREE.Vector3(0, 1, 0).applyQuaternion(d.quaternion);
      expect(ahead.x).toBeCloseTo(1, 3); // the path runs along +x
    }
  });
});

describe.skipIf(!THREE)("backdrop() of a ready place gives the drawing a handle", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  /** places.js as a film's app/ gets it, with "three" pointed at the real copy and the file:// index read from disk. */
  async function loadPlaces(names: string[]) {
    const dir = mkdtempSync(path.join(tmpdir(), "car-backdrop-")), kit = path.resolve("engine-kit/anything-3d/starter-cutaway");
    const three = pathToFileURL(`${NM}/build/three.module.js`).href, addons = pathToFileURL(`${NM}/examples/jsm/`).href;
    const fix = (src: string) => src.replaceAll('from "three"', `from "${three}"`).replaceAll('"three/addons/', `"${addons}`);
    mkdirSync(path.join(dir, "places"));
    for (const f of ["places.js", "place-view.js"]) writeFileSync(path.join(dir, f), fix(readFileSync(path.join(kit, f), "utf8")));
    for (const f of ["index.json", "ready-kit.js", ...names.map((n) => `ready-${n}.js`)]) writeFileSync(path.join(dir, "places", f), fix(readFileSync(path.join(PLACES, f), "utf8")));
    writeFileSync(path.join(dir, "places", "list.js"), `export default ${JSON.stringify(names)};\n`);
    writeFileSync(path.join(dir, "places", "models.js"), "export class Models {}\n");
    vi.stubGlobal("fetch", async (url: string) => ({ ok: true, json: async () => JSON.parse(readFileSync(fileURLToPath(url), "utf8")) }));
    return import(/* @vite-ignore */ pathToFileURL(path.join(dir, "places.js")).href);
  }
  it("puts the index's points where the place stands, opens covers by hand, and never a mount or the scene round it", async () => {
    const { backdrop } = await loadPlaces(["car-wheel"]);
    const far = new THREE.Group(), near = new THREE.Group();
    const place = backdrop("car-wheel", far, { at: [1, 0, 0], size: 2, near });
    const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"))["car-wheel"];
    const hub = place.anchor("hub");
    expect(hub[0]).toBeCloseTo(1 + 2 * (index.anchors.hub[0] - index.stand[0]), 6);
    expect(hub[1]).toBeCloseTo(2 * (index.anchors.hub[1] - index.stand[1]), 6);
    expect(() => place.anchor("nowhere")).toThrow(/has: hub/);
    expect(place.near.userData.near).toBe(true);
    place.open("wheel-front");
    expect(place.near.getObjectByName("wheel-front").visible).toBe(false);
    expect(() => place.open("knuckle")).toThrow(/never opens: turn the camera/);
    expect(() => place.open("road")).toThrow(/never opens/);
    expect(place.near.getObjectByName("knuckle").visible).toBe(true);
    expect(place.near.getObjectByName("road").visible).toBe(true);
  });
  it("gives each side's camera where the place stands, and names the sides it has", async () => {
    const { backdrop } = await loadPlaces(["car-footwell"]);
    const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"))["car-footwell"];
    const place = backdrop("car-footwell", new THREE.Group(), { at: [0, 1, 0], size: 1, near: new THREE.Group() });
    const engine = place.side("engine");
    expect(engine.pos[1]).toBeCloseTo(1 + index.sides.engine.camera.pos[1], 6);
    expect(engine.look[2]).toBeCloseTo(index.sides.engine.camera.look[2], 6);
    expect(place.side("cabin")).toEqual(place.camera);
    expect(() => place.side("roof")).toThrow(/has sides: cabin, engine/);
    expect(place.near.userData.sides).toEqual(index.sides);
  });
});

describe.skipIf(!THREE)("the car-footwell place is seen from both sides of the firewall", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"))["car-footwell"];
  /** The place as backdrop() puts it (stand at 0, size 1), with its roles, and a small subject on one side of the window. */
  async function view(side: string, dz: number) {
    const { near, far } = await place("car-footwell");
    (near as unknown as { userData: object }).userData = { near: true, roles: index.layers };
    const [ax, ay, az] = index.anchors.firewall as number[];
    const subject = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06));
    subject.position.set(ax!, ay!, az! + dz); subject.updateMatrixWorld(true);
    const { pos, look } = index.sides[side].camera as { pos: number[]; look: number[] };
    const cam = new THREE.PerspectiveCamera(32, 9 / 16, 0.01, 100); cam.position.set(...(pos as [number, number, number])); cam.lookAt(...(look as [number, number, number])); cam.updateMatrixWorld(true);
    return { near, far, subject, cam };
  }
  it("names a cabin side and an engine side, each with a camera on its own side of the firewall", () => {
    expect(Object.keys(index.sides)).toEqual(["cabin", "engine"]);
    expect(index.sides.cabin.camera).toEqual(index.camera); // the old camera is the cabin side's
    const z = index.anchors.firewall[2];
    expect(index.sides.cabin.camera.pos[2]).toBeGreaterThan(z);
    expect(index.sides.engine.camera.pos[2]).toBeLessThan(z);
  });
  it("builds the engine side as real parts with roles, with nothing of the soft far part round its camera or in its view", async () => {
    const { near, far, cam, subject } = await view("engine", -0.1);
    for (const part of ["cowl", "inner-fender", "strut-tower", "engine"]) expect(index.layers[part], part).toBeTruthy();
    const inside: string[] = [];
    near.traverse((o: O) => { if ((o as unknown as { isMesh: boolean }).isMesh && new THREE.Box3().setFromObject(o, true).containsPoint(cam.position)) inside.push(o.name); });
    // the far part is one mesh a colour, so it is felt for with rays: nothing of it within 15 cm of the camera
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) inside.push(...new THREE.Raycaster(cam.position, new THREE.Vector3(x, y, z).normalize(), 0, 0.15).intersectObject(far as never, true).map(() => "a far part"));
    expect(inside).toEqual([]);
    const to = subject.position.clone().sub(cam.position), ray = new THREE.Raycaster(cam.position, to.clone().normalize(), 0, to.length());
    (far as unknown as { updateMatrixWorld(f: boolean): void }).updateMatrixWorld(true);
    expect(ray.intersectObject(far as never, true)).toEqual([]);
  });
  it("shows what sits on the engine side from the engine camera, and what sits on the cabin side from the cabin camera, with no mount in the way", async () => {
    for (const [side, dz] of [["engine", -0.12], ["cabin", 0.12]] as const) {
      const { near, subject, cam } = await view(side, dz);
      expect(openCovers(THREE, cam, [near], [subject]).blocked, side).toEqual([]);
    }
  });
});

describe.skipIf(!THREE)("the car-footwell place is a whole car in a street, whichever way a shot looks", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"))["car-footwell"];
  /** The share of empty sky and the parts seen, from a camera at `from` looking at a subject at `at`, with covers opened. */
  async function look(at: number[], dirs: number[][], size: number) {
    const { near, far } = await place("car-footwell");
    (near as unknown as { userData: object }).userData = { near: true, roles: index.layers };
    const subject = new THREE.Mesh(new THREE.BoxGeometry(size, size, size)); subject.position.set(...(at as [number, number, number])); subject.updateMatrixWorld(true);
    return dirs.map((d) => {
      const cam = new THREE.PerspectiveCamera(34, 9 / 16, 0.01, 200);
      cam.position.set(at[0]! + d[0]!, at[1]! + d[1]!, at[2]! + d[2]!); cam.lookAt(...(at as [number, number, number])); cam.updateMatrixWorld(true);
      const { blocked } = openCovers(THREE, cam, [near], [subject]);
      const m = measure(THREE, cam, [near, subject], [subject], [], [], far as never, [])!;
      return { from: d.map((v) => v.toFixed(1)).join(" "), sky: m.sky as number, blocked };
    });
  }
  const ring = (r: number, up: number, turns = 8) => Array.from({ length: turns }, (_, i) => [r * Math.sin((i * 2 * Math.PI) / turns), up, r * Math.cos((i * 2 * Math.PI) / turns)]);
  it("fills the picture behind what sits on the steering column, from all round and above", async () => {
    for (const v of await look([-0.11, 0.93, 0.28], [...ring(1.5, 0.2, 3), ...ring(1.5, 0.7, 4), ...ring(1.2, 1.6, 2)], 0.36)) expect(v.sky, v.from).toBeLessThanOrEqual(0.25);
  }, 20_000);
  it("fills the picture behind what sits in the engine bay", async () => {
    for (const v of await look([-0.58, 0.3, -1], [[0.4, 0.3, 0.1], [0.9, 0.5, 0.5], [0.9, 0.5, -0.5], [1.5, 1.2, -0.3]], 0.1)) expect(v.sky, v.from).toBeLessThanOrEqual(0.25);
  }, 20_000);
  it("shows a car: a screen frame, roof rails, doors, a second and a back seat, each opening for a camera they stand before", async () => {
    const { near } = await place("car-footwell");
    for (const part of ["screen-frame", "roof-rails", "driver-door", "passenger-door", "passenger-seat", "back-seat", "dash-right", "engine-bay"]) {
      expect(near.getObjectByName(part), part).toBeTruthy();
      expect(index.layers[part], part).toBe("cover");
    }
  });
  it("keeps the engine side from being one flat panel: the inner wing has things on it", async () => {
    const { near } = await place("car-footwell");
    expect(near.getObjectByName("inner-fender")!.children.length).toBeGreaterThan(8);
  });
});

describe.skipIf(!THREE)("the car-footwell place seats the driver within reach of the pedal", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"))["car-footwell"];
  it("has a seat that always shows, with its point on the middle of the cushion's top", async () => {
    const { near } = await place("car-footwell");
    expect(index.layers.seat).toBe("context"); // a person sits on it: it never opens
    const [x, y, z] = index.anchors["driver-seat"] as number[];
    // dropped from above, the first thing hit is the seat's cushion, at the point's height
    (near as unknown as { updateMatrixWorld(f: boolean): void }).updateMatrixWorld(true);
    const hit = new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0)).intersectObject(near as never, true)[0];
    let o = hit.object; while (o.parent && o.name !== "seat") o = o.parent;
    expect(o.name).toBe("seat");
    expect(hit.point.y).toBeCloseTo(y!, 2);
  });
  it("puts a kit person's hip (0.09 m over the seat, 0.085 m to the side) within a 0.7 m leg of a pedal 0.28 m behind the firewall", async () => {
    const { mod } = await place("car-footwell");
    const [x, y, z] = index.anchors["driver-seat"] as number[];
    const hip = new THREE.Vector3(x! + 0.085, y! + 0.09, z!);
    const ankle = new THREE.Vector3((mod.WINDOW.x[0] + mod.WINDOW.x[1]) / 2, 0.2, mod.FIREWALL_Z + 0.28 + 0.07);
    expect(hip.distanceTo(ankle)).toBeLessThan(0.68);
    expect(hip.distanceTo(ankle)).toBeGreaterThan(0.4); // the knee still bends
  });
  it("keeps the steering wheel's end in front of the seated person, not in their chest", async () => {
    const { near } = await place("car-footwell");
    const [, , z] = index.anchors["driver-seat"] as number[];
    expect(new THREE.Box3().setFromObject(near.getObjectByName("steering-column")!).max.z).toBeLessThan(z! - 0.15);
  });
});
