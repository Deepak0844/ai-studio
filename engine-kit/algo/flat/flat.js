// The app's own 2D drawing of an algorithm film. Everything on screen comes from app/algo2d.json: the steps the code really took
// and which of them each voice line shows. render(t) is a pure function of the time. The film does not edit this file.
import { drawCaption } from "./captions.js";

const D = await fetch("./app/algo2d.json").then((r) => r.json());
await document.fonts.ready;
const canvas = document.querySelector("#c"), g = canvas.getContext("2d");
const INK = "#2b2350", PURPLE = "#7c4dff", ORANGE = "#ff8a3d", GREEN = "#1b9e5e", RED = "#e5484d", WHITE = "#fff", SKIN = "#c98f63", PALE = "#d9d5e8", BACK = "#ffe9c7";
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
const box = (x, y, w, h, r, fill, line, lw = 6) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } };
const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
const font = (size, weight = 800, family = "system-ui,'Noto Sans Tamil',sans-serif") => `${weight} ${size}px ${family}`;
/** One line of words, made smaller until it fits `most`. */
const text = (s, x, y, size, color = INK, { most = 960, align = "center", weight = 800, family } = {}) => {
  g.font = font(size, weight, family);
  const wide = g.measureText(s).width;
  if (wide > most) g.font = font((size * most) / wide, weight, family);
  g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(s, x, y);
};
const arrow = (x1, y1, x2, y2, bend, color) => {
  const mx = (x1 + x2) / 2 + bend, my = (y1 + y2) / 2, a = Math.atan2(y2 - my, x2 - mx);
  g.strokeStyle = g.fillStyle = color; g.lineWidth = 9; g.lineCap = "round";
  g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2 - 16 * Math.cos(a), y2 - 16 * Math.sin(a)); g.stroke();
  g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 28 * Math.cos(a - 0.5), y2 - 28 * Math.sin(a - 0.5)); g.lineTo(x2 - 28 * Math.cos(a + 0.5), y2 - 28 * Math.sin(a + 0.5)); g.fill();
};

const items = D.start.items;
/** The thing after the first `k` steps of a way; k may be part way into a step. */
function state(way, k) {
  const out = new Map(), done = new Set(), value = { ...D.start.value }, link = { ...D.start.link }, at = { ...D.start.at };
  const seen = new Set();
  let look = [], count = 0;
  for (let i = 0; i < Math.ceil(k); i++) {
    const s = D[way][i], part = clamp(k - i);
    look = s.look ?? [];
    for (const n of look) seen.add(n);
    for (const n of s.out ?? []) if (!out.has(n)) out.set(n, part);
    for (const n of s.done ?? []) done.add(n);
    Object.assign(value, s.value); Object.assign(link, s.link); Object.assign(at, s.at);
    count += s.count;
  }
  return { out, done, seen, look: new Set(look), value, link, at, count };
}
const label = (s, n) => String(s.value[n] ?? (/^[\d,]+$/.test(n) && D.layout === "spots" ? "" : n));
const colours = (s, n) => (s.done.has(n) ? [GREEN, WHITE] : s.look.has(n) ? [ORANGE, WHITE] : [WHITE, INK]);
/** One item: a card that falls back to a dash once it is ruled out. */
function card(s, n, x, y, w, h, words = label(s, n)) {
  const gone = ease(s.out.get(n) ?? 0), [fill, ink] = colours(s, n);
  if (gone >= 1) { box(x + w * 0.2, y + h / 2 - 3, w * 0.6, 6, 3, PALE); return; }
  g.save(); g.globalAlpha = 1 - gone; g.translate(x + w / 2, y + h / 2 + gone * h); g.scale(1 - gone * 0.4, 1 - gone * 0.4);
  box(-w / 2, -h / 2, w, h, Math.min(20, h / 4), fill, s.look.has(n) || s.done.has(n) ? null : INK, 5);
  text(words, 0, 2, Math.min(h * 0.55, 46), ink, { most: w - 12 });
  g.restore();
}

