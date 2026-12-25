// One seamless skin from parts that melt into each other (a hand and its fingers, a paw, a root with its branches, a
// dropped blob of dough), with no seam or crease where the parts meet.
//   import { blob, sd, smin, shapeOf } from "../app/blob.js";
//   blob(f, parts, { res })            parts: { chain: [[x, y, z, r], ...] } | { cone: [a, b, ra, rb] }
//                                      | { ellipsoid: [c, [rx, ry, rz]] } | { box: [c, [hx, hy, hz], round] },
//                                      each with an optional k: how wide it melts into the parts before it (metres);
//                                      a chain runs smoothly through its points
//   { ...part, room: true }            a hollow room carved out of the solid parts: two rooms leave a real wall between them,
//                                      a room that reaches the outside is an opening, and rooms that touch join (metres)
//   ...pipe([[x, y, z, r], ...], wall)  a tube that opens into a room: spread it into the parts, its first point inside the room
//   blob(f, parts, { skin: "#b5524a", lining: "#e8b7a8" })   room walls in the lining colour, the rest in the skin's: use a
//                                      material of the skin colour with vertexColors: true. A part's own color: "#c8453c"
//                                      (a pipe's: pipe(points, wall, { color })) fades into its neighbour's
//   fitted(f, { bag: { parts, skin, lining }, tube: { parts, skin } }, rooms, { res })   -> { bag, tube }: a skin each for parts
//                                      that move or are named alone. The rooms run through all of them, and each part sits
//                                      in a socket in the ones before it, so no wall is drawn inside another
//   blob(f, (p) => distance, { c, s, res })   your own distance function, inside the cube c +- s
//   new THREE.Mesh(blob(...), material)       res 48 to 192 cells across: 128 is fine for most, 170 for small detail
// A distance is below 0 inside the shape. Join your own with smin(a, b, k).

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is 3 times slower, and this runs millions of times

/** Signed distances (below 0 inside). Points and centres are [x, y, z]. */
export const sd = {
  /** A round-ended tube from a (radius ra) to b (radius rb). */
  cone(p, a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    const h = clamp((px * bx + py * by + pz * bz) / Math.max(1e-12, bx * bx + by * by + bz * bz), 0, 1);
    return len(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
  },
  /** Round tubes joined end to end through pts [x, y, z, r][]. */
  chain(p, pts) {
    if (pts.length === 1) return len(p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]) - pts[0][3];
    let d = Infinity;
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, sd.cone(p, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]));
    return d;
  },
  /** An ellipsoid with radii r (a close approximation). */
  ellipsoid(p, c, r) {
    const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2];
    const k0 = len(x, y, z), k1 = len(x / r[0], y / r[1], z / r[2]);
    return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
  },
  /** A box with half sizes half and edges rounded by round. */
  box(p, c, half, round = 0) {
    const qx = Math.abs(p[0] - c[0]) - half[0] + round, qy = Math.abs(p[1] - c[1]) - half[1] + round, qz = Math.abs(p[2] - c[2]) - half[2] + round;
    return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  },
};

