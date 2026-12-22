// History Map: the maths behind the map. Pure: no page, no canvas. Longitude and latitude in degrees.
// The map is equirectangular around one latitude (lat0, the film's own: east-west distances shrink by its cosine).

export const K = 40; // map units per degree of latitude
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const eio = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const rad = (d) => (d * Math.PI) / 180;

/** A lon/lat point in map units (x east, y down). */
export function project(lon, lat, lat0) {
  return [lon * Math.cos(rad(lat0)) * K, -lat * K];
}

/** A camera: centre lon/lat and how many degrees of longitude fit the frame's short side. */
export function view({ lon, lat, span }, W, H, lat0) {
  const cos = Math.cos(rad(lat0));
  const [cx, cy] = project(lon, lat, lat0);
  const sc = Math.min(W, H) / (span * cos * K);
  const halfLon = W / 2 / sc / (cos * K), halfLat = H / 2 / sc / K;
  return {
    lon, lat, span, lat0, W, H, cx, cy, sc,
    box: { w: lon - halfLon, e: lon + halfLon, s: lat - halfLat, n: lat + halfLat },
    toScreen: (lo, la) => { const [x, y] = project(lo, la, lat0); return [(x - cx) * sc + W / 2, (y - cy) * sc + H / 2]; },
    mapToScreen: (x, y) => [(x - cx) * sc + W / 2, (y - cy) * sc + H / 2],
  };
}

/** Between two views from t0 to t1 (eased), holding each end. */
export function ease(a, b, t0, t1, t, fn = eio) {
  if (t <= t0) return a;
  if (t >= t1) return b;
  const u = fn((t - t0) / (t1 - t0));
  return { lon: a.lon + (b.lon - a.lon) * u, lat: a.lat + (b.lat - a.lat) * u, span: a.span * Math.pow(b.span / a.span, u) };
}

/**
 * The lines of data[key] ("land" or "borders") that reach the view, as flat [lon, lat, ...] in degrees. A line that
 * crosses 180 degrees is joined, and moved by whole turns to the side nearest the view.
 */
export function ringsInView(data, key, v, pad = 0.15) {
  const q = data.q, padLon = (v.box.e - v.box.w) * pad, padLat = (v.box.n - v.box.s) * pad, out = [];
  for (const packed of data[key]) {
    const line = new Array(packed.length);
    let shift = 0, prev = packed[0] / q, w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (let i = 0; i < packed.length; i += 2) {
      let lon = packed[i] / q + shift;
      if (lon - prev > 180) { shift -= 360; lon -= 360; } else if (prev - lon > 180) { shift += 360; lon += 360; }
      prev = lon;
      const lat = packed[i + 1] / q;
      line[i] = lon; line[i + 1] = lat;
      if (lon < w) w = lon; if (lon > e) e = lon; if (lat < s) s = lat; if (lat > n) n = lat;
    }
    const turn = Math.round((v.lon - (w + e) / 2) / 360) * 360;
    if (e + turn < v.box.w - padLon || w + turn > v.box.e + padLon || n < v.box.s - padLat || s > v.box.n + padLat) continue;
    if (turn) for (let i = 0; i < line.length; i += 2) line[i] += turn;
    out.push(line);
  }
  return out;
}

/** A smooth road through lon/lat waypoints (Catmull-Rom, in map units). at(f) walks it at an even speed: [x, y, heading]. */
export function road(points, lat0, n = 240) {
  const q = points.map(([lo, la]) => project(lo, la, lat0)), pts = [];
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (q.length - 1), k = Math.min(q.length - 2, Math.floor(f)), u = f - k;
    const p0 = q[Math.max(0, k - 1)], p1 = q[k], p2 = q[k + 1], p3 = q[Math.min(q.length - 1, k + 2)];
    const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    pts.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[len.length - 1];
  return {
    pts, len, total,
    at(f) {
      const L = clamp(f) * total;
      let i = 1;
      while (i < len.length - 1 && len[i] < L) i++;
      const u = (L - len[i - 1]) / (len[i] - len[i - 1] || 1), a = pts[i - 1], b = pts[i];
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[1] - a[1], b[0] - a[0])];
    },
  };
}

/**
 * Which labels to draw: a label must sit wholly inside frame (above the caption), and of two that overlap the one with
 * the higher priority wins. items: { id, x, y, w, h, priority } with x, y the top-left corner. Returns the kept ids.
 */
export function placeLabels(items, frame) {
  const kept = [], ids = new Set();
  for (const it of [...items].sort((a, b) => b.priority - a.priority)) {
    if (it.x < frame.x0 || it.y < frame.y0 || it.x + it.w > frame.x1 || it.y + it.h > frame.y1) continue;
    if (kept.some((k) => it.x < k.x + k.w && k.x < it.x + it.w && it.y < k.y + k.h && k.y < it.y + it.h)) continue;
    kept.push(it);
    ids.add(it.id);
  }
  return ids;
}