/** Each draws the thing inside the rectangle and nothing outside it. */
const LAYOUTS = {
  cells(s, x, y, w, h) {
    const cols = Math.min(items.length, Math.ceil(Math.sqrt(items.length * Math.max(1, w / h)))), rows = Math.ceil(items.length / cols);
    const size = Math.min(w / cols, h / rows, 200), left = x + (w - size * cols) / 2, top = y + (h - size * rows) / 2;
    items.forEach((n, i) => card(s, n, left + (i % cols) * size + 4, top + Math.floor(i / cols) * size + 4, size - 8, size - 8));
  },
  rows(s, x, y, w, h) {
    const rh = Math.min(h / items.length, 110), top = y + (h - rh * items.length) / 2, wide = Math.min(w, 640);
    items.forEach((n, i) => card(s, n, x + (w - wide) / 2, top + i * rh + 4, wide, rh - 8));
  },
  chain(s, x, y, w, h) {
    const rh = Math.min(h / items.length, 190), ch = rh * 0.55, cw = Math.min(360, w * 0.5), top = y + (h - rh * items.length) / 2;
    const place = (n) => top + items.indexOf(n) * rh + rh / 2, left = x + (w - cw) / 2;
    for (const [a, b] of Object.entries(s.link)) {
      if (b === null || !items.includes(a) || !items.includes(b)) continue;
      const ya = place(a), yb = place(b), step = items.indexOf(b) - items.indexOf(a), color = s.done.has(a) ? GREEN : PURPLE;
      if (step === 1) arrow(left + cw / 2 - 50, ya + ch / 2, left + cw / 2 - 50, yb - ch / 2, 0, color);
      else if (step === -1) arrow(left + cw / 2 + 50, ya - ch / 2, left + cw / 2 + 50, yb + ch / 2, 0, color);
      else arrow(step > 0 ? left : left + cw, ya, step > 0 ? left : left + cw, yb, step > 0 ? -150 : 150, color);
    }
    items.forEach((n) => card(s, n, left, place(n) - ch / 2, cw, ch));
  },
  spots(s, x, y, w, h) {
    const all = Object.values(s.at).map((v) => String(v).split(",").map(Number));
    const rows = Math.max(...all.map((p) => p[0])) + 1, cols = Math.max(...all.map((p) => p[1])) + 1;
    const size = Math.min(w / cols, h / rows, 190), left = x + (w - size * cols) / 2, top = y + (h - size * rows) / 2;
    const spot = (n) => { const [r, c] = String(s.at[n]).split(",").map(Number); return [left + c * size + size / 2, top + r * size + size / 2]; };
    for (const [a, b] of Object.entries(s.link)) {
      if (b === null || !s.at[a] || !s.at[b]) continue;
      arrow(...spot(a), ...spot(b), 0, PURPLE);
    }
    for (const n of items) { if (!s.at[n]) continue; const [cx, cy] = spot(n); card(s, n, cx - size * 0.45, cy - size * 0.45, size * 0.9, size * 0.9); }
  },
};
/** Numbered locker doors: shut until opened, gone once ruled out, the bag inside the one that is right. */
function lockers(s, x, y, w, h) {
  const cols = Math.min(items.length, Math.ceil(Math.sqrt(items.length * Math.max(1, w / h)))), rows = Math.ceil(items.length / cols);
  const size = Math.min(w / cols, h / rows, 200), left = x + (w - size * cols) / 2, top = y + (h - size * rows) / 2;
  box(left - 14, top - 14, size * cols + 28, size * rows + 28, 14, "#3d4a63");
  items.forEach((n, i) => {
    const cx = left + (i % cols) * size + 3, cy = top + Math.floor(i / cols) * size + 3, d = size - 6, gone = ease(s.out.get(n) ?? 0);
    const found = s.done.has(n), open = found || s.look.has(n) || s.seen.has(n);
    box(cx, cy, d, d, 8, "#28324a");
    if (gone >= 1) return;
    g.save(); g.translate(cx + d / 2, cy + d / 2 + gone * gone * 500); g.rotate(gone * 0.9); g.globalAlpha = 1 - gone;
    box(-d / 2, -d / 2, d, d, 8, found ? GREEN : s.look.has(n) ? ORANGE : "#f2b705", "#8a5a00", 3);
    if (found) { box(-d * 0.28, -d * 0.02, d * 0.56, d * 0.36, 8, "#7c4dff", INK, 3); g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, d * 0.16, Math.PI, 0); g.stroke(); text(label(s, n), 0, -d * 0.27, d * 0.3, WHITE, { most: d - 6 }); }
    else if (open) { box(-d * 0.42, -d * 0.24, d * 0.84, d * 0.48, 6, WHITE); text(label(s, n), 0, 2, d * 0.34, INK, { most: d - 12 }); }
    else { for (let k = 0; k < 3; k++) box(-d * 0.24, -d * 0.3 + k * d * 0.11, d * 0.48, d * 0.04, 2, "#8a5a00"); dot(d * 0.24, d * 0.2, d * 0.07, "#5c3d00"); }
    g.restore();
  });
  return (n) => left + (items.indexOf(n) % cols) * size + size / 2;
}
/** Coaches on a hill, the first at the foot. A hook is an arrow from a coach to the one it holds. */
function train(s, x, y, w, h) {
  const n = items.length, cw = Math.min(210, (w - 20) / n), ch = Math.min(cw * 0.72, h * 0.32), rise = Math.min(h - ch - 190, cw * (n - 1) * 0.42);
  const angle = n > 1 ? -Math.atan2(rise, cw * (n - 1)) : 0, step = Math.hypot(cw, n > 1 ? rise / (n - 1) : 0);
  const sx = x + (w - cw * n) / 2 + cw / 2, sy = y + h - 80;
  const place = (name) => [sx + items.indexOf(name) * cw, sy - (n > 1 ? (items.indexOf(name) * rise) / (n - 1) : 0)];
  const ends = [[sx - cw, sy + (n > 1 ? rise / (n - 1) : 0)], [sx + n * cw, sy - (n > 1 ? (n * rise) / (n - 1) : 0)]];
  g.fillStyle = "#9b8c7d"; g.beginPath(); g.moveTo(...ends[0]); g.lineTo(...ends[1]); g.lineTo(ends[1][0], y + h + 60); g.lineTo(ends[0][0], y + h + 60); g.fill();
  g.strokeStyle = INK; g.lineWidth = 10; g.beginPath(); g.moveTo(...ends[0]); g.lineTo(...ends[1]); g.stroke();
  items.forEach((name, i) => {
    const [px, py] = place(name), [fill] = s.done.has(name) ? [GREEN] : s.look.has(name) ? [ORANGE] : [["#e5484d", "#f2b705", "#3b82f6", "#2f8f7f"][i % 4]];
    g.save(); g.translate(px, py); g.rotate(angle);
    for (const wx of [-0.26, 0.26]) { dot(wx * step, -18, 18, INK); dot(wx * step, -18, 6, PALE); }
    const body = step * 0.84;
    box(-body / 2, -ch - 30, body, ch, 18, fill, INK, 5); box(-body / 2 - 6, -ch - 44, body + 12, 20, 9, INK);
    box(-body * 0.3, -ch - 8, body * 0.6, ch * 0.5, 8, WHITE); text(label(s, name), 0, -ch - 8 + ch * 0.25, ch * 0.34, INK, { most: body * 0.55 });
    g.restore();
  });
  for (const [a, b] of Object.entries(s.link)) {
    if (b === null || !items.includes(a) || !items.includes(b)) continue;
    const [ax, ay] = place(a), [bx, by] = place(b), lift = ch + 70, dir = Math.sign(bx - ax), color = s.done.has(a) ? GREEN : PURPLE;
    arrow(ax + dir * cw * 0.15, ay - lift, bx - dir * cw * 0.2, by - lift, 0, WHITE);
    arrow(ax + dir * cw * 0.15, ay - lift - 4, bx - dir * cw * 0.2, by - lift - 4, 0, color);
  }
  return (name) => place(name)[0];
}
/** Joints in places, a pipe between two that are next to each other; water fills what has been reached. */
function pipes(s, x, y, w, h, t) {
  const rc = Object.fromEntries(items.filter((n) => s.at[n]).map((n) => [n, String(s.at[n]).split(",").map(Number)]));
  const rows = Math.max(...Object.values(rc).map((p) => p[0])) + 1, cols = Math.max(...Object.values(rc).map((p) => p[1])) + 1;
  const size = Math.min(w / cols, (h - 90) / rows, 170), left = x + (w - size * cols) / 2, top = y + 90 + (h - 90 - size * rows) / 2;
  const spot = (n) => [left + rc[n][1] * size + size / 2, top + rc[n][0] * size + size / 2];
  const wet = (n) => s.value[n] !== undefined || s.done.has(n);
  const names = Object.keys(rc);
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
    if (Math.abs(rc[a][0] - rc[b][0]) + Math.abs(rc[a][1] - rc[b][1]) !== 1) continue;
    for (const [wide, color] of [[36, INK], [26, "#c9d1d9"], [14, s.done.has(a) && s.done.has(b) ? GREEN : wet(a) && wet(b) ? "#339af0" : "#8b98a5"]]) { g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.moveTo(...spot(a)); g.lineTo(...spot(b)); g.stroke(); }
  }
  for (const n of names) {
    const [cx, cy] = spot(n), r = size * 0.3;
    dot(cx, cy, r + 5, INK); dot(cx, cy, r, s.done.has(n) ? GREEN : s.look.has(n) ? ORANGE : wet(n) ? "#339af0" : "#e9ecef");
    if (s.value[n] !== undefined) text(String(s.value[n]), cx, cy + 2, r * 1.1, WHITE, { most: r * 1.7 });
  }
  // The valve where the water starts, and the shower at the end of the found way.
  const from = names.find((n) => D.start.value[n] === 0), to = D.fast.at(-1)?.done?.reduce((a, b) => ((finalValue[b] ?? 0) > (finalValue[a] ?? 0) ? b : a));
  if (from) { const [cx, cy] = spot(from); g.strokeStyle = RED; g.lineWidth = 16; g.beginPath(); g.moveTo(cx - size * 0.55, cy - 26); g.lineTo(cx - size * 0.55, cy + 26); g.moveTo(cx - size * 0.55, cy); g.lineTo(cx - size * 0.3, cy); g.stroke(); }
  if (to && rc[to]) {
    const [cx, cy] = spot(to), hx = cx + size * 0.75, hy = cy - size * 0.35;
    g.strokeStyle = INK; g.lineWidth = 18; g.beginPath(); g.moveTo(cx + size * 0.3, cy); g.lineTo(hx, cy); g.lineTo(hx, hy); g.stroke();
    g.fillStyle = "#c9d1d9"; g.beginPath(); g.moveTo(hx - 46, hy + 6); g.lineTo(hx + 46, hy + 6); g.lineTo(hx + 18, hy - 30); g.lineTo(hx - 18, hy - 30); g.fill();
    if (s.done.has(to)) for (let i = 0; i < 18; i++) dot(hx - 40 + (i % 6) * 16, hy + 20 + ((t * 260 + i * 37) % 170), 7, "#339af0");
  }
  return (n) => (rc[n] ? spot(n)[0] : 540);
}
const finalValue = state("fast", D.fast.length).value;
const thing = { lockers, train, pipes }[D.scene] ?? LAYOUTS[D.layout];

