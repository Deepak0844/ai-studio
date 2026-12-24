// One seamless skin from parts that melt into each other (a hand and its fingers, a paw, a root with its branches, a
// dropped blob of dough), with no seam or crease where the parts meet.
//   import { blob, sd, smin, shapeOf } from "../app/blob.js";
//   blob(f, parts, { res })            parts: { chain: [[x, y, z, r], ...] } | { cone: [a, b, ra, rb] }
//                                      | { ellipsoid: [c, [rx, ry, rz]] } | { box: [c, [hx, hy, hz], round] },
//                                      each with an optional k: how wide it melts into the parts before it (metres)
//   blob(f, (p) => distance, { c, s, res })   your own distance function, inside the cube c +- s
//   new THREE.Mesh(blob(...), material)       res 48 to 192 cells across: 128 is fine for most, 170 for small detail
// A distance is below 0 inside the shape. Join your own with smin(a, b, k).

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Signed distances (below 0 inside). Points and centres are [x, y, z]. */
export const sd = {
  /** A round-ended tube from a (radius ra) to b (radius rb). */
  cone(p, a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    const h = clamp((px * bx + py * by + pz * bz) / Math.max(1e-12, bx * bx + by * by + bz * bz), 0, 1);
    return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
  },
  /** Round tubes joined end to end through pts [x, y, z, r][]. */
  chain(p, pts) {
    if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]) - pts[0][3];
    let d = Infinity;
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, sd.cone(p, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]));
    return d;
  },
  /** An ellipsoid with radii r (a close approximation). */
  ellipsoid(p, c, r) {
    const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2];
    const k0 = Math.hypot(x, y, z), k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
    return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
  },
  /** A box with half sizes half and edges rounded by round. */
  box(p, c, half, round = 0) {
    const qx = Math.abs(p[0] - c[0]) - half[0] + round, qy = Math.abs(p[1] - c[1]) - half[1] + round, qz = Math.abs(p[2] - c[2]) - half[2] + round;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  },
};

/** The smooth minimum: a and b melted together over a width k. */
export function smin(a, b, k) {
  if (!(k > 0)) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** The box round one part: [min, max] corners. */
function boundsOf(part) {
  if (part.chain) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const [x, y, z, r] of part.chain) [x, y, z].forEach((v, i) => { lo[i] = Math.min(lo[i], v - r); hi[i] = Math.max(hi[i], v + r); });
    return [lo, hi];
  }
  if (part.cone) {
    const [a, b, ra, rb] = part.cone;
    return [[0, 1, 2].map((i) => Math.min(a[i] - ra, b[i] - rb)), [0, 1, 2].map((i) => Math.max(a[i] + ra, b[i] + rb))];
  }
  if (part.ellipsoid) { const [c, r] = part.ellipsoid; return [c.map((v, i) => v - r[i]), c.map((v, i) => v + r[i])]; }
  if (part.box) { const [c, h] = part.box; return [c.map((v, i) => v - h[i]), c.map((v, i) => v + h[i])]; }
  throw new Error(`blob: a part is { chain }, { cone }, { ellipsoid } or { box }, not ${JSON.stringify(Object.keys(part ?? {}))}`);
}
const distanceOf = (part) => {
  if (part.chain) return (p) => sd.chain(p, part.chain);
  if (part.cone) return (p) => sd.cone(p, part.cone[0], part.cone[1], part.cone[2], part.cone[3]);
  if (part.ellipsoid) return (p) => sd.ellipsoid(p, part.ellipsoid[0], part.ellipsoid[1]);
  return (p) => sd.box(p, part.box[0], part.box[1], part.box[2] ?? 0);
};

/** One distance for the parts, each melted into those before it, and the cube that holds them (centre c, half size s).
 *  @param {any[]} parts */
export function shapeOf(parts) {
  if (!Array.isArray(parts) || !parts.length) throw new Error("blob: give at least one part");
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) { const [a, b] = boundsOf(part); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[i]); hi[i] = Math.max(hi[i], b[i]); } }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const ks = parts.map((p) => p.k ?? 0.03 * size), dists = parts.map(distanceOf);
  const d = (p) => { let v = dists[0](p); for (let i = 1; i < dists.length; i++) v = smin(v, dists[i](p), ks[i]); return v; };
  const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
  return { d, c, s: size / 2 + Math.max(...ks) + 0.04 * size };
}

/** The distance sampled on a res^3 grid over the cube c +- s, x fastest; each value is -d (above 0 inside).
 *  @param {(p: number[]) => number} d @param {{ c: number[], s: number, res: number }} box */
export function field(d, { c, s, res }) {
  const out = new Float32Array(res * res * res), half = res / 2, p = [0, 0, 0];
  for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    p[0] = c[0] + ((x - half) / half) * s; p[1] = c[1] + ((y - half) / half) * s; p[2] = c[2] + ((z - half) / half) * s;
    out[x + y * res + z * res * res] = -d(p);
  }
  return out;
}

/** One seamless skin (a THREE.BufferGeometry, positions in metres) from parts, or from a distance function and its cube.
 *  @param {any} f @param {any[] | ((p: number[]) => number)} partsOrFn
 *  @param {{ c?: number[], s?: number, res?: number }} [options] */
export function blob(f, partsOrFn, { c = null, s = null, res = 128 } = {}) {
  const { THREE } = f;
  let d = partsOrFn;
  if (typeof partsOrFn !== "function") ({ d, c = c, s = s } = { ...shapeOf(partsOrFn), ...(c ? { c } : {}), ...(s ? { s } : {}) });
  else if (!c || !s) throw new Error("blob: a distance function needs c and s, its cube: { c: [x, y, z], s: half size }");
  const n = Math.round(clamp(res, 48, 192));
  const values = field(d, { c, s, res: n });
  // the shape must close inside its cube: nothing inside on the cube's outer layer of cells
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x > 0 && x < n - 1 && y > 0 && y < n - 1 && z > 0 && z < n - 1) continue;
    if (values[x + y * n + z * n * n] > 0) throw new Error("blob: the shape leaves its box (give a bigger s, or check the parts)");
  }
  if (!f.MarchingCubes) throw new Error("blob: f.MarchingCubes is missing (the film's kit.js gives it)");
  const mc = new f.MarchingCubes(n, new THREE.MeshBasicMaterial(), false, false, 1500000);
  mc.isolation = 0;
  mc.field.set(values);
  mc.update();
  const count = mc.count, pos = mc.positionArray.slice(0, count * 3), nrm = mc.normalArray.slice(0, count * 3);
  for (let i = 0; i < count * 3; i += 3) for (let j = 0; j < 3; j++) pos[i + j] = c[j] + pos[i + j] * s;
  mc.geometry?.dispose?.();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
