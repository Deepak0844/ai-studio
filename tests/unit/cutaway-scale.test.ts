import { describe, expect, it } from "vitest";
import { buildScale, filmScales, realLabel } from "@/server/mango/scale";
import { realLabel as kitLabel } from "../../engine-kit/anything-3d/starter-cutaway/scale.js";
import { pageBoard } from "@/server/mango/anything-renderer";
import { parseStoryboard, type Storyboard } from "@/server/mango/storyboard";

const shot = (id: string, more: object = {}) => ({ id, line: `n${id.slice(1)}`, kind: "subject", place: "home", shows: "x", startState: "a", action: "b", endState: "c", moves: ["push-in"], causes: "c", parts: ["pump"], headline: "", labels: [], learns: "l", ...more });
const obj = (name: string, size: number[]) => ({ name, what: `a ${name}`, size, parts: [{ name: "body", on: "ground", shape: "a drum" }], moves: [] });
const read = (b: object): Storyboard => {
  const got = parseStoryboard(JSON.stringify({ topic: "a thing", world: { who: "a", start: "b", end: "c", places: "d" }, ...b }));
  expect(got).not.toBeNull();
  return got!;
};

describe("build scale", () => {
  it("is 1 from 5 cm to 20 m and a power of ten outside it", () => {
    expect(buildScale(1)).toBe(1);
    expect(buildScale(20)).toBe(1);
    expect(buildScale(0.05)).toBe(1);
    expect(buildScale(0.03)).toBe(100);
    expect(buildScale(1e-5)).toBe(1e5);
    expect(buildScale(5e-5)).toBe(1e4); // 5 is just past the top of [0.5, 5)
    expect(buildScale(200)).toBe(0.01);
    expect(buildScale(1e4)).toBe(1e-4);
  });
});

describe("a film's scales", () => {
  it("an old storyboard keeps scale 1 everywhere", () => {
    const b = read({ objects: [obj("pump", [0.5, 0.5, 0.5]), obj("valve", [0.08, 0.06, 0.06])], place: { name: "pit", about: "a pit", mounts: ["floor"], size: [0.5, 0.5, 0.5] }, shots: [shot("s01"), shot("s02", { place: "pit", parts: ["valve"] })] });
    expect(filmScales(b)).toEqual({ objects: { pump: 1, valve: 1 }, places: { home: 1, pit: 1 }, shots: { s01: 1, s02: 1 } });
  });
  it("a ready place is scale 1 and the shot follows its object", () => {
    const b = read({ objects: [obj("germ", [1e-5, 1e-5, 2e-5])], shots: [shot("s01", { parts: ["germ/body"] })] });
    expect(filmScales(b)).toEqual({ objects: { germ: 1e5 }, places: { home: 1 }, shots: { s01: 1e5 } });
  });
  it("a shot with no object takes its new place's scale, else 1", () => {
    const b = read({ objects: [], place: { name: "vein", about: "a vein", mounts: ["wall"], size: [0.004, 0.004, 0.02] }, shots: [shot("s01", { place: "vein", parts: [] }), shot("s02", { parts: [] })] });
    expect(filmScales(b)).toEqual({ objects: {}, places: { home: 1, vein: 100 }, shots: { s01: 100, s02: 1 } });
  });
  it("a real size of any size reads, with no note", () => {
    const b = read({ objects: [obj("germ", [1e-6, 1e-6, 1e-6])], place: { name: "yard", about: "a yard", mounts: ["ground"], size: [300, 80, 40] }, shots: [shot("s01", { place: "yard", parts: ["germ"] })] });
    expect(b.place?.size).toEqual([300, 80, 40]);
    expect(b.faults ?? []).toEqual([]);
    expect(filmScales(b).places.yard).toBe(0.01);
  });
  it("the page board carries the scales and each object's real size", () => {
    const b = read({ objects: [obj("germ", [1e-5, 1e-5, 2e-5])], shots: [shot("s01", { parts: ["germ"] })] });
    expect(pageBoard(b, null).scales).toEqual({ objects: { germ: 1e5 }, places: { home: 1 }, shots: { s01: 1e5 }, real: { germ: 2e-5 } });
    expect(pageBoard(null, null).scales).toEqual({ objects: {}, places: {}, shots: {}, real: {} });
  });
});

describe("real lengths in words, in the app", () => {
  it("says them as the kit does", () => {
    for (const m of [2e-8, 1e-5, 5e-4, 0.02, 0.6, 150, 12000]) expect(realLabel(m)).toBe(kitLabel(m));
  });
});