/** The smooth minimum: a and b melted together over a width k. */
export function smin(a, b, k) {
  if (!(k > 0) || a - b >= k || b - a >= k) return a < b ? a : b; // too far apart to melt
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
/** One distance over tubes [a, b, ra, rb][]. near(mid, r) is the same distance for points within r of mid, from only the tubes
 *  that can be the nearest there: a tube's distance changes by at most `steep` a metre. span(mid, r) is the least and the most
 *  the distance can be there. */
const tubes = (list) => {
  // sd.cone for each tube, its fixed numbers worked out once: this runs millions of times
  const N = 9, q = new Float64Array(list.length * N);
  list.forEach(([a, b, ra, rb], i) => {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    q.set([a[0], a[1], a[2], x, y, z, Math.max(1e-12, x * x + y * y + z * z), ra, rb - ra], i * N);
  });
  const d = (p) => {
    const X = p[0], Y = p[1], Z = p[2];
    let v = Infinity;
    for (let i = 0; i < q.length; i += N) {
      const bx = q[i + 3], by = q[i + 4], bz = q[i + 5], px = X - q[i], py = Y - q[i + 1], pz = Z - q[i + 2];
      let h = (px * bx + py * by + pz * bz) / q[i + 6];
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      const x = px - bx * h, y = py - by * h, z = pz - bz * h, far = Math.sqrt(x * x + y * y + z * z) - (q[i + 7] + q[i + 8] * h);
      if (far < v) v = far;
    }
    return v;
  };
  const steeps = list.map(([a, b, ra, rb]) => { const slope = (rb - ra) / Math.max(1e-12, len(b[0] - a[0], b[1] - a[1], b[2] - a[2])); return 1.0001 * Math.sqrt(1 + slope * slope); });
  const ends = (mid, r) => {
    let most = Infinity;
    const least = list.map(([a, b, ra, rb], i) => {
      const at = sd.cone(mid, a, b, ra, rb);
      most = Math.min(most, at + steeps[i] * r);
      return at - steeps[i] * r;
    });
    return { least, most };
  };
  d.span = (mid, r) => { const { least, most } = ends(mid, r); return [Math.min(...least), most]; };
  d.near = (mid, r) => {
    if (list.length === 1) return d;
    const { least, most } = ends(mid, r);
    const kept = list.filter((_, i) => least[i] <= most);
    return kept.length === list.length ? d : tubes(kept);
  };
  return d;
};
const distanceOf = (part) => {
  if (part.chain?.length > 1) return tubes(part.chain.slice(1).map((b, i) => [part.chain[i], b, part.chain[i][3], b[3]]));
  if (part.chain) return (p) => sd.chain(p, part.chain);
  if (part.cone) return tubes([part.cone]);
  if (part.ellipsoid) return (p) => sd.ellipsoid(p, part.ellipsoid[0], part.ellipsoid[1]);
  return (p) => sd.box(p, part.box[0], part.box[1], part.box[2] ?? 0);
};

/** A part whose chain of three or more points runs smoothly through them (its path and its width), with no kink at a point.
 *  @param {any} part */
export function smoothed(part) {
  const pts = part.chain;
  if (!pts || pts.length < 3) return part;
  const at = [0]; // how far along each point is
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.max(1e-9, len(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])));
  const slope = pts.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(pts.length - 1, i + 1); return pts[i].map((_, j) => (pts[b][j] - pts[a][j]) / (at[b] - at[a])); });
  const chain = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) for (let step = 1; step <= 10; step++) {
    const u = step / 10, w = at[i + 1] - at[i], a = pts[i], b = pts[i + 1];
    const q = a.map((v, j) => v * (2 * u ** 3 - 3 * u * u + 1) + slope[i][j] * w * (u ** 3 - 2 * u * u + u) + b[j] * (3 * u * u - 2 * u ** 3) + slope[i + 1][j] * w * (u ** 3 - u * u));
    q[3] = clamp(q[3], Math.min(a[3], b[3]), Math.max(a[3], b[3]));
    chain.push(q);
  }
  return { ...part, chain };
}

/** A tube with a wall, open at its far end and into the room its first point is in: two parts for blob().
 *  @param {number[][]} points [x, y, z, outer radius][] @param {number} wall @param {{ k?: number, color?: string }} [options] */
export function pipe(points, wall, { k = undefined, color = undefined } = {}) {
  if (points.some((p) => p[3] <= wall)) throw new Error("blob: a pipe's wall must be thinner than its radius");
  const [a, b] = points.slice(-2), long = len(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
  const past = [0, 1, 2].map((i) => b[i] + ((b[i] - a[i]) / long) * b[3] * 2); // the hollow runs on past the round end, so it is open
  const own = color ? { color } : {};
  return [{ chain: points, ...(k === undefined ? {} : { k }), ...own }, { chain: [...points, [...past, b[3]]].map(([x, y, z, r]) => [x, y, z, r - wall]), room: true, k: wall, ...own }];
}

/** One distance for the parts, each melted into those before it, and the cube that holds them (centre c, half size s).
 *  @param {any[]} parts */
export function shapeOf(parts) {
  if (!Array.isArray(parts) || !parts.length) throw new Error("blob: give at least one part");
  parts = parts.map(smoothed);
  const solids = parts.filter((p) => !p.room), rooms = parts.filter((p) => p.room);
  if (!solids.length) throw new Error("blob: a room needs a solid part to be carved from");
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const part of solids) { const [a, b] = boundsOf(part); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[i]); hi[i] = Math.max(hi[i], b[i]); } }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const ks = solids.map((p) => p.k ?? 0.03 * size), join = (dists, k) => {
    const v = (p) => { let v = dists[0](p); for (let i = 1; i < dists.length; i++) v = smin(v, dists[i](p), k[i]); return v; };
    // near mid, a part that stays further off than those before it can melt over is left out: smin would give them back unchanged
    v.near = (mid, r) => {
      let most = Infinity;
      const kept = dists.map((_, i) => i).filter((i) => {
        const span = dists[i].span?.(mid, r);
        if (!span) return true;
        if (i && span[0] - most >= k[i]) return false;
        most = Math.min(most, span[1]);
        return true;
      });
      return join(kept.map((i) => dists[i].near?.(mid, r) ?? dists[i]), kept.map((i) => k[i]));
    };
    return v;
  }, melt = (list, k) => join(list.map(distanceOf), k);
  const solid = melt(solids, ks), room = rooms.length ? melt(rooms, rooms.map((p) => p.k ?? 0)) : null;
  const edge = 0.01 * size; // the rim of an opening is a little round, never a knife edge
  const carved = (solid, room) => Object.assign((p) => -smin(-solid(p), room(p), edge), { near: (mid, r) => carved(solid.near(mid, r), room.near(mid, r)) });
  const d = room ? carved(solid, room) : solid;
  const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
  return { d, c, s: size / 2 + Math.max(...ks) + 0.04 * size, solid, room };
}