function counter(count, x, y, color = INK) {
  box(x, y, 260, 150, 32, WHITE, color, 7);
  text(String(count), x + 130, y + 62, 82, color, { most: 230 });
  text(D.unit, x + 130, y + 120, 30, color, { most: 230, weight: 600 });
}
/** The one who does the job, standing: he walks to what is looked at, points at it, and jumps once it is done. */
function hero(x, y, mood, t, reach) {
  const jump = mood === "won" ? Math.abs(Math.sin(t * 7)) * 46 : 0, breathe = Math.sin(t * 3) * 3;
  g.save(); g.translate(x, y - jump); g.scale(0.74, 0.74);
  g.fillStyle = "#00000022"; g.beginPath(); g.ellipse(0, 300 + jump, 105, 22, 0, 0, 7); g.fill();
  box(-52, 140, 44, 140, 20, "#33415c"); box(8, 140, 44, 140, 20, "#33415c");
  box(-64, 262, 62, 34, 16, INK); box(2, 262, 62, 34, 16, INK);
  box(-82, -5 + breathe, 164, 165, 52, PURPLE); box(-48, 82, 96, 48, 18, "#6a3be0"); text("CODE.", 0, 45, 32, WHITE);
  g.strokeStyle = PURPLE; g.lineWidth = 38; g.lineCap = "round";
  const hands = mood === "won" ? [[-135, -90], [135, -90]] : reach ? [[-112, 130], [reach * 140, -75]] : [[-112, 130], [112, 130]];
  for (const [i, [hx, hy]] of hands.entries()) { g.beginPath(); g.moveTo(i ? 66 : -66, 30); g.lineTo(hx, hy); g.stroke(); dot(hx, hy, 22, SKIN); }
  dot(0, -78 + breathe, 80, SKIN);
  g.translate(0, breathe);
  g.fillStyle = "#1d1626"; g.beginPath(); g.arc(0, -90, 84, Math.PI * 1.02, Math.PI * 1.98); g.quadraticCurveTo(20, -128, -82, -94); g.fill();
  g.strokeStyle = INK; g.lineWidth = 7;
  const blink = t % 3.4 > 3.25;
  for (const e of [-32, 32]) { g.beginPath(); g.arc(e, -76, 23, 0, 7); g.stroke(); dot(e, -76, blink ? 2 : 8, INK); }
  g.beginPath(); g.moveTo(-9, -76); g.lineTo(9, -76); g.stroke();
  g.beginPath();
  if (mood === "worried") { g.arc(0, -20, 22, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); dot(60, -130 + (t * 60) % 40, 11, "#4dabf7"); }
  else if (mood === "won") { g.fillStyle = INK; g.arc(0, -46, 30, 0, Math.PI); g.fill(); }
  else { g.arc(0, -46, 30, 0.2, Math.PI - 0.2); g.stroke(); }
  g.restore();
}

