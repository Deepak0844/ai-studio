import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bordersOf, decodeTopo, pack } from "../../scripts/studio-looks-data";

// A tiny quantized topology: arc 0 runs (0,0)->(1,0)->(1,1), arc 1 runs (1,1)->(0,1)->(0,0), arc 2 is a shared edge.
const topo = {
  type: "Topology",
  transform: { scale: [0.5, 2], translate: [10, 20] },
  arcs: [
    [[0, 0], [1, 0], [0, 1]],
    [[1, 1], [-1, 0], [0, -1]],
    [[2, 0], [0, 1]],
  ],
  objects: {
    land: { type: "GeometryCollection", geometries: [{ type: "Polygon", arcs: [[0, 1]] }, { type: "MultiPolygon", arcs: [[[~1, ~0]]] }] },
    countries: { type: "GeometryCollection", geometries: [{ type: "Polygon", arcs: [[0, 2]] }, { type: "Polygon", arcs: [[1, ~2]] }] },
  },
};
const at = (x: number, y: number) => [x * 0.5 + 10, y * 2 + 20];

describe("map data conversion", () => {
  it("decodes delta-encoded arcs through the transform and joins them into a ring", () => {
    expect(decodeTopo(topo, "land")[0]).toEqual([at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)]);
  });
  it("follows a reversed arc (~i) backwards", () => {
    expect(decodeTopo(topo, "land")[1]).toEqual([at(0, 0), at(0, 1), at(1, 1), at(1, 0), at(0, 0)]);
  });
  it("keeps as borders only the arcs two different countries share", () => {
    expect(bordersOf(topo, "countries")).toEqual([[at(2, 0), at(2, 1)]]);
  });
  it("packs lon/lat to whole hundredths and drops repeated points", () => {
    expect(pack([[[10.123, 20.456], [10.13, 20.46], [10.1301, 20.4601]]], 100)).toEqual([[1012, 2046, 1013, 2046]]);
  });
});

describe("the shipped world data", () => {
  for (const [file, minLand] of [["world-50m.json", 1000], ["world-110m.json", 100]] as const) {
    it(`${file} is small enough to copy, versioned, and in range`, () => {
      const p = `engine-kit/studio-looks/history-map/demo/${file}`;
      expect(statSync(p).size).toBeLessThan(2 * 1024 * 1024);
      const d = JSON.parse(readFileSync(p, "utf8")) as { v: number; q: number; land: number[][]; borders: number[][] };
      expect(d.v).toBe(1);
      expect(d.q).toBe(100);
      expect(d.land.length).toBeGreaterThan(minLand);
      expect(d.borders.length).toBeGreaterThan(10);
      for (const ring of [...d.land, ...d.borders]) {
        for (let i = 0; i < ring.length; i += 2) {
          expect(Math.abs(ring[i]!)).toBeLessThanOrEqual(18000);
          expect(Math.abs(ring[i + 1]!)).toBeLessThanOrEqual(9000);
        }
      }
    });
  }
});
