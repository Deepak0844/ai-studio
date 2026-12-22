import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cue } from "../../engine-kit/studio-looks/history-map/demo/cue.js";
import { ease, placeLabels, project, ringsInView, road, view } from "../../engine-kit/studio-looks/history-map/demo/map.js";

describe("History Map projection and camera", () => {
  it("puts the view's centre in the middle of the frame", () => {
    const v = view({ lon: 100, lat: 5, span: 20 }, 1080, 1920, 10);
    const [x, y] = v.toScreen(100, 5);
    expect(x).toBeCloseTo(540);
    expect(y).toBeCloseTo(960);
  });
  it("fits the span across the short side", () => {
    const v = view({ lon: 0, lat: 0, span: 20 }, 1080, 1920, 0);
    expect(v.toScreen(10, 0)[0]! - v.toScreen(-10, 0)[0]!).toBeCloseTo(1080);
  });
  it("shrinks east-west distances by the cosine of the map's latitude", () => {
    const [x] = project(10, 0, 60);
    expect(x).toBeCloseTo(project(10, 0, 0)[0]! / 2);
  });
  it("eases between two views and holds at the ends", () => {
    const a = { lon: 0, lat: 0, span: 40 }, b = { lon: 10, lat: 20, span: 10 };
    expect(ease(a, b, 1, 2, 0.5)).toEqual(a);
    expect(ease(a, b, 1, 2, 3)).toEqual(b);
    expect(ease(a, b, 1, 2, 1.5).lon).toBeCloseTo(5);
  });
});

describe("coastlines in view", () => {
  const data = { v: 1, q: 100, land: [[17900, 0, -17900, 0, -17900, 100, 17900, 100], [1000, 1000, 1100, 1000, 1100, 1100]], borders: [] };
  it("joins a ring that crosses 180 degrees on the side nearest the view", () => {
    const v = view({ lon: 180, lat: 0, span: 10 }, 1000, 1000, 0);
    const rings = ringsInView(data, "land", v);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.filter((_, i) => i % 2 === 0)).toEqual([179, 181, 181, 179]);
  });
  it("leaves out rings far from the view", () => {
    const v = view({ lon: 10.5, lat: 10.5, span: 4 }, 1000, 1000, 10);
    expect(ringsInView(data, "land", v)).toEqual([[10, 10, 11, 10, 11, 11]]);
  });
});

describe("sea and land roads", () => {
  it("starts at the first waypoint and ends at the last", () => {
    const r = road([[80, 10], [90, 12], [100, 5]], 10);
    expect(r.at(0).slice(0, 2)).toEqual(project(80, 10, 10).map((n) => expect.closeTo(n, 5)));
    expect(r.at(1).slice(0, 2)).toEqual(project(100, 5, 10).map((n) => expect.closeTo(n, 5)));
  });
  it("moves at an even speed along its length", () => {
    const r = road([[0, 0], [10, 0], [30, 0]], 0);
    expect(r.at(0.5)[0]).toBeCloseTo(project(15, 0, 0)[0]!, 0);
  });
});

describe("label placement", () => {
  const frame = { x0: 0, y0: 0, x1: 1080, y1: 1500 };
  it("drops a label that would fall under the caption", () => {
    const kept = placeLabels([{ id: "a", x: 100, y: 1480, w: 200, h: 40, priority: 1 }], frame);
    expect(kept.has("a")).toBe(false);
  });
  it("keeps the higher-priority of two overlapping labels", () => {
    const kept = placeLabels([{ id: "low", x: 100, y: 100, w: 200, h: 40, priority: 1 }, { id: "high", x: 150, y: 110, w: 200, h: 40, priority: 2 }], frame);
    expect([...kept]).toEqual(["high"]);
  });
});

describe("cue: a spoken word's time in the film", () => {
  const words = { n05: [{ word: "Around", startS: 0.1, endS: 0.4 }, { word: "disc", startS: 1.0, endS: 1.2 }, { word: "Disc,", startS: 2.0, endS: 2.2 }, { word: "Kadaram.", startS: 5.4, endS: 6.0 }] };
  it("finds a word ignoring case and punctuation, counted from the line start", () => {
    expect(cue(words, "n05", 22.24, "kadaram")).toBeCloseTo(27.64);
  });
  it("finds the nth time a word is said", () => {
    expect(cue(words, "n05", 10, "disc", 2)).toBeCloseTo(12);
  });
  it("throws naming the word when the voice never says it", () => {
    expect(() => cue(words, "n05", 0, "Srivijaya")).toThrow('cue: "Srivijaya" not in n05');
  });
});

describe("the History Map look folder", () => {
  const dir = "engine-kit/studio-looks/history-map";
  const need = ["STYLE.md", "DEMO.md", "style.json", "CREDITS", "poster.jpg", "demo/index.html", "demo/main.js", "demo/map.js", "demo/draw.js", "demo/cue.js", "demo/world-50m.json", "demo/world-110m.json"];
  it("holds the guide, the sample film and the toolkit", () => {
    for (const f of need) expect(existsSync(`${dir}/${f}`), f).toBe(true);
    expect(existsSync("public/film-styles/history-map.jpg")).toBe(true);
  });
  it("has demo files the drawing run may copy: small, and named the way copy_from_ref allows", () => {
    for (const f of readdirSync(`${dir}/demo`)) {
      expect(statSync(`${dir}/demo/${f}`).size, f).toBeLessThan(2 * 1024 * 1024);
      expect(f, f).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*\.(js|json|html|css|py|txt)$/);
    }
  });
  it("credits the map data", () => {
    expect(readFileSync(`${dir}/CREDITS`, "utf8")).toContain("Natural Earth");
  });
});
