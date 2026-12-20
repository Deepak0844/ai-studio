import { describe, expect, it } from "vitest";
import { clampTag, clashes, poseAt } from "../../engine-kit/anything-3d/starter-cutaway/layout.js";

const frame = { W: 1080, H: 1920 };

describe("cutaway layout", () => {
  it("keeps a label inside the frame and above the captions", () => {
    const p = clampTag({ x: 10, y: 1900, w: 300, h: 60 }, frame);
    expect(p.x).toBeCloseTo(171.6);
    expect(p.y).toBeCloseTo(1390.8);
  });
  it("centres a label wider than the frame", () => {
    expect(clampTag({ x: 0, y: 500, w: 2000, h: 60 }, frame).x).toBe(540);
  });
  it("names labels that cover each other", () => {
    const b = (id: string, x0: number) => ({ id, x0, y0: 0, x1: x0 + 100, y1: 50 });
    expect(clashes([b("a", 0), b("b", 50), b("c", 300)])).toEqual([["a", "b"]]);
  });
  it("gives the same camera pose for a time, whatever was drawn before", () => {
    const keys = [{ t: 1, pos: [0, 0, 10], look: [0, 0, 0] }, { t: 3, pos: [0, 0, 4], look: [0, 1, 0] }];
    const first = poseAt(keys, 2);
    poseAt(keys, 9);
    expect(poseAt(keys, 2)).toEqual(first);
    expect(poseAt(keys, 0).pos).toEqual([0, 0, 10]);
    expect(poseAt(keys, 9).pos).toEqual([0, 0, 4]);
  });
});
