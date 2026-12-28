import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lay } from "@/server/mango/anything-renderer";
import { statesOf } from "../../engine-kit/anything-3d/starter-cutaway/algo.js";

// The boy of an algorithm film, with real three.js and his real model (its pictures left out: only his bones and faces matter here).
const NM = path.resolve("engine-kit/mango/node_modules/three"), KIT = path.resolve("engine-kit/anything-3d/starter-cutaway");
const has = existsSync(`${NM}/build/three.module.js`);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- three ships no types
type Any = any;
let THREE: Any, coder: Any, makeCoder: Any;
const dirs: string[] = [];
const temp = () => { const d = mkdtempSync(path.join(tmpdir(), "coder-")); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** A model with its materials and pictures taken out, as node can read it. */
function bare(file: string): ArrayBuffer {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.toString("utf8", 20, 20 + n)) as Any;
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  delete j.materials; delete j.textures; delete j.images; delete j.samplers;
  let t = Buffer.from(JSON.stringify(j));
  t = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20), rest = b.subarray(20 + n);
  head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + rest.length, 8); head.writeUInt32LE(t.length, 12); head.write("JSON", 16);
  return new Uint8Array(Buffer.concat([head, t, rest])).buffer;
}
beforeAll(async () => {
  if (!has) return;
  const three = pathToFileURL(`${NM}/build/three.module.js`).href, addons = pathToFileURL(`${NM}/examples/jsm/`).href, dir = temp();
  THREE = await import(/* @vite-ignore */ three);
  writeFileSync(path.join(dir, "coder.js"), readFileSync(path.join(KIT, "coder.js"), "utf8").replaceAll('from "three"', `from "${three}"`).replaceAll('"three/addons/', `"${addons}`));
  coder = await import(/* @vite-ignore */ pathToFileURL(path.join(dir, "coder.js")).href);
  const { GLTFLoader } = await import(/* @vite-ignore */ `${addons}loaders/GLTFLoader.js`);
  const load = (file: string): Promise<Any> => new Promise((ok, no) => new GLTFLoader().parse(bare(file), "", ok, no));
  ({ makeCoder } = coder.coderOf(await load(path.join(KIT, "people/coder.glb")), await load("engine-kit/cartoon-world/models/person-hero.glb")));
}, 30_000);

const keys = [{ t: 0, act: "think", mood: "calm", look: [0, 1, -1], turn: 0.2 }, { t: 1, act: "stand", mood: "calm", look: [1, 1.5, -1], aim: [1, 1.5, -1], turn: 0.9 }, { t: 2.5, act: "happy", mood: "happy", look: [0, 1, 5], turn: 0.1 }];
const start = { items: ["a", "b", "c"], link: {}, value: {}, at: {} };
const face = (c: Any) => { const out: Record<string, number> = {}; c.root.traverse((o: Any) => { if (o.morphTargetDictionary) for (const [k, i] of Object.entries(o.morphTargetDictionary)) out[k] = Math.max(out[k] ?? 0, o.morphTargetInfluences[i as number]); }); return out; };

