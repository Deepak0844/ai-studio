// History Map: drawing on a 2D canvas. Every text goes through one helper so window.TEXTS knows where it is.
// Use: const M = createMap(ctx, { data50, data110, lat0, lang }); then per frame M.frame(view, kingdoms), the layers,
// M.labels() (places the queued names), M.headline / M.caption, and window.TEXTS = () => M.texts().
import { K, placeLabels, project, ringsInView, view as makeView } from "./map.js";

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const C = {
  sea: "#2A6F8F", deep: "#1B4E68", land: "#EFE5CF", coast: "#6E5D44", shelf: "rgba(127,182,201,.55)",
  ink: "#1E1A16", gold: "#F2B630", route: "#FFF6DE", white: "#FFFFFF",
  // Side colours, one per side for the whole film.
  sides: ["#C8442F", "#4E5FA8", "#3E8E5E", "#B8732E", "#7A4E9A", "#2E8C8C"],
};

function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The frame's safe area and type sizes, tall or wide. */
export function layout(W, H) {
  const tall = H > W;
  const safe = tall ? { left: 60, right: W - 60, top: 110, bottom: H - 110 } : { left: 80, right: W - 80, top: 50, bottom: H - 50 };
  safe.w = safe.right - safe.left;
  const capSize = tall ? 46 : 42, capLh = tall ? 58 : 50;
  const capTop = safe.bottom - 2 * capLh - 10;
  return { tall, safe, head: tall ? 66 : 56, label: tall ? 34 : 29, capSize, capLh, capTop, timelineY: capTop - (tall ? 70 : 54), floor: capTop - (tall ? 110 : 84) };
}

