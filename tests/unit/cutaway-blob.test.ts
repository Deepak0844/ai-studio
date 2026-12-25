import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;
const addon = path.resolve("engine-kit/mango/node_modules/three/examples/jsm/objects/MarchingCubes.js");
const MC = THREE && existsSync(addon) ? (await import(/* @vite-ignore */ addon)).MarchingCubes : null;

describe.skipIf(!THREE)("seamless blob joins", async () => {
  const { sd, smin, shapeOf, smoothed, pipe, fitted, field, blob } = await import("../../engine-kit/anything-3d/starter-cutaway/blob.js");
  const { isClosed } = await import("../../engine-kit/anything-3d/starter-cutaway/shape.js");
  const finger = [[0, 0, 0, 0.02], [0, 0.04, 0, 0.018], [0.005, 0.08, 0, 0.015]];
  const thumb = [[0.03, 0, 0, 0.022], [0.06, 0.03, 0.01, 0.02]];

  it("distances are right for simple shapes", () => {
    expect(sd.cone([0, 2, 0], [0, 0, 0], [0, 1, 0], 0.5, 0.5)).toBeCloseTo(0.5); // 1 m past the end, less the radius
    expect(sd.cone([2, 0.5, 0], [0, 0, 0], [0, 1, 0], 0.5, 0.5)).toBeCloseTo(1.5);
    expect(sd.box([0, 0, 0], [0, 0, 0], [1, 1, 1], 0.1)).toBeCloseTo(-1);
    expect(sd.ellipsoid([2, 0, 0], [0, 0, 0], [1, 1, 1])).toBeCloseTo(1);
    expect(sd.chain([0, 0.04, 0.1], finger)).toBeCloseTo(0.1 - 0.018, 3);
  });

  it("smin melts two shapes together", () => {
    expect(smin(0.1, 0.1, 0.2)).toBeLessThan(0.1);
    expect(smin(0.1, 1, 0.05)).toBe(0.1);
  });

  it("shapeOf puts every part inside its box", () => {
    const { d, c, s } = shapeOf([{ chain: finger }, { chain: thumb, k: 0.01 }]);
    for (const [x, y, z, r] of [...finger, ...thumb]) {
      for (let i = 0; i < 3; i++) expect(Math.abs([x, y, z][i]! - c[i]!) + r!).toBeLessThan(s - 0.01);
      expect(d([x, y, z])).toBeLessThan(0);
    }
    expect(d([c[0]! + s, c[1]! + s, c[2]! + s])).toBeGreaterThan(0);
  });

  it("field samples the distance on the grid", () => {
    const res = 8, v = field((p: number[]) => Math.hypot(p[0]!, p[1]!, p[2]!) - 0.5, { c: [0, 0, 0], s: 1, res });
    expect(v).toHaveLength(res ** 3);
    expect(v[4 + 4 * res + 4 * res * res]).toBeCloseTo(0.5); // the grid point (0, 0, 0): -d
    expect(v[0]).toBeLessThan(0); // a corner, outside
    // x runs fastest: grid point (5, 4, 4) sits at x = 0.25
    expect(v[5 + 4 * res + 4 * res * res]).toBeCloseTo(0.25);
  });

  it("skipping what is far from the skin changes nothing at the skin, flat parts and rooms included, and measures far fewer points", () => {
    const parts = [{ ellipsoid: [[0, 0, 0], [0.1, 0.012, 0.06]] }, { chain: finger }, { ellipsoid: [[0.05, 0, 0], [0.03, 0.004, 0.02]], room: true }];
    const { d, c, s: half } = shapeOf(parts), res = 96, cell = (2 * half) / res;
    let calls = 0;
    const all = field(d, { c, s: half, res }), quick = field((p: number[]) => { calls++; return d(p); }, { c, s: half, res, skip: true });
    let wrong = 0;
    for (let i = 0; i < all.length; i++) if (Math.sign(all[i]!) !== Math.sign(quick[i]!) || (Math.abs(all[i]!) < 2 * cell && all[i] !== quick[i])) wrong++;
    expect(wrong).toBe(0);
    expect(calls).toBeLessThan(all.length / 3);
  });

  it("measures little more than the cells the skin runs through: a skin a film waits for is mostly this work", () => {
    const { d, c, s: half } = shapeOf([{ ellipsoid: [[0, 0, 0], [0.05, 0.06, 0.04]] }, { ellipsoid: [[0, 0, 0], [0.03, 0.04, 0.02]], room: true }]), res = 128, cell = (2 * half) / res;
    let calls = 0, near = 0;
    const quick = field((p: number[]) => { calls++; return d(p); }, { c, s: half, res, skip: true }), all = field(d, { c, s: half, res });
    let wrong = 0;
    for (let i = 0; i < all.length; i++) {
      if (Math.abs(all[i]!) < 2 * cell) { near++; if (all[i] !== quick[i]) wrong++; }
      if (Math.sign(all[i]!) !== Math.sign(quick[i]!)) wrong++;
    }
    expect(wrong).toBe(0);
    expect(calls).toBeLessThan(near * 4);
  });

  it("a shape that leaves its box fails", () => {
    const fakeF = { THREE, MarchingCubes: MC ?? class {} };
    expect(() => blob(fakeF, (p: number[]) => sd.ellipsoid(p, [0, 0, 0], [2, 2, 2]), { c: [0, 0, 0], s: 1, res: 48 })).toThrow(/leaves its box/);
  });

  it("a shape that reaches the second layer of cells fails too: the skin maker skips that layer and would leave a hole", () => {
    const fakeF = { THREE, MarchingCubes: MC ?? class {} };
    // 48 cells over 2 m: the layers sit at -1, -0.958, -0.917 ...; a flat side at -0.94 is outside the first and inside the second
    expect(() => blob(fakeF, (p: number[]) => sd.ellipsoid(p, [0, 0, 0], [0.96, 0.5, 0.5]), { c: [0, 0, 0], s: 1, res: 48 })).toThrow(/leaves its box/);
  });

  it("the same skin asked for again is not worked out again, and each one moves on its own", () => {
    let made = 0;
    class Counted extends (MC as new (...a: unknown[]) => object) { constructor(...a: unknown[]) { super(...a); made++; } }
    const fakeF = { THREE, MarchingCubes: Counted }, ask = (r: number) => blob(fakeF, [{ chain: [[0, 0, 0, r], [0, 0.041, 0, 0.018]] }], { res: 48, skin: "#aa3322" });
    const a = ask(0.02), rest = Array.from(a.attributes.position.array as Float32Array);
    a.attributes.position.setX(0, 9); // what an object does when it squeezes its skin
    const b = ask(0.02);
    expect(made).toBe(1);
    expect(Array.from(b.attributes.position.array as Float32Array)).toEqual(rest);
    expect(Array.from(b.attributes.color.array as Float32Array)).toEqual(Array.from(a.attributes.color.array as Float32Array));
    expect(b.index.count).toBe(a.index.count);
    ask(0.021);
    expect(made).toBe(2);
  });

  it("leaving out the pieces too far away to matter changes no value of the field", () => {
    const parts = [
      { chain: [[0, 0, 0, 0.03], [0.02, 0.05, 0.01, 0.02], [0.06, 0.08, 0, 0.012], [0.1, 0.07, -0.02, 0.02]] },
      { ellipsoid: [[-0.03, 0.06, 0], [0.02, 0.012, 0.03]], k: 0.01 }, { cone: [[0.1, 0, 0], [0.1, 0.05, 0], 0.02, 0.004] }, { box: [[0, -0.03, 0], [0.03, 0.01, 0.02], 0.004], k: 0 },
      ...pipe([[0, 0.02, 0, 0.012], [0, 0.05, 0.05, 0.012], [-0.02, 0.08, 0.07, 0.01]], 0.003), { chain: [[0, 0, 0, 0.015], [0.02, 0.05, 0.01, 0.012]], room: true },
    ];
    const o = shapeOf(parts), box = { c: o.c, s: o.s, res: 60, skip: true };
    expect(field(o.d, box)).toEqual(field((p: number[]) => o.d(p), box));
  });

  it("a function needs its box", () => {
    expect(() => blob({ THREE, MarchingCubes: MC ?? class {} }, (p: number[]) => sd.ellipsoid(p, [0, 0, 0], [0.5, 0.5, 0.5]))).toThrow(/c and s/);
  });

  it("blob without the add-on fails clearly", () => {
    expect(() => blob({ THREE }, [{ chain: finger }])).toThrow(/MarchingCubes is missing/);
  });

  it.skipIf(!MC)("blob makes one skin of the joined parts, in kit units", () => {
    const g = blob({ THREE, MarchingCubes: MC }, [{ chain: finger }, { chain: thumb }], { res: 48 });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.min.x).toBeCloseTo(-0.02, 2);
    expect(b.max.y).toBeCloseTo(0.08 + 0.015, 2);
    expect(g.attributes.normal.count).toBe(g.attributes.position.count);
    expect(g.index!.count % 3).toBe(0);
  });

  it.skipIf(!MC)("neighbouring triangles share their points, so a soft move (a beat, a squeeze) keeps the skin smooth", () => {
    const g = blob({ THREE, MarchingCubes: MC }, [{ chain: finger }, { chain: thumb }], { res: 64 });
    expect(g.attributes.position.count).toBeLessThan(g.index!.count / 5); // a closed skin has about one point for two triangles
    expect(isClosed(g)).toBe(true);
    const before = Float32Array.from(g.attributes.normal.array);
    g.computeVertexNormals(); // what soft.js does after it moves the points
    const after = g.attributes.normal.array;
    let dot = 0;
    for (let i = 0; i < after.length; i += 3) dot += before[i]! * after[i]! + before[i + 1]! * after[i + 1]! + before[i + 2]! * after[i + 2]!;
    expect(dot / (after.length / 3)).toBeGreaterThan(0.98);
  });

  it("a chain of three or more points bends and swells smoothly, with no kink at a point", () => {
    const limb = [[0, 0, 0, 0.01], [0, 0.05, 0, 0.02], [0.05, 0.1, 0, 0.01]];
    const { d } = shapeOf([{ chain: limb }]);
    for (const [x, y, z, r] of limb) expect(d([x!, y!, z!])).toBeLessThan(-0.9 * r!); // still through every point, as thick
    // Where the middle of the skin turns at the bend: a straight-piece chain has all its turn (45 degrees) at the point.
    const { chain } = smoothed({ chain: limb }), dir = (i: number) => Math.atan2(chain[i + 1]![1]! - chain[i]![1]!, chain[i + 1]![0]! - chain[i]![0]!);
    const turns = chain.slice(2).map((_: number[], i: number) => Math.abs(dir(i + 1) - dir(i)));
    expect(Math.max(...turns)).toBeLessThan(0.3);
    expect(Math.max(...chain.map((q: number[]) => q[3]!))).toBeLessThanOrEqual(0.02 + 1e-9); // never fatter than was asked
    expect(smoothed({ chain: thumb }).chain).toEqual(thumb); // two points stay one straight piece
  });

  const body = { ellipsoid: [[0, 0, 0], [0.05, 0.06, 0.04]] };
  const left = { ellipsoid: [[-0.02, 0, 0], [0.012, 0.03, 0.02]], room: true }, right = { ellipsoid: [[0.02, 0, 0], [0.012, 0.03, 0.02]], room: true };

  it("a pipe that starts in a room opens into it, with its own wall outside", () => {
    const { d } = shapeOf([body, left, ...pipe([[-0.02, 0.02, 0, 0.008], [-0.02, 0.06, 0, 0.008], [-0.02, 0.1, 0, 0.008]], 0.002)]);
    for (let y = 0; y < 0.1; y += 0.004) expect(d([-0.02, y, 0])).toBeGreaterThan(0); // one open way from the room to the pipe's end
    expect(d([-0.013, 0.08, 0])).toBeLessThan(0); // its wall
    expect(d([-0.004, 0.08, 0])).toBeGreaterThan(0); // outside it
    expect(d([-0.02, 0.12, 0])).toBeGreaterThan(0);
    expect(() => pipe([[0, 0, 0, 0.002], [0, 1, 0, 0.002]], 0.002)).toThrow(/thinner than its radius/);
  });

  it.skipIf(!MC)("a part may have its own colour in the one skin, fading into its neighbour's; a pipe's hollow takes it too", () => {
    const g = blob({ THREE, MarchingCubes: MC }, [body, left, ...pipe([[-0.02, 0.02, 0, 0.01], [-0.02, 0.12, 0, 0.01]], 0.003, { color: "#3355cc" })], { res: 96, skin: "#b5524a", lining: "#e8b7a8" });
    const p = g.attributes.position, col = g.attributes.color, base = new THREE!.Color("#b5524a");
    const near = (x: number, y: number, z: number) => {
      let best = 0, d = Infinity;
      for (let i = 0; i < p.count; i++) { const e = Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z); if (e < d) { d = e; best = i; } }
      return new THREE!.Color(col.getX(best) * base.r, col.getY(best) * base.g, col.getZ(best) * base.b).getHexString();
    };
    expect(near(-0.02, 0.1, 0.01)).toBe("3355cc"); // the tube's outside
    expect(near(-0.02, 0.1, 0.007)).toBe("3355cc"); // and its hollow
    expect(near(0.05, 0, 0)).toBe("b5524a");
    expect(near(-0.02, -0.03, 0)).toBe("e8b7a8"); // the room keeps the lining
  });

  it.skipIf(!MC)("fitted parts are a skin each: the rooms run through them all, and a later part sits in a socket in the earlier ones", () => {
    const [tube, bore] = pipe([[-0.02, 0.02, 0, 0.01], [-0.02, 0.12, 0, 0.01]], 0.003);
    const made = fitted({ THREE, MarchingCubes: MC }, { body: { parts: [body], skin: "#b5524a" }, tube: { parts: [tube], skin: "#3355cc" } }, [left, bore], { res: 96 });
    expect(Object.keys(made)).toEqual(["body", "tube"]);
    const across = (g: { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } }, y: number) => { // the skin's x, along the line z = 0 at this height, right of the tube's middle
      const p = g.attributes.position, xs: number[] = [];
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 0.0015 && Math.abs(p.getZ(i)) < 0.0015 && p.getX(i) > -0.02 && p.getX(i) < 0) xs.push(p.getX(i));
      return [Math.min(...xs), Math.max(...xs)];
    };
    const [inner, outer] = across(made.tube, 0.045), [socket] = across(made.body, 0.045);
    expect(inner).toBeCloseTo(-0.013, 3); // its bore
    expect(outer).toBeCloseTo(-0.01, 3);
    expect(socket).toBeGreaterThanOrEqual(outer! - 0.0008); // the body begins where the tube ends: no wall inside a wall
    for (const g of Object.values(made)) { expect(isClosed(g)).toBe(true); expect(g.userData.rooms).toBe(true); }
    // one mark for the skins made together, another for any other skin, also one drawn from the same numbers before
    expect(made.body.userData.skin).toBe(made.tube.userData.skin);
    const own = () => blob({ THREE, MarchingCubes: MC }, [body], { res: 48 }).userData.skin;
    expect(new Set([made.body.userData.skin, own(), own()]).size).toBe(3);
  });

  it("a room is hollow, with solid wall between it and the next room and all round", () => {
    const { d, s: half } = shapeOf([body, left, right]);
    expect(d([-0.02, 0, 0])).toBeGreaterThan(0);
    expect(d([0.02, 0, 0])).toBeGreaterThan(0);
    expect(d([0, 0, 0])).toBeLessThan(0); // the wall between them
    expect(d([0.045, 0, 0])).toBeLessThan(0);
    expect(half).toBeCloseTo(shapeOf([body]).s); // a room never makes the shape bigger
  });
  it("carves its rooms after every solid part, whatever the order", () => {
    const at = [-0.02, 0.01, 0];
    expect(shapeOf([left, body]).d(at)).toBeCloseTo(shapeOf([body, left]).d(at));
  });
  it("needs a solid part to carve", () => {
    expect(() => shapeOf([left])).toThrow(/a room needs a solid part/);
  });
  it.skipIf(!MC)("stays one closed skin with rooms, so its cut gets a true face, and lines only the rooms", async () => {
    const g = blob({ THREE, MarchingCubes: MC }, [body, left, right], { res: 64, skin: "#808080", lining: "#ff8080" });
    expect(isClosed(g)).toBe(true);
    expect(g.userData.rooms).toBe(true);
    const p = g.attributes.position, c = g.attributes.color;
    let lined = 0, plain = 0;
    for (let i = 0; i < p.count; i++) {
      const inner = Math.hypot(p.getX(i) / 0.05, p.getY(i) / 0.06, p.getZ(i) / 0.04) < 0.85;
      if (inner) { lined++; expect(c.getX(i)).toBeGreaterThan(2); } else { plain++; expect(c.getX(i)).toBeCloseTo(1); }
    }
    expect(lined).toBeGreaterThan(50);
    expect(plain).toBeGreaterThan(50);
  });
});