describe.skipIf(!has)("the boy's movement", () => {
  const made = () => { const c = makeCoder(new THREE.Group()); c.place({ at: [0, 0, 0], turn: 0, arm: "L" }); return c; };
  const bones = (c: Any) => { c.root.updateMatrixWorld(true); return Object.values(c.bones).flatMap((b: Any) => b.matrixWorld.toArray()) as number[]; };
  it("depends on the time alone, not on what was drawn before", () => {
    const c = made();
    for (let t = 0; t < 3; t += 0.25) c.play(keys, t);
    c.play(keys, 3);
    const after = bones(c);
    c.play(keys, 9); c.play(keys, 3);
    const back = bones(c), other = made();
    other.play(keys, 3);
    const first = bones(other);
    for (const [i, v] of after.entries()) { expect(back[i]).toBeCloseTo(v, 6); expect(first[i]).toBeCloseTo(v, 6); }
  });
  it("points his hand at the place, and keeps his feet on the floor", () => {
    const c = made();
    for (const t of [0, 0.5, 2.2]) {
      c.play(keys, t);
      c.root.updateMatrixWorld(true);
      const low = Math.min(...["footL", "footR", "toesL", "toesR"].map((n) => c.bones[n].getWorldPosition(new THREE.Vector3()).y));
      expect(low).toBeGreaterThan(0); expect(low).toBeLessThan(0.12);
    }
    const [arm, hand] = ["upperarmL", "handL"].map((n) => c.bones[n].getWorldPosition(new THREE.Vector3())), to = new THREE.Vector3(1, 1.5, -1);
    expect(hand.clone().sub(arm).normalize().dot(to.clone().sub(arm).normalize())).toBeGreaterThan(0.97);
  });
  it("is as tall as he is said to be", () => {
    const c = made();
    c.play(keys, 0.5);
    c.root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(c.root).max.y).toBeGreaterThan(1.4);
    expect(new THREE.Box3().setFromObject(c.root).max.y).toBeLessThan(1.8);
  });
});

describe.skipIf(!has)("what he does while steps run", () => {
  const step = (id: string, done = false) => ({ look: [id], ...(done ? { done: [id] } : { out: [id] }), count: 1 });
  const found = statesOf(start, [step("a"), step("b", true)]), missing = statesOf(start, [step("a"), step("b"), step("c")]);
  const o = { span: [0.05, 0.6], dur: 5, turn: 0, side: 1, eye: [0, 1, 8] }, spot = (i: number) => [i, 1, 0];
  it("thinks, points at each item in turn, then is happy", () => {
    const k = coder.heroKeys(found, { ...o, from: 0, to: 2 }, spot) as Any[];
    expect(k.map((x) => x.act)).toEqual(["think", "stand", "stand", "happy"]);
    expect(k.slice(1, 3).map((x) => x.aim)).toEqual([[1, 1, 0], [2, 1, 0]]);
    expect(k.map((x) => x.t)).toEqual([...k.map((x) => x.t)].sort((a, b) => a - b));
    expect(k[3].t).toBeGreaterThan(3);
  });
  it("is never happy about something that was not found, whatever the shot asks", () => {
    for (const mood of ["calm", "happy", "worried"]) for (const to of [2, 3]) for (const from of [0, to]) {
      expect(JSON.stringify(coder.heroKeys(missing, { ...o, from, to, mood }, spot))).not.toContain("happy");
    }
    const c = makeCoder(new THREE.Group());
    c.place({ at: [0, 0, 0], turn: 0, arm: "L" });
    c.play(coder.heroKeys(missing, { ...o, from: 0, to: 3, mood: "happy" }, spot), 4.9);
    expect(face(c).smile).toBe(0);
    c.play(coder.heroKeys(found, { ...o, from: 0, to: 2 }, spot), 4.9);
    expect(face(c).smile).toBeGreaterThan(0.3);
  });
  it("is not happy before the trick is finished", () => {
    expect(JSON.stringify(coder.heroKeys(found, { ...o, from: 0, to: 1, mood: "happy" }, spot))).not.toContain("happy");
  });
  it("points no faster than an arm can move", () => {
    const many = statesOf(start, Array.from({ length: 60 }, (_, i) => step(String(i))));
    const k = coder.heroKeys(many, { ...o, from: 0, to: 60 }, spot) as Any[];
    for (const [i, x] of k.entries()) if (i > 1) expect(x.t - k[i - 1].t).toBeGreaterThanOrEqual(0.44);
  });
});