/** The distance sampled on a res^3 grid over the cube c +- s, x fastest; each value is -d (above 0 inside).
 *  skip: a block of cells far from the skin gets its middle's value, which is enough there (only for a true distance); a
 *  block near it is asked again in blocks of 2, so little more than the cells the skin runs through is measured.
 *  @param {(p: number[]) => number} d @param {{ c: number[], s: number, res: number, skip?: boolean }} box */
export function field(d, { c, s, res, skip = false }) {
  const out = new Float32Array(res * res * res), half = res / 2, B = skip ? 6 : res, BIG = skip ? 4 * B : res, p = [0, 0, 0], cell = s / half;
  const at = (d, x, y, z) => { p[0] = c[0] + ((x - half) / half) * s; p[1] = c[1] + ((y - half) / half) * s; p[2] = c[2] + ((z - half) / half) * s; return -d(p); };
  // the distance as it is in a block of n cells from X, Y, Z on: only the pieces near it (n cells and one more, for rounding)
  const local = (d, X, Y, Z, n) => { at(() => 0, X + n / 2, Y + n / 2, Z + n / 2); return d.near?.([...p], Math.sqrt(3) * (n / 2 + 1) * cell) ?? d; };
  // twice the half diagonal of a block of n cells, as a flat ellipsoid's distance is rough
  const reachOf = (n) => 2 * Math.sqrt(3) * (n / 2) * cell + 2 * cell, reach = reachOf(B), S = skip ? 2 : B, close = reachOf(S);
  for (let W = 0; W < res; W += BIG) for (let V = 0; V < res; V += BIG) for (let U = 0; U < res; U += BIG) {
    const some = local(d, U, V, W, BIG);
    for (let Z = W; Z < Math.min(res, W + BIG); Z += B) for (let Y = V; Y < Math.min(res, V + BIG); Y += B) for (let X = U; X < Math.min(res, U + BIG); X += B) {
      const mid = skip ? at(some, X + B / 2, Y + B / 2, Z + B / 2) : 0, far = skip && Math.abs(mid) > reach, own = far ? some : local(some, X, Y, Z, B);
      for (let k = Z; k < Math.min(res, Z + B); k += S) for (let j = Y; j < Math.min(res, Y + B); j += S) for (let i = X; i < Math.min(res, X + B); i += S) {
        const here = far || !skip ? mid : at(own, i + S / 2, j + S / 2, k + S / 2), flat = far || (skip && Math.abs(here) > close);
        for (let z = k; z < Math.min(res, k + S); z++) for (let y = j; y < Math.min(res, j + S); y++) for (let x = i; x < Math.min(res, i + S); x++) out[x + y * res + z * res * res] = flat ? here : at(own, x, y, z);
      }
    }
  }
  return out;
}

const made = new Map(); // a skin's numbers -> the skin: every shot of a film makes the same object again

/** One seamless skin (a THREE.BufferGeometry, positions in metres) from parts, or from a distance function and its cube.
 *  @param {any} f @param {any[] | ((p: number[]) => number)} partsOrFn
 *  @param {{ c?: number[], s?: number, res?: number, skin?: string, lining?: string }} [options] */
export function blob(f, partsOrFn, options = {}) {
  const g = skinOf(f, partsOrFn, options);
  g.userData = { ...g.userData, skin: ++calls }; // which call made it: object-check.js asks that a part grown from another shares it
  return g;
}