const tree = (x, y, r) => { box(x - 12, y - 10, 24, 120, 8, "#8a5a32"); for (const [dx, dy, k] of [[0, -50, 1], [-r * 0.6, -10, 0.75], [r * 0.6, -10, 0.75]]) dot(x + dx, y + dy, r * k, "#3fa35b"); };
const bus = (x, y) => {
  box(x, y, 250, 110, 26, "#e5484d", INK, 5);
  for (let i = 0; i < 4; i++) box(x + 18 + i * 56, y + 18, 44, 38, 8, "#cfeaff", INK, 4);
  for (const wx of [55, 195]) { dot(x + wx, y + 112, 25, INK); dot(x + wx, y + 112, 9, PALE); }
};
/** Behind everything: the place the story happens in. `p` is how far the film is, 0..1. */
const PLACES = {
  cards() { g.fillStyle = BACK; g.fillRect(0, 0, 1080, 1920); },
  lockers(t, p, won) {
    g.fillStyle = "#f3e6c8"; g.fillRect(0, 0, 1080, 1230);
    g.fillStyle = "#2f8f7f"; g.fillRect(0, 1230, 1080, 130);
    g.fillStyle = "#e0b679"; g.fillRect(0, 1360, 1080, 560);
    g.strokeStyle = "#c99a5b"; g.lineWidth = 4; for (let x = -300; x < 1400; x += 150) { g.beginPath(); g.moveTo(540 + (x - 540) * 0.45, 1360); g.lineTo(x, 1920); g.stroke(); }
    // The window with the bus that is about to leave: it creeps off while he searches, and waits once the bag is found.
    g.save(); g.beginPath(); g.roundRect(560, 1215, 470, 190, 18); g.clip();
    g.fillStyle = "#bfe3f7"; g.fillRect(560, 1215, 470, 190); g.fillStyle = "#777"; g.fillRect(560, 1365, 470, 40);
    bus(580 + (won ? 60 : p * 230) + Math.sin(t * 30) * 1.5, 1245); g.restore();
    box(560, 1215, 470, 190, 18, null, "#8a5a32", 12);
    dot(110, 370, 58, WHITE); g.strokeStyle = INK; g.lineWidth = 7; g.beginPath(); g.arc(110, 370, 58, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(110, 370); g.lineTo(110, 332); g.moveTo(110, 370); g.lineTo(110 + 45 * Math.sin(t * 1.6), 370 - 45 * Math.cos(t * 1.6)); g.stroke();
  },
  train(t) {
    g.fillStyle = "#bfe3f7"; g.fillRect(0, 0, 1080, 1920);
    for (let i = 0; i < 3; i++) { const x = ((i * 430 + t * 14) % 1300) - 110; for (const [dx, r] of [[0, 44], [48, 60], [104, 40]]) dot(x + dx, 420 + i * 46, r, "#ffffffdd"); }
    g.fillStyle = "#8ccf7e"; g.beginPath(); g.moveTo(0, 1010); g.quadraticCurveTo(300, 780, 640, 980); g.quadraticCurveTo(880, 860, 1080, 940); g.lineTo(1080, 1920); g.lineTo(0, 1920); g.fill();
    box(110, 850, 210, 130, 8, "#fff3df", INK, 5); g.fillStyle = "#d9643a"; g.beginPath(); g.moveTo(85, 860); g.lineTo(215, 760); g.lineTo(345, 860); g.fill(); box(190, 900, 50, 80, 6, "#2f8f7f");
    tree(960, 870, 74); tree(60, 940, 52);
    g.fillStyle = "#d9a466"; g.fillRect(0, 1360, 1080, 560);
  },
  pipes() {
    g.fillStyle = "#d6eef2"; g.fillRect(0, 0, 1080, 1360);
    g.strokeStyle = "#ffffff"; g.lineWidth = 6; for (let x = 0; x <= 1080; x += 135) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 1360); g.stroke(); } for (let y = 0; y <= 1360; y += 135) { g.beginPath(); g.moveTo(0, y); g.lineTo(1080, y); g.stroke(); }
    g.fillStyle = "#b9a08a"; g.fillRect(0, 1360, 1080, 560);
  },
};