export function createMap(ctx, { data50, data110, lat0 = 20, lang = "en" }) {
  const W = ctx.canvas.width, H = ctx.canvas.height, L = layout(W, H);
  const tamil = lang === "ta" ? ', "Noto Sans Tamil"' : "";
  const F = { head: `Fraunces${tamil}, Georgia, serif`, label: `"Source Sans 3"${tamil}, "Trebuchet MS", sans-serif` };
  let v = null, TXT = [], queue = [], kingdomsOn = false;

  // Paper grain for the land, the same every frame.
  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = grainCanvas.height = 160;
  const g = grainCanvas.getContext("2d"), img = g.createImageData(160, 160), rnd = mulberry(1025);
  for (let i = 0; i < img.data.length; i += 4) { const c = rnd() < 0.5 ? 60 : 255; img.data.set([c, c * 0.9, c * 0.7, rnd() * 22], i); }
  g.putImageData(img, 0, 0);
  const grain = ctx.createPattern(grainCanvas, "repeat");

  /** Text, shrunk to maxWidth, recorded for readcheck. Returns its width. */
  function text(str, x, y, o = {}) {
    const { size = L.label, weight = 700, family = F.label, color = C.white, align = "left", baseline = "alphabetic", alpha = 1, shadow = true, maxWidth = Infinity, spacing = 0, id, pass = false } = o;
    if (alpha <= 0.01 || !str) return 0;
    let s = size;
    ctx.save();
    const font = () => { ctx.font = `${weight} ${s}px ${family}`; ctx.letterSpacing = `${spacing}px`; };
    font();
    while (ctx.measureText(str).width > maxWidth && s > size * 0.6) { s -= 1; font(); }
    const w = ctx.measureText(str).width;
    ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.75)"; ctx.shadowBlur = s * 0.2; }
    ctx.fillText(str, x, y);
    ctx.restore();
    const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    const y0 = baseline === "middle" ? y - s * 0.55 : baseline === "top" ? y : y - s * 0.85;
    // A stable id (the text itself, numbered if it repeats in one frame) so a label that moves with the camera stays one text.
    let key = id ?? str, n = 1;
    while (TXT.some((o) => o.id === key)) key = `${id ?? str}#${++n}`;
    TXT.push({ id: key, text: str, x0, y0, x1: x0 + w, y1: y0 + s * 1.1, ...(pass && { pass: true }) });
    return w;
  }

  const linePath = (rings, close) => { const p = new Path2D(); for (const r of rings) { for (let i = 0; i < r.length; i += 2) { const [x, y] = project(r[i], r[i + 1], lat0); i ? p.lineTo(x, y) : p.moveTo(x, y); } if (close) p.closePath(); } return p; };
  const polyPath = (pts) => linePath([pts.flat()], true);
  const toMap = () => ctx.setTransform(v.sc, 0, 0, v.sc, W / 2 - v.cx * v.sc, H / 2 - v.cy * v.sc);
  const px = (n) => n / v.sc;

  /**
   * Starts a frame: sea, graticule, shelf glow, paper land, faint modern borders, kingdoms and the coast.
   * kingdoms: [{ poly: [[lon, lat], ...], from: [lon, lat], grow: 0..1, color }], drawn under the coastline.
   */
  function frame(cam, kingdoms = []) {
    v = makeView(cam, W, H, lat0);
    TXT = []; queue = []; kingdomsOn = kingdoms.some((k) => k.grow > 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sea = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    sea.addColorStop(0, C.sea); sea.addColorStop(1, C.deep);
    ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);
    const data = cam.span > 45 && data110 ? data110 : data50;
    const land = linePath(ringsInView(data, "land", v), true), borders = linePath(ringsInView(data, "borders", v), false);
    ctx.save(); toMap();
    ctx.strokeStyle = "rgba(255,255,255,.08)"; ctx.lineWidth = px(1.2); ctx.beginPath();
    for (let lo = Math.floor(v.box.w / 10) * 10; lo <= v.box.e; lo += 10) { const [x] = project(lo, 0, lat0); ctx.moveTo(x, -90 * K); ctx.lineTo(x, 90 * K); }
    for (let la = -80; la <= 80; la += 10) { const [, y] = project(0, la, lat0); const [x0] = project(v.box.w - 10, 0, lat0), [x1] = project(v.box.e + 10, 0, lat0); ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
    ctx.lineJoin = "round"; ctx.strokeStyle = C.shelf; ctx.lineWidth = px(14); ctx.stroke(land);
    ctx.fillStyle = C.land; ctx.fill(land);
    ctx.save(); ctx.clip(land); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = grain; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.strokeStyle = "rgba(110,93,68,.28)"; ctx.lineWidth = px(1); ctx.setLineDash([px(4), px(4)]); ctx.stroke(borders); ctx.setLineDash([]);
    for (const k of kingdoms) {
      if (k.grow <= 0) continue;
      const shape = polyPath(k.poly), [fx, fy] = project(k.from[0], k.from[1], lat0);
      const reach = Math.max(...k.poly.map(([lo, la]) => { const [x, y] = project(lo, la, lat0); return Math.hypot(x - fx, y - fy); })) * 1.05;
      ctx.save(); ctx.clip(land); ctx.clip(shape); ctx.beginPath(); ctx.arc(fx, fy, k.grow * reach, 0, TAU); ctx.clip();
      ctx.globalAlpha = 0.82; ctx.fillStyle = k.color; ctx.fill(shape); ctx.restore();
      if (k.grow > 0.95) { ctx.save(); ctx.clip(land); ctx.globalAlpha = 0.9 * ss(0.95, 1, k.grow); ctx.strokeStyle = k.color; ctx.lineWidth = px(3); ctx.setLineDash([px(10), px(6)]); ctx.stroke(shape); ctx.restore(); }
    }
    ctx.strokeStyle = C.coast; ctx.lineWidth = px(1.4); ctx.stroke(land);
    ctx.restore();
    return v;
  }

  const S = (lon, lat) => v.toScreen(lon, lat);
  const SM = (p) => v.mapToScreen(p[0], p[1]);

  /** A road (map.js road) drawn from f0 to f1, in screen pixels: { color, width, dash, head }. */
  function route(rd, f0, f1, { color = C.route, width = 6, dash = null, head = 0, glow = false } = {}) {
    if (f1 <= f0) return;
    const n = rd.pts.length, a = Math.floor(f0 * (n - 1)), b = Math.floor(f1 * (n - 1));
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (dash) ctx.setLineDash(dash);
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = width * 1.6; }
    ctx.beginPath(); const [sx, sy] = SM(rd.at(f0)); ctx.moveTo(sx, sy);
    for (let k = a + 1; k <= b; k++) { const [x, y] = SM(rd.pts[k]); ctx.lineTo(x, y); }
    const [ex, ey] = SM(rd.at(f1)); ctx.lineTo(ex, ey); ctx.stroke(); ctx.restore();
    if (head > 0 && f1 > f0 + 0.01) arrowHead(rd, f1, color, head);
  }
  function arrowHead(rd, f, color, size) {
    const [x, y, a] = rd.at(f), [sx, sy] = SM([x, y]);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, sx, sy); ctx.rotate(a); ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size * 0.7, size * 0.75); ctx.lineTo(-size * 0.35, 0); ctx.lineTo(-size * 0.7, -size * 0.75); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  /** A square-sailed ship at screen x, y, heading a (radians), size s px; pop 0..1 scales it in. */
  function ship(x, y, s, a, sail, pop = 1) {
    if (pop <= 0) return; s *= pop;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.scale(Math.cos(a) < 0 ? -1 : 1, 1);
    ctx.fillStyle = "rgba(10,30,45,.3)"; ctx.beginPath(); ctx.ellipse(0, s * 0.42, s * 1.05, s * 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#5A3A22"; ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(s * 1.1, -s * 0.12); ctx.quadraticCurveTo(s * 0.7, s * 0.45, 0, s * 0.42); ctx.quadraticCurveTo(-s * 0.7, s * 0.42, -s, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.5); ctx.stroke();
    ctx.fillStyle = sail; ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 1.35); ctx.quadraticCurveTo(-s * 0.2, -s * 0.75, -s * 0.62, -s * 0.2); ctx.lineTo(s * 0.62, -s * 0.2); ctx.quadraticCurveTo(s * 0.9, -s * 0.75, s * 0.55, -s * 1.35); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  /** n ships in a V behind the lead, which is at fraction f of the road. */
  function fleet(rd, f, n, sail, pop = 1, s = 24) {
    const [x, y, a] = rd.at(f), [sx, sy] = SM([x, y]);
    for (let k = n - 1; k >= 0; k--) {
      const row = Math.ceil(k / 2), side = k % 2 ? 1 : -1, back = row * s * 1.8, off = side * row * s * 1.4;
      ship(sx - Math.cos(a) * back - Math.sin(a) * off, sy - Math.sin(a) * back + Math.cos(a) * off, s, a, sail, clamp(pop * 1.4 - k * 0.06));
    }
  }
  /** A broad army arrow along a road, up to fraction f. */
  function army(rd, f, color, width = 22) { route(rd, 0, f, { color, width, head: width * 1.5 }); }
  /** A battle or raid: a star burst at lon, lat, k = 0..1 since it struck. */
  function burst(lon, lat, r, k) {
    if (k <= 0) return; const [x, y] = S(lon, lat), grow = ss(0, 0.35, k);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.globalAlpha = 1 - ss(0.55, 1, k) * 0.55;
    ctx.fillStyle = "#FF6B2C"; ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.shadowColor = "#FFB060"; ctx.shadowBlur = r * 0.6 * (1 - k);
    ctx.beginPath(); for (let j = 0; j < 20; j++) { const rr = (j % 2 ? 0.45 : 1) * r * (0.4 + 0.6 * grow); ctx.lineTo(Math.cos((j / 20) * TAU) * rr, Math.sin((j / 20) * TAU) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#FFE08A"; ctx.beginPath(); ctx.arc(0, 0, r * 0.28 * grow, 0, TAU); ctx.fill(); ctx.restore();
  }
  function crown(x, y, s) {
    if (s <= 0) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.fillStyle = C.gold; ctx.strokeStyle = C.ink; ctx.lineWidth = s * 0.1;
    ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(-s, -s * 0.9); ctx.lineTo(-s * 0.5, -s * 0.45); ctx.lineTo(0, -s * 1.1); ctx.lineTo(s * 0.5, -s * 0.45); ctx.lineTo(s, -s * 0.9); ctx.lineTo(s, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function coin(x, y, r, a = 1) {
    if (a <= 0) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.globalAlpha = a; ctx.fillStyle = C.gold; ctx.strokeStyle = "#8A5A00"; ctx.lineWidth = r * 0.18;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, TAU); ctx.stroke(); ctx.restore();
  }
  /** A fort or gate: two towers and an arch; shut 0..1 draws the bar across. */
  function fort(x, y, s, color, shut = 0) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.lineWidth = s * 0.12; ctx.strokeStyle = C.ink; ctx.fillStyle = color;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.rect(sx * s * 0.62 - s * 0.16, -s * 1.1, s * 0.32, s * 1.1); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-s * 0.85, -s * 1.1); ctx.quadraticCurveTo(0, -s * 1.7, s * 0.85, -s * 1.1); ctx.stroke();
    if (shut > 0) { ctx.strokeStyle = color; ctx.lineWidth = s * 0.16; ctx.beginPath(); ctx.moveTo(-s * 0.5, -s * 0.55); ctx.lineTo(-s * 0.5 + s * shut, -s * 0.55); ctx.stroke(); }
    ctx.restore();
  }
  /** A side's badge: a coloured disc, a white ring and one letter. Never a real flag. */
  function badge(x, y, r, color, letter = "") {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, x, y); ctx.fillStyle = color; ctx.strokeStyle = C.white; ctx.lineWidth = r * 0.16;
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = r * 0.3; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); ctx.restore();
    if (letter) text(letter, x, y + 1, { size: r * 1.05, weight: 800, family: F.head, align: "center", baseline: "middle", shadow: false });
  }

  /** Queue a city name: placed by labels() so names never overlap or fall under the caption. */
  function city(name, lon, lat, { side = 1, a = 1, priority = 1, dot = true } = {}) {
    if (a <= 0) return; const [x, y] = S(lon, lat);
    queue.push({ kind: "city", name, x, y, side, a, priority, dot });
  }
  function region(name, lon, lat, { a = 1, size = 0.9, color = "rgba(255,255,255,.8)", priority = 0 } = {}) {
    if (a <= 0) return; const [x, y] = S(lon, lat);
    queue.push({ kind: "region", name, x, y, a, size, color, priority });
  }
  /** Draws the queued names that fit: each wholly above L.floor, and the higher priority wins an overlap. */
  function labels() {
    const sz = (q) => (q.kind === "region" ? L.label * q.size : L.label);
    const box = (q, i) => {
      ctx.save(); ctx.font = `700 ${sz(q)}px ${F.label}`; ctx.letterSpacing = q.kind === "region" ? "6px" : "0px"; const w = ctx.measureText(q.name).width; ctx.restore();
      const h = sz(q) * 1.2;
      return q.kind === "region" ? { id: String(i), x: q.x - w / 2, y: q.y - h * 0.8, w, h, priority: q.priority } : { id: String(i), x: q.side > 0 ? q.x - 12 : q.x - w - 30, y: q.y - h / 2, w: w + 42, h, priority: q.priority };
    };
    const items = queue.map(box), kept = placeLabels(items, { x0: L.safe.left - 40, y0: L.safe.top + L.head + 40, x1: L.safe.right + 40, y1: L.floor });
    queue.forEach((q, i) => {
      if (!kept.has(String(i))) return;
      if (q.kind === "region") { text(q.name, q.x, q.y, { size: sz(q), color: q.color, alpha: q.a, align: "center", spacing: 6, shadow: false }); return; }
      if (q.dot) { ctx.save(); ctx.globalAlpha = q.a; ctx.fillStyle = C.ink; ctx.strokeStyle = C.white; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore(); }
      text(q.name, q.x + q.side * 18, q.y, { alpha: q.a, align: q.side > 0 ? "left" : "right", baseline: "middle" });
    });
    queue = [];
  }

  function headline(str, a = 1) {
    const grad = ctx.createLinearGradient(0, 0, 0, L.safe.top + L.head * 3); grad.addColorStop(0, "rgba(10,25,35,.6)"); grad.addColorStop(1, "rgba(10,25,35,0)");
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = grad; ctx.fillRect(0, 0, W, L.safe.top + L.head * 3); ctx.restore();
    text(str, W / 2, L.safe.top + L.head * 0.9, { size: L.head, family: F.head, weight: 700, align: "center", alpha: a, maxWidth: L.safe.w });
  }
  /** The spoken line, at most two lines, bottom centre. It is heard as it is read, so the reading-time check passes it. */
  function caption(str, a = 1) {
    const grad = ctx.createLinearGradient(0, L.capTop - 140, 0, H); grad.addColorStop(0, "rgba(10,25,35,0)"); grad.addColorStop(1, "rgba(10,25,35,.75)");
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = grad; ctx.fillRect(0, L.capTop - 140, W, H); ctx.restore();
    // At most two lines: the type shrinks (to 75%) before a third line would push into the timeline.
    let size = L.capSize, lines;
    const wrap = () => {
      ctx.save(); ctx.font = `600 ${size}px ${F.label}`; lines = [];
      for (const w of String(str).split(/\s+/)) { const last = lines[lines.length - 1]; if (last !== undefined && ctx.measureText(`${last} ${w}`).width <= L.safe.w - 40) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); }
      ctx.restore();
    };
    wrap();
    while (lines.length > 2 && size > L.capSize * 0.75) { size -= 1; wrap(); }
    const lh = L.capLh * (size / L.capSize), y0 = L.safe.bottom - (lines.length - 1) * lh;
    lines.forEach((ln, i) => text(ln, W / 2, y0 + i * lh, { size, weight: 600, align: "center", alpha: a, maxWidth: L.safe.w - 40, pass: true }));
  }
  /** A big date that lands under the headline: k = 0..1 since it landed. */
  function dateStamp(str, a = 1, k = 1) {
    text(str, W / 2, L.safe.top + L.head * 2.3, { size: L.head * 1.3 * (1.35 - 0.35 * ss(0, 1, k)), family: F.head, weight: 800, color: C.gold, align: "center", alpha: a });
  }
  /** A timeline bar above the caption: marks [{ year, label }], a cursor at now (a year), over range [y0, y1]. */
  function timeline(marks, now, [y0, y1], a = 1) {
    if (a <= 0) return; const x0 = L.safe.left + 30, x1 = L.safe.right - 30, y = L.timelineY, X = (yr) => x0 + ((yr - y0) / (y1 - y0)) * (x1 - x0);
    ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(X(clamp(now, y0, y1)), y); ctx.stroke();
    for (const m of marks) { ctx.fillStyle = now >= m.year ? C.gold : "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.arc(X(m.year), y, 7, 0, TAU); ctx.fill(); }
    ctx.fillStyle = C.white; ctx.shadowColor = C.gold; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(X(clamp(now, y0, y1)), y, 11, 0, TAU); ctx.fill(); ctx.restore();
    for (const m of marks) text(m.label ?? String(m.year), X(m.year), y - 18, { size: L.label * 0.7, weight: 600, align: "center", alpha: a * (now >= m.year ? 1 : 0.6) });
  }
  /** A legend in the top right: rows [{ color, text, letter }]. */
  function legend(rows, a = 1) {
    if (a <= 0 || !rows.length) return; const s = L.label * 0.9, rh = s * 1.7, x1 = L.safe.right, y0 = L.safe.top + L.head * 1.9;
    ctx.save(); ctx.font = `600 ${s}px ${F.label}`; const w = Math.max(...rows.map((r) => ctx.measureText(r.text).width)) + s * 3.2; ctx.restore();
    ctx.save(); ctx.globalAlpha = a * 0.85; ctx.fillStyle = "rgba(14,30,40,.72)"; ctx.beginPath(); ctx.roundRect(x1 - w, y0, w, rows.length * rh + s * 0.8, 12); ctx.fill(); ctx.restore();
    rows.forEach((r, i) => {
      const cy = y0 + s * 0.4 + rh * (i + 0.5);
      badge(x1 - w + s * 1.1, cy, s * 0.6, r.color, r.letter ?? "");
      text(r.text, x1 - w + s * 2.2, cy, { size: s, weight: 600, baseline: "middle", alpha: a, shadow: false });
    });
  }
  /** The small "Borders approximate" note; frame() turns it on whenever a kingdom is drawn. */
  function note(str = lang === "ta" ? "எல்லைகள் தோராயமானவை" : "Borders approximate") {
    if (!kingdomsOn) return;
    text(str, L.safe.right, L.timelineY - L.label * 1.75, { size: L.label * 0.6, weight: 600, color: "rgba(255,255,255,.6)", align: "right", shadow: false });
  }

  return { L, F, C, get view() { return v; }, S, SM, frame, route, arrowHead, ship, fleet, army, burst, crown, coin, fort, badge, city, region, labels, headline, caption, dateStamp, timeline, legend, note, text, texts: () => TXT.slice() };
}
