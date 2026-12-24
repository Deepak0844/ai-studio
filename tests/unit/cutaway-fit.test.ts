import { afterEach, describe, expect, it } from "vitest";
import { fitLights } from "../../engine-kit/anything-3d/starter-cutaway/layout.js";
import board from "../../engine-kit/anything-3d/starter-cutaway/board.js";
import { stage } from "../../engine-kit/anything-3d/starter-cutaway/stage.js";

describe("lights and camera fitted to a shot", () => {
  it("a room-size shot keeps today's lights", () => {
    const l = fitLights(7, [0, 0, 0]);
    [-5, 9, 7].forEach((v, i) => expect(Math.abs(l.sun[i]! - v)).toBeLessThan(0.2));
    expect(l.shadow).toBeCloseTo(9, 1);
    expect(l.near).toBeCloseTo(0.1, 2);
    expect(l.normalBias).toBeCloseTo(0.05, 3);
    expect(l.far).toBe(500);
  });
  it("lights scale with the shot", () => {
    const big = fitLights(7, [0, 0, 0]), small = fitLights(0.7, [1, 2, 3]);
    small.sun.forEach((v, i) => expect(v - [1, 2, 3][i]!).toBeCloseTo(big.sun[i]! / 10, 5));
    expect(small.shadow).toBeCloseTo(big.shadow / 10, 5);
    expect(small.near).toBeCloseTo(big.near / 10, 5);
    expect(small.normalBias).toBeCloseTo(big.normalBias / 10, 5);
    expect(small.far).toBe(500); // what stands far behind is still drawn
  });
});

class Node {
  children: Node[] = [];
  visible = true;
  add(o: Node) { this.children.push(o); }
}

describe("the stage fits the lights of a shot built at another scale", () => {
  const saved = (board as { scales?: unknown }).scales;
  afterEach(() => { (board as { scales?: unknown }).scales = saved; });
  it("fits a scaled shot to its subject and gives a life-size shot today's lights", () => {
    (board as { scales?: unknown }).scales = { objects: {}, places: {}, shots: { s01: 1e5, s02: 1 }, real: {} };
    const scene = new Node(), far = new Node(), germ = new Node(), fits: unknown[] = [];
    const f = {
      THREE: { Group: Node }, scene, far, words: [], labels: [],
      camera: { position: { set() {} }, lookAt() {} }, headline() {}, draw() {}, fit: (o: unknown) => fits.push(o),
    };
    const camera = { pos: [0, 0, 10], look: [0, 0, 0] };
    const render = stage(f, [
      { id: "s01", line: "n01", place: () => ({ camera, headline: "", focus: [germ] }) },
      { id: "s02", line: "n02", place: () => ({ camera, headline: "" }) },
    ], { n01: 0, n02: 5 }, 8);
    render(1);
    expect(fits.at(-1)).toEqual([germ]);
    render(6);
    expect(fits.at(-1)).toBeNull();
  });
});
