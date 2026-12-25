// Shapes for curved and living things, built from numbers.
//   import * as shape from "../app/shape.js";
//   shape.isClosed(geometry)        true when the skin has no holes (every edge is shared by exactly two triangles)
//   shape.grow(geometry, w)         a copy pushed out by w everywhere, still closed (corners stay joined)

/** Merged vertex ids: points closer than 1e-6 of the shape's size are one point. */
function merged(geometry) {
  const p = geometry.attributes.position;
  geometry.computeBoundingBox();
  const b = geometry.boundingBox, tol = Math.max(1e-12, 1e-6 * Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z));
  const ids = new Int32Array(p.count), seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) / tol)},${Math.round(p.getY(i) / tol)},${Math.round(p.getZ(i) / tol)}`;
    let id = seen.get(key);
    if (id === undefined) { id = seen.size; seen.set(key, id); }
    ids[i] = id;
  }
  return ids;
}

/** The triangles as vertex numbers, indexed or not. */
function triangles(geometry) {
  const index = geometry.index, n = index ? index.count : geometry.attributes.position.count, out = [];
  for (let i = 0; i + 2 < n; i += 3) out.push(index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2]);
  return out;
}

/** True when the skin is closed: after joining points at the same place, every edge belongs to exactly two triangles.
 *  Triangles squashed to a line (the tip of a spun shape) are left out.
 *  @param {any} geometry */
export function isClosed(geometry) {
  if (!geometry?.attributes?.position) return false;
  const ids = merged(geometry), edges = new Map(), n = ids.length;
  for (const t of triangles(geometry)) {
    const [a, b, c] = t.map((i) => ids[i]);
    if (a === b || b === c || a === c) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? u * n + v : v * n + u; // a number: a fine skin has hundreds of thousands of edges
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  if (!edges.size) return false;
  for (const count of edges.values()) if (count !== 2) return false;
  return true;
}

/** A copy pushed out by w along the skin's smooth direction at each point: points at the same place move together, so a
 *  closed skin stays closed.
 *  @param {any} geometry
 *  @param {number} w */
export const grow = (geometry, w) => grower(geometry, w).geometry;

/** grow() for a part that changes shape: { geometry, follow(g) }. follow makes the copy again from the part as it is now,
 *  quickly enough for every frame, and says false when g is another mesh (other points), which it cannot follow.
 *  @param {any} geometry
 *  @param {number} w */
export function grower(geometry, w) {
  const out = geometry.clone(), ids = merged(geometry), tris = Int32Array.from(triangles(geometry).flat()), n = ids.length;
  const sum = new Float64Array(n * 3);
  const follow = (g) => {
    const from = g.attributes.position, p = out.attributes.position;
    if (from.count !== n || (g.index ? g.index.count : n) !== (geometry.index ? geometry.index.count : n)) return false;
    sum.fill(0);
    for (let t = 0; t + 2 < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2], x = from.getX(a), y = from.getY(a), z = from.getZ(a);
      const ux = from.getX(b) - x, uy = from.getY(b) - y, uz = from.getZ(b) - z, vx = from.getX(c) - x, vy = from.getY(c) - y, vz = from.getZ(c) - z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // area-weighted
      for (let k = 0; k < 3; k++) { const j = ids[tris[t + k]] * 3; sum[j] += nx; sum[j + 1] += ny; sum[j + 2] += nz; }
    }
    for (let i = 0; i < n; i++) {
      const j = ids[i] * 3, len = Math.sqrt(sum[j] ** 2 + sum[j + 1] ** 2 + sum[j + 2] ** 2) || 1;
      p.setXYZ(i, from.getX(i) + (sum[j] / len) * w, from.getY(i) + (sum[j + 1] / len) * w, from.getZ(i) + (sum[j + 2] / len) * w);
    }
    p.needsUpdate = true;
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return true;
  };
  follow(geometry);
  return { geometry: out, follow };
}

const TAU = Math.PI * 2;
const spow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);

/** One skin from rings of points (each `sides` long, closed around). Ends: "flat" closes with a fan to the ring's middle,
 *  "open" leaves it (a ring squeezed to one point is closed already); wrap joins the last ring back to the first. */
function skin(THREE, rings, sides, { start = "flat", end = "flat", wrap = false } = {}) {
  const pos = [], uv = [], idx = [];
  const last = rings.length - 1;
  rings.forEach((ring, j) => ring.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv.push(i / sides, j / last); }));
  const strip = (j, k) => {
    for (let i = 0; i < sides; i++) {
      const a = j * sides + i, b = j * sides + ((i + 1) % sides), c = k * sides + i, d = k * sides + ((i + 1) % sides);
      idx.push(a, c, b, b, c, d);
    }
  };
  for (let j = 0; j < last; j++) strip(j, j + 1);
  if (wrap) strip(last, 0);
  const fan = (j, flip) => {
    const c = new THREE.Vector3();
    for (const p of rings[j]) c.add(p);
    c.divideScalar(sides);
    const k = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    uv.push(0.5, j / last);
    for (let i = 0; i < sides; i++) {
      const a = j * sides + i, b = j * sides + ((i + 1) % sides);
      if (flip) idx.push(k, b, a); else idx.push(k, a, b);
    }
  };
  if (!wrap && start === "flat") fan(0, false);
  if (!wrap && end === "flat") fan(last, true);
  // Faces point out: if the skin encloses a negative volume, its rings ran the other way round, so turn every triangle.
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A closed outline [[u, v], ...] (within -1..1) as `sides` points spaced evenly along it, anticlockwise, starting where it
 *  crosses the +u axis, so rows with different outlines line up point for point. */
function resample(outline, sides) {
  let pts = outline.map(([u, v]) => [Number(u), Number(v)]);
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; area += x1 * y2 - x2 * y1; }
  if (area < 0) pts = pts.reverse();
  // start on the +u axis: the crossing with the largest u
  let start = null;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    if ((y1 <= 0 && y2 > 0) || (y1 < 0 && y2 >= 0)) {
      const t = -y1 / (y2 - y1), x = x1 + (x2 - x1) * t;
      if (x > 0 && (!start || x > start.x)) start = { i, x };
    }
  }
  if (start) pts = [[start.x, 0], ...pts.slice(start.i + 1), ...pts.slice(0, start.i + 1)];
  const lens = [0];
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; lens.push(lens[i] + Math.hypot(x2 - x1, y2 - y1)); }
  const total = lens[pts.length] || 1, out = [];
  let k = 0;
  for (let s = 0; s < sides; s++) {
    const want = (s / sides) * total;
    while (k < pts.length - 1 && lens[k + 1] < want) k++;
    const [x1, y1] = pts[k], [x2, y2] = pts[(k + 1) % pts.length], t = (want - lens[k]) / Math.max(1e-12, lens[k + 1] - lens[k]);
    out.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }
  return out;
}

/** A skin swept along a smooth path through the rows' middles, its width set per row (the loft of a fish, a hose, a limb).
 *  rows: [x, y, z, rx, ry?, outline?][]. The path bends smoothly (centripetal Catmull-Rom) and the skin never twists.
 *  A row's outline ([u, v][] within -1..1, any closed shape) is scaled by rx, ry; rows without one are an oval (n = 2) or,
 *  with a higher n, a rounded square. Outlines blend from row to row. shape(a, u) scales the radius at angle a, u 0 to 1
 *  along. A round end is a piece of a sphere that meets the skin at its own slope; a flat end is closed flat.
 *  wall > 0: a hollow shell this thick, open at both ends with a flat rim, still one closed solid (a cut shows the wall).
 *  @param {any} f @param {any[]} rows
 *  @param {{ steps?: number, sides?: number, n?: number, round?: boolean[], shape?: ((a: number, u: number) => number) | null, hint?: number[], wall?: number }} [options] */
export function loft(f, rows, { steps = 64, sides = 40, n = 2, round = [true, true], shape = null, hint = [0, 0, 1], wall = 0 } = {}) {
  const { THREE } = f;
  if (!Array.isArray(rows) || rows.length < 2) throw new Error("loft: give at least two rows [x, y, z, rx, ry?, outline?]");
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const path = new THREE.CatmullRomCurve3(rows.map((r) => V(r[0], r[1], r[2])), false, "centripetal");
  const radii = new THREE.CatmullRomCurve3(rows.map((r, i) => V(i, r[3], r[4] ?? r[3])), false, "catmullrom", 0.5);
  const oval = Array.from({ length: sides }, (_, i) => { const a = (TAU * i) / sides; return [spow(Math.cos(a), 2 / n), spow(Math.sin(a), 2 / n)]; });
  const outlines = rows.map((r) => (Array.isArray(r[5]) && r[5].length >= 3 ? resample(r[5], sides) : oval));
  const frames = [];
  let across = V(...hint).cross(path.getTangent(0));
  if (across.lengthSq() < 1e-4) across = V(1, 0, 0).cross(path.getTangent(0));
  if (across.lengthSq() < 1e-4) across = V(0, 1, 0).cross(path.getTangent(0));
  across.normalize();
  for (let s = 0; s <= steps; s++) {
    const u = s / steps, t = path.getTangent(u);
    across = across.clone().addScaledVector(t, -across.dot(t)).normalize(); // parallel transport: no twist
    const up = t.clone().cross(across);
    const r = radii.getPoint(u), at = u * (rows.length - 1), lo = Math.min(rows.length - 2, Math.floor(at)), k = at - lo;
    const unit = outlines[lo].map(([x, y], i) => [x + (outlines[lo + 1][i][0] - x) * k, y + (outlines[lo + 1][i][1] - y) * k]);
    frames.push({ c: path.getPoint(u), t, b: across, n: up, rx: Math.max(1e-4, r.y), ry: Math.max(1e-4, r.z), u, unit });
  }
  const ring = (fr, scale = 1, shift = 0, inset = 0) => {
    const out = [];
    for (let i = 0; i < sides; i++) {
      const k = (shape ? shape((TAU * i) / sides, fr.u) : 1) * scale;
      let [x, y] = fr.unit[i];
      x *= fr.rx * k; y *= fr.ry * k;
      if (inset) {
        // inward along the ring's own normal, in the ring's plane
        const [px, py] = fr.unit[(i + sides - 1) % sides], [nx, ny] = fr.unit[(i + 1) % sides];
        const tx = (nx - px) * fr.rx, ty = (ny - py) * fr.ry, len = Math.hypot(tx, ty) || 1;
        x -= (ty / len) * inset; y += (tx / len) * inset;
      }
      out.push(fr.c.clone().addScaledVector(fr.t, shift).addScaledVector(fr.b, x).addScaledVector(fr.n, y));
    }
    return out;
  };
  if (wall > 0) {
    const outer = frames.map((fr) => ring(fr)), inner = frames.map((fr) => ring(fr, 1, 0, wall));
    const copy = (r) => r.map((p) => p.clone());
    const last = frames.length - 1;
    // outer skin, rim, inner skin back, rim: copies at each rim keep its edges sharp
    const rings = [...outer, copy(outer[last]), copy(inner[last]), ...inner.slice().reverse(), copy(inner[0]), copy(outer[0])];
    return skin(THREE, rings, sides, { wrap: true });
  }
  const rings = [];
  const ends = 10;
  const cap = (fr, next, dir) => {
    const r = Math.min(fr.rx, fr.ry), rg = Math.min(next.rx, next.ry); // a flat skin ends in a flat, short end
    const phi = Math.max(-1.2, Math.min(1.2, Math.atan2(rg - r, Math.max(1e-4, fr.c.distanceTo(next.c)))));
    const R = r / Math.cos(phi), th0 = Math.PI / 2 - phi, out = [];
    for (let e = 0; e < ends; e++) {
      const th = th0 * Math.sin((Math.PI / 2) * (e / ends)); // 0 = the tip; closer rings near the skin
      out.push(ring(fr, (R * Math.sin(th)) / r, dir * (R * Math.cos(th) - r * Math.tan(phi))));
    }
    return out;
  };
  if (round[0]) rings.push(...cap(frames[0], frames[1], -1));
  for (const fr of frames) rings.push(ring(fr));
  if (round[1]) rings.push(...cap(frames[frames.length - 1], frames[frames.length - 2], 1).reverse());
  return skin(THREE, rings, sides, { start: round[0] ? "open" : "flat", end: round[1] ? "open" : "flat" });
}

/** One skin from a function: point(a, v) => [x, y, z] for a 0 to 2 pi around and v 0 to 1 along. close: flat ends.
 *  @param {any} f @param {(a: number, v: number) => number[]} point
 *  @param {{ rows?: number, sides?: number, close?: boolean[] }} [options] */
export function surface(f, point, { rows = 64, sides = 48, close = [true, true] } = {}) {
  const { THREE } = f;
  const rings = [];
  for (let j = 0; j <= rows; j++) {
    const ring = [];
    for (let i = 0; i < sides; i++) ring.push(new THREE.Vector3(...point((TAU * i) / sides, j / rows)));
    rings.push(ring);
  }
  return skin(THREE, rings, sides, { start: close[0] ? "flat" : "open", end: close[1] ? "flat" : "open" });
}

/** An outline spun round the y axis: profile [radius, height][] from bottom to top, both ends at radius 0 (a cup, a fruit,
 *  a crown). bumps lobes rise round profile row `at` by up to `height`; zs squashes it front to back.
 *  @param {any} f @param {number[][]} profile
 *  @param {{ bumps?: number, at?: number, height?: number, zs?: number, rows?: number, sides?: number }} [options] */
export function layer(f, profile, { bumps = 0, at = -1, height = 0, zs = 1, rows = 110, sides = 96 } = {}) {
  const { THREE } = f;
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, "catmullrom", 0.5);
  const last = profile.length - 1;
  return surface(f, (a, v) => {
    const p = curve.getPoint(v);
    if (v === 0 || v === 1) return [0, p.y, 0]; // the ends are points on the axis, so the skin is closed
    const lobes = bumps > 0 && at >= 0;
    const r = Math.max(0, p.x) * (lobes ? 1 + 0.035 * Math.cos(bumps * a) : 1);
    const rise = lobes ? height * (0.5 + 0.5 * Math.cos(bumps * a) - 0.6) * Math.exp(-(((v - at / last) / 0.1) ** 2)) : 0;
    return [Math.cos(a) * r, p.y + rise, Math.sin(a) * r * zs];
  }, { rows, sides, close: [false, false] });
}

/** Moves every point along the skin's normal by fn(x, y, z) metres (lumps, dents), then lights it again.
 *  @param {any} geometry @param {(x: number, y: number, z: number) => number} fn */
export function displace(geometry, fn) {
  geometry.computeVertexNormals();
  const p = geometry.attributes.position, nrm = geometry.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = fn(x, y, z);
    p.setXYZ(i, x + nrm.getX(i) * d, y + nrm.getY(i) * d, z + nrm.getZ(i) * d);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** Colours every point: fn(x, y, z, v) => THREE.Color, v 0 to 1 along the skin. Use a material with vertexColors: true.
 *  @param {any} f @param {any} geometry @param {(x: number, y: number, z: number, v: number) => any} fn */
export function tint(f, geometry, fn) {
  const { THREE } = f;
  const p = geometry.attributes.position, uv = geometry.attributes.uv, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = fn(p.getX(i), p.getY(i), p.getZ(i), uv ? uv.getY(i) : 0);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geometry;
}
