import { describe, expect, it } from "vitest";
import { pathAt } from "../../engine-kit/anything-3d/starter-real/flight.js";

const wide = { t: 0, at: [0, 2, 0], dist: 40, yaw: 0, lift: 0.5 };
const near = { t: 4, at: [2, 1, 1], dist: 1.6, yaw: 1, lift: 0.2 };

describe("the Realistic 3D camera flight", () => {
  it("holds the first view before it starts and the last after it ends", () => {
    expect(pathAt([wide, near], -1)).toMatchObject({ dist: 40, yaw: 0 });
    expect(pathAt([wide, near], 9)).toMatchObject({ dist: expect.closeTo(1.6), yaw: 1, at: [2, 1, 1] });
  });
  it("dives by ratio, so a long approach does not rush at the end", () => {
    const mid = pathAt([wide, near], 2);
    expect(mid.dist).toBeCloseTo(8); // the geometric mean of 40 and 1.6, not their average
    expect(mid.at).toEqual([1, 1.5, 0.5]);
  });
  it("never goes under the ground", () => {
    expect(pathAt([{ ...wide, lift: -1 }], 0).lift).toBeGreaterThan(0);
  });
});
