import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The ready object of algorithm films, on real three.js (installed by `npm run mango:setup`).
const NM = path.resolve("engine-kit/mango/node_modules/three");
const THREE = existsSync(`${NM}/build/three.module.js`) ? await import(/* @vite-ignore */ `${NM}/build/three.module.js`) : null;
const HOME = path.resolve("engine-kit/anything-3d/starter-cutaway/objects/lockers");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the kit is plain JavaScript
type Any = any;

let written: string[] = [], make: Any;
beforeEach(async () => {
  written = [];
  const pen = new Proxy({}, { get: (_t, k) => (k === "fillText" ? (s: string) => written.push(s) : () => undefined), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) });
  const file = path.join(mkdtempSync(path.join(tmpdir(), "lockers-")), "object.js");
  const three = pathToFileURL(`${NM}/build/three.module.js`).href, addons = pathToFileURL(`${NM}/examples/jsm/`).href;
  writeFileSync(file, readFileSync(path.join(HOME, "object.js"), "utf8").replaceAll('from "three"', `from "${three}"`).replaceAll('"three/addons/', `"${addons}`));
  ({ make } = await import(/* @vite-ignore */ pathToFileURL(file).href));
});
afterEach(() => { vi.unstubAllGlobals(); });

const ids = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`);
const build = (n: number, value: Record<string, unknown> = {}) => {
  const parent = new THREE!.Group(), made = make({ THREE, mats: { dark: new THREE!.MeshStandardMaterial() } }, parent, { items: ids(n), value });
  parent.updateMatrixWorld(true);
  const [shells, doors, , plates] = made.parts.lockers.children as Any[];
  const at = (mesh: Any, i: number) => { const m = new THREE!.Matrix4(); mesh.getMatrixAt(i, m); return { pos: new THREE!.Vector3().setFromMatrixPosition(m), size: new THREE!.Vector3().setFromMatrixScale(m).x, m }; };
  /** How far a door is turned from its shell, in radians. */
  const open = (i: number) => new THREE!.Quaternion().setFromRotationMatrix(at(shells, i).m).angleTo(new THREE!.Quaternion().setFromRotationMatrix(at(doors, i).m));
  const all = () => [shells, doors, plates].map((m: Any) => Array.from(m.instanceMatrix.array as Float32Array));
  return { made, shells, doors, plates, at, open, all };
};
const state = (o: { look?: string[]; out?: string[]; done?: string[] } = {}) => ({ look: new Set(o.look), out: new Set(o.out), done: new Set(o.done) });

describe.skipIf(!THREE)("the lockers of an algorithm film", () => {
  const meta = JSON.parse(readFileSync(path.join(HOME, "meta.json"), "utf8")) as { size: [number, number, number] };

  it.each([1, 5, 16, 64, 100])("draws one door for each of %i items, inside its listed size, none in another", (n) => {
    const { made, shells, at } = build(n);
    const box = new THREE!.Box3().setFromObject(made.group), size = box.getSize(new THREE!.Vector3());
    expect(size.x).toBeLessThanOrEqual(meta.size[0] + 0.01);
    expect(size.y).toBeLessThanOrEqual(meta.size[1] + 0.01);
    expect(size.z).toBeLessThanOrEqual(meta.size[2] + 0.01);
    expect(box.min.y).toBeGreaterThan(-0.001);
    shells.geometry.computeBoundingBox();
    const wide = shells.geometry.boundingBox.max.x - shells.geometry.boundingBox.min.x;
    const homes = ids(n).map((_, i) => at(shells, i).pos);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.max(Math.abs(homes[i].x - homes[j].x), Math.abs(homes[i].y - homes[j].y))).toBeGreaterThan(wide * 0.98);
  });
  it("puts each item's own number behind its door, and its name where it has none", () => {
    build(3, { d0: 12, d2: 47 });
    expect(written).toEqual(["12", "d1", "47"]);
  });
  it("opens the door that is looked at, drops those that are out and keeps the found one open", () => {
    const { made, shells, open, at } = build(9), rest = at(shells, 2).pos;
    made.step(state(), state({ look: ["d4"], out: ["d2"] }), 0);
    expect(open(4)).toBeCloseTo(0);
    made.step(state(), state({ look: ["d4"], out: ["d2"] }), 0.4);
    expect(open(4)).toBeGreaterThan(1.5);
    expect(at(shells, 2).pos.y).toBeCloseTo(rest.y); // the number is read before anything falls
    made.step(state(), state({ look: ["d4"], out: ["d2"] }), 0.75);
    expect(at(shells, 2).pos.y).toBeLessThan(rest.y - 0.1);
    made.step(state(), state({ look: ["d4"], out: ["d2"] }), 1);
    expect(at(shells, 2).size).toBeLessThan(0.001); // gone
    made.step(state({ look: ["d4"], out: ["d2"] }), state({ out: ["d2"], done: ["d4"] }), 1);
    expect(open(4)).toBeGreaterThan(1.5);
    made.step(state({ look: ["d4"] }), state({ look: ["d5"] }), 1);
    expect(open(4)).toBeCloseTo(0);
  });
  it("draws the same picture from the same states, whatever was drawn before", () => {
    const one = build(9), two = build(9), a = state({ look: ["d1"], out: ["d0"] }), b = state({ look: ["d4"], out: ["d0", "d1"] });
    two.made.step(b, state({ done: ["d8"] }), 1);
    two.made.step(state(), a, 0.3);
    for (const x of [one, two]) x.made.step(a, b, 0.6);
    expect(two.all()).toEqual(one.all());
  });
  it("starts each step on the very picture the one before it ended with", () => {
    const r = build(9), a = state({ look: ["d1"] }), b = state({ look: ["d4"], out: ["d0", "d1"] }), c = state({ look: ["d6"], out: ["d0", "d1", "d2", "d4"] });
    r.made.step(a, b, 1);
    const end = r.all();
    r.made.step(b, c, 0);
    expect(r.all()).toEqual(end);
  });
  it("tells where an item is, also when the rack is moved, and nothing for one it does not have", () => {
    const { made } = build(4), [x, y, z] = made.spot("d3").toArray();
    made.group.position.set(1, 0, 2);
    made.group.updateMatrixWorld(true);
    expect(made.spot("d3").toArray()).toEqual([expect.closeTo(x + 1), expect.closeTo(y), expect.closeTo(z + 2)]);
    expect(made.spot("nobody")).toBeNull();
  });
});