function code(u) {
  const { lines, light, note } = D.code, lh = Math.min(100, 520 / lines.length), h = lines.length * lh + 160, y = 330 + (730 - h) / 2;
  box(50, y, 980, h, 40, INK);
  text(D.name || note, 540, y + 62, 46, "#b9a8ff", { most: 900 });
  const lit = light[Math.min(light.length - 1, Math.floor(clamp(u) * light.length))];
  lines.forEach((l, i) => {
    const cy = y + 130 + i * lh;
    if (i === lit) box(74, cy - lh * 0.42, 932, lh * 0.84, 16, PURPLE);
    text(l, 100, cy, 40, WHITE, { align: "left", most: 880, weight: 600, family: "ui-monospace,Menlo,monospace" });
  });
  if (D.name) text(note, 540, y + h + 70, 40, INK, { most: 940, weight: 600 });
}

/** The last shot that has begun. */
const shotAt = (t) => { let i = 0; while (i + 1 < D.shots.length && D.shots[i + 1].t0 <= t) i++; return i; };

window.DUR = D.dur;
window.EV = D.shots.map((s) => ({ type: "line", id: s.line, t: s.t0 }));
window.render = (t) => {
  const i = shotAt(t), shot = D.shots[i], u = clamp((t - shot.t0) / (shot.t1 - shot.t0));
  const way = shot.way === "done" || shot.way === "code" || shot.way === "both" ? "fast" : shot.way;
  const k = shot.way === "plain" || shot.way === "fast" ? shot.from + (shot.to - shot.from) * clamp(u / 0.85) : D.fast.length;
  const found = way === "fast" && k >= D.fast.length;
  g.setTransform(1, 0, 0, 1, 0, 0);
  PLACES[D.scene](t, t / D.dur, found && shot.way !== "code");
  const head = D.shots.slice(0, i + 1).reverse().find((s) => s.head)?.head ?? "";
  box(30, 62, 1020, 136, 36, "#ffffffe6"); text(head, 540, 130, 76);
  box(60, 210, 960, 12, 6, "#00000018"); box(60, 210, Math.max(12, (960 * t) / D.dur), 12, 6, PURPLE);
  if (shot.named && D.name) { g.font = font(40); const w = Math.min(900, g.measureText(D.name).width) + 60; box(540 - w / 2, 236, w, 74, 37, PURPLE); text(D.name, 540, 274, 40, WHITE, { most: 880 }); }
  if (shot.way === "code") {
    code(u);
    hero(170, 1300, "glad", t, 1);
  } else if (shot.way === "both") {
    // The same data, both ways at the same speed: the fast one is over long before the plain one.
    const steps = Math.max(D.fast.length, D.plain.length), n = clamp(u / 0.85) * steps;
    for (const [w, y, name, color] of [["plain", 340, "slow way", RED], ["fast", 940, "fast way", GREEN]]) {
      const s = state(w, Math.min(n, D[w].length));
      box(30, y, 1020, 570, 40, "#ffffffcc");
      thing(s, 60, y + 30, 700, 510, t);
      counter(s.count, 780, y + 230, color);
      text(name, 910, y + 190, 40, color);
    }
  } else {
    const s = state(way, k);
    const where = thing(s, 60, 440, 960, 720, t);
    counter(s.count, 790, 330, way === "plain" ? RED : INK);
    // He stands under what is being looked at, walking there from where the last step was.
    const at = (j) => { const look = D[way][Math.max(0, j - 1)]?.look?.[0]; return look !== undefined && items.includes(look) ? clamp(where(look), 150, 500) : 220; };
    const whole = Math.floor(k), x = at(whole) + (at(Math.ceil(k)) - at(whole)) * ease(k - whole);
    hero(x, 1300, way === "plain" ? "worried" : found ? "won" : "glad", t, k > 0 && !found ? 1 : 0);
  }
  drawCaption(t);
};
window.render(0);
window.READY = true;