describe.skipIf(!has)("where he stands", () => {
  it("comes nearer to the camera to be seen bigger, still clear of what the steps look at", () => {
    const box = { min: [-1.25, 0, -0.45], max: [1.25, 3.1, 0.45] }, camera = { pos: [0.1, 1.9, 13], look: [0, 1.7, 0] };
    const tall = (tall: number) => {
      const { at } = coder.heroSpot(box, [[-0.9, 1.4, 0.45], [0, 1.4, 0.45], [0.9, 1.4, 0.45]], camera, { tall });
      const cam = new THREE.PerspectiveCamera(30, 9 / 16, 0.01, 100);
      cam.position.set(...(camera.pos as [number, number, number])); cam.lookAt(0, 1.7, 0); cam.updateMatrixWorld(true);
      return new THREE.Vector3(at[0], 1.62, at[2]).project(cam).y - new THREE.Vector3(at[0], 0, at[2]).project(cam).y;
    };
    expect(tall(0.62)).toBeGreaterThan(0.54); // beside the thing he would be 0.47
  });
  it("stands between the two copies of a race", () => {
    const spots = [-3, -2.2, -1.4, 1.4, 2.2, 3].flatMap((x) => [0.6, 1.5, 2.4].map((y) => [x, y, 0.4]));
    const { at, row } = coder.heroSpot({ min: [-3.3, 0, -0.45], max: [3.3, 3.1, 0.45] }, spots, { pos: [0, 3, 16], look: [0, 1.5, 0] }, { race: true });
    expect(row).toBe("front");
    expect(Math.abs(at[0])).toBeLessThan(1);
  });
  it.each([0.3, 1.2, 3])("covers nothing the steps look at, on a thing %s m wide", (w) => {
    for (const h of [0.4, 1.2, 2.6]) for (const at of [[-0.4], [0.4], [0], [-0.45, 0, 0.45]]) {
      const box = { min: [-w / 2, 0, -0.2], max: [w / 2, h, 0.2] }, spots = at.map((x) => [x * w, h * 0.7, 0.2]);
      const d = Math.max(w * 2.6, h * 2.6, 5), camera = { pos: [0, h / 2 + 0.6, d], look: [0, h / 2, 0] };
      const { at: feet, turn, side, row } = coder.heroSpot(box, spots, camera);
      expect(feet[1]).toBe(0);
      if (row !== "behind") for (const s of spots) {
        const cam = new THREE.Vector3(...camera.pos), t = (feet[2] - cam.z) / (s[2]! - cam.z), x = cam.x + (s[0]! - cam.x) * t, y = cam.y + (s[1]! - cam.y) * t;
        expect(Math.abs(x - feet[0]) > 0.31 || y > 1.62 || y < 0, `${w} ${h} ${at}`).toBe(true);
      }
      expect(Math.abs(turn)).toBeLessThan(0.8);
      expect([1, -1]).toContain(side);
      expect(feet[0] - 0.31 < box.max[0]! && feet[0] + 0.31 > box.min[0]! && Math.abs(feet[2]) < 0.35).toBe(false); // never inside it
    }
  });
});

describe("only an algorithm film has him", () => {
  it("lays his code, model and licence beside film/ALGO.json and for no other film", async () => {
    const film = temp();
    await lay(film, 3, false, true);
    expect(readdirSync(path.join(film, "app"))).not.toContain("coder.js");
    expect(readdirSync(path.join(film, "app"))).not.toContain("people");
    writeFileSync(path.join(film, "ALGO.json"), "{}");
    await lay(film, 3, false, true);
    expect(existsSync(path.join(film, "app", "coder.js"))).toBe(true);
    expect(readdirSync(path.join(film, "app", "people")).sort()).toEqual(["LICENSE-SNOW.md", "coder.glb"]);
    mkdirSync(path.join(film, "other"));
    await lay(film, 3, false, true, true);
    expect(existsSync(path.join(film, "app", "people"))).toBe(false); // a reading copy has no models
  }, 30_000);
  it("is small enough to ship", () => { expect(statSync(path.join(KIT, "people/coder.glb")).size).toBeLessThan(6_000_000); });
});