let calls = 0;
function skinOf(f, partsOrFn, { c = null, s = null, res = 128, skin = undefined, lining = undefined } = {}) {
  const { THREE } = f;
  let d = partsOrFn, solid = null, room = null;
  if (typeof partsOrFn !== "function") ({ d, solid, room, c = c, s = s } = { ...shapeOf(partsOrFn), ...(c ? { c } : {}), ...(s ? { s } : {}) });
  else if (!c || !s) throw new Error("blob: a distance function needs c and s, its cube: { c: [x, y, z], s: half size }");
  const n = Math.round(clamp(res, 48, 192));
  const key = typeof partsOrFn === "function" ? null : JSON.stringify([partsOrFn, c, s, n, skin, lining]);
  if (key && made.has(key)) return made.get(key).clone(); // its own copy, as an object may move its skin
  const values = field(d, { c, s, res: n, skip: typeof partsOrFn !== "function" });
  // the shape must close inside its cube: nothing inside on the cube's two outer layers of cells (the skin maker skips both)
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x > 1 && x < n - 2 && y > 1 && y < n - 2 && z > 1 && z < n - 2) continue;
    if (values[x + y * n + z * n * n] > 0) throw new Error("blob: the shape leaves its box (give a bigger s, or check the parts)");
  }
  if (!f.MarchingCubes) throw new Error("blob: f.MarchingCubes is missing (the film's kit.js gives it)");
  const mc = new f.MarchingCubes(n, new THREE.MeshBasicMaterial(), false, false, 1500000);
  mc.isolation = 0;
  mc.field.set(values);
  mc.update();
  // The add-on gives loose triangles: share the points at the same place, so the skin stays smooth when soft.js moves it.
  const found = new Map(), pos = [], nrm = [], index = [], fine = 1e5; // fine: 1/100000 of the cube
  for (let t = 0; t < mc.count; t += 3) {
    const ids = [t, t + 1, t + 2].map((v) => {
      const at = mc.positionArray.subarray(v * 3, v * 3 + 3), key = `${Math.round(at[0] * fine)},${Math.round(at[1] * fine)},${Math.round(at[2] * fine)}`;
      if (!found.has(key)) { found.set(key, pos.length / 3); const [x, y, z] = mc.normalArray.subarray(v * 3, v * 3 + 3), l = len(x, y, z) || 1; pos.push(c[0] + at[0] * s, c[1] + at[1] * s, c[2] + at[2] * s); nrm.push(x / l, y / l, z / l); }
      return found.get(key);
    });
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) index.push(...ids);
  }
  const count = pos.length / 3;
  mc.geometry?.dispose?.();
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  if (room) g.userData.rooms = true; // reveal.js: its cut always gets a flat face, so the walls between its rooms show
  if (skin && typeof partsOrFn !== "function") {
    // Times the material's own colour (the skin's): 1 leaves it, a ratio turns it into another colour.
    const base = new THREE.Color(skin), col = [], fade = 0.015 * s, all = partsOrFn.map((part) => {
      const own = new THREE.Color(part.color ?? (part.room ? lining ?? skin : skin));
      return { room: !!part.room, dist: distanceOf(smoothed(part)), rgb: ["r", "g", "b"].map((k) => own[k] / Math.max(base[k], 1e-3)) };
    });
    for (let i = 0; i < count * 3; i += 3) {
      const p = [pos[i], pos[i + 1], pos[i + 2]], inner = !!room && room(p) < -solid(p); // nearer a room's wall than the outside
      const near = all.filter((q) => q.room === inner).map((q) => ({ q, d: q.dist(p) })), least = Math.min(...near.map((n) => n.d));
      let sum = 0;
      const mix = [0, 0, 0];
      for (const { q, d: far } of near) { const w = Math.max(0, 1 - (far - least) / fade); sum += w; for (let j = 0; j < 3; j++) mix[j] += q.rgb[j] * w; }
      col.push(mix[0] / sum, mix[1] / sum, mix[2] / sum);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  }
  g.computeBoundingSphere();
  g.computeBoundingBox();
  if (key) {
    if (made.size >= 24) made.delete(made.keys().next().value); // an object that makes a new skin every frame must not fill the memory
    made.set(key, g.clone());
  }
  return g;
}

/** Several skins that fit together, each its own geometry: all carved by the same rooms, and each by the parts after it.
 *  @param {any} f @param {Record<string, { parts: any[], skin?: string, lining?: string }>} skins @param {any[]} [rooms]
 *  @param {{ res?: number }} [options] @returns {Record<string, any>} */
export function fitted(f, skins, rooms = [], { res = 128 } = {}) {
  const names = Object.keys(skins), hollow = rooms.map((r) => ({ ...r, room: true })), call = ++calls;
  return Object.fromEntries(names.map((name, i) => {
    const { parts, skin, lining } = skins[name];
    const sockets = names.slice(i + 1).flatMap((n) => skins[n].parts).map((p) => ({ ...p, room: true, color: skin }));
    const g = blob(f, [...parts, ...hollow, ...sockets], { res, skin, lining });
    g.userData.skin = call;
    return [name, g];
  }));
}
