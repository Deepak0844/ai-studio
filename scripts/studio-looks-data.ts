// Makes the History Map look's world data from the world-atlas package (2.0.2: Natural Earth, public domain; the package is ISC).
// usage: npx tsx scripts/studio-looks-data.ts <path to world-atlas's package folder>
// Get it with: npm pack world-atlas@2.0.2 && tar xzf world-atlas-2.0.2.tgz (then pass ./package).
// Output: engine-kit/studio-looks/history-map/demo/world-50m.json and world-110m.json, as
// { v: 1, q: 100, land: [[lon*q, lat*q, ...], ...], borders: [[...], ...] }.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Pt = [number, number];
type Geometry = { type: string; arcs?: unknown; geometries?: Geometry[] };
type Topology = { transform?: { scale: number[]; translate: number[] }; arcs: number[][][]; objects: Record<string, Geometry> };

const arcPoints = (topo: Topology, i: number): Pt[] => {
  const [sx, sy] = topo.transform?.scale ?? [1, 1];
  const [tx, ty] = topo.transform?.translate ?? [0, 0];
  let x = 0, y = 0;
  const pts = topo.arcs[i < 0 ? ~i : i]!.map(([dx, dy]) => { x += dx!; y += dy!; return [x * sx! + tx!, y * sy! + ty!] as Pt; });
  return i < 0 ? pts.reverse() : pts;
};

const ring = (topo: Topology, arcs: number[]): Pt[] => {
  const out: Pt[] = [];
  for (const a of arcs) for (const [k, p] of arcPoints(topo, a).entries()) if (k > 0 || out.length === 0) out.push(p);
  return out;
};

const polygons = (g: Geometry): number[][][] => g.type === "Polygon" ? [g.arcs as number[][]] : g.type === "MultiPolygon" ? (g.arcs as number[][][]) : g.type === "GeometryCollection" ? (g.geometries ?? []).flatMap(polygons) : [];

/** Every ring of an object's polygons, as lon/lat points. */
export function decodeTopo(topo: Topology, objectName: string): Pt[][] {
  const obj = topo.objects[objectName];
  if (!obj) throw new Error(`no object ${objectName}`);
  return polygons(obj).flatMap((poly) => poly.map((r) => ring(topo, r)));
}

/** The arcs two different geometries of an object share: the borders between countries. */
export function bordersOf(topo: Topology, objectName: string): Pt[][] {
  const obj = topo.objects[objectName];
  if (!obj) throw new Error(`no object ${objectName}`);
  const owners = new Map<number, Set<number>>();
  (obj.geometries ?? [obj]).forEach((g, gi) => {
    for (const poly of polygons(g)) for (const r of poly) for (const a of r) {
      const k = a < 0 ? ~a : a;
      owners.set(k, (owners.get(k) ?? new Set()).add(gi));
    }
  });
  return [...owners].filter(([, s]) => s.size > 1).sort(([a], [b]) => a - b).map(([k]) => arcPoints(topo, k));
}

/** Lon/lat lines as flat whole numbers in steps of 1/q degree, repeated points dropped. */
export function pack(lines: Pt[][], q: number): number[][] {
  return lines.map((line) => {
    const out: number[] = [];
    for (const [lon, lat] of line) {
      const x = Math.round(lon * q), y = Math.round(lat * q);
      if (out.length && out[out.length - 2] === x && out[out.length - 1] === y) continue;
      out.push(x, y);
    }
    return out;
  }).filter((l) => l.length >= 4);
}

function main(dir: string) {
  const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Topology;
  for (const res of ["50m", "110m"]) {
    const out = { v: 1, q: 100, land: pack(decodeTopo(read(`land-${res}.json`), "land"), 100), borders: pack(bordersOf(read(`countries-${res}.json`), "countries"), 100) };
    const file = path.resolve(`engine-kit/studio-looks/history-map/demo/world-${res}.json`);
    writeFileSync(file, JSON.stringify(out));
    console.log(file, out.land.length, "rings", out.borders.length, "borders");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: npx tsx scripts/studio-looks-data.ts <world-atlas package folder>");
  main(dir);
}
