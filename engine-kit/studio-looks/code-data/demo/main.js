// The sample film: "Binary search" (one name in a million in twenty steps). One example among many: learn the technique
// (picture first, real code with the running line lit and a plain note, steps from trace(), one expert badge, moves on
// spoken words), never its story, shots or timings.
import { createBoard, C } from "./draw.js";
import { trace } from "./code.js";
import { cue } from "./cue.js";

const canvas = document.getElementById("c");
canvas.width = innerWidth; canvas.height = innerHeight;
const ctx = canvas.getContext("2d");
const voice = await fetch("words.json").then((r) => r.json());
await document.fonts.ready;

const B = createBoard(ctx, { lang: "en" }), L = B.L, W = canvas.width, H = canvas.height;
const at = (line, word, nth = 1) => cue(voice.words, line, voice.starts[line], word, nth);
const on = (t, t0, d = 0.3) => { const u = Math.max(0, Math.min(1, (t - t0) / d)); return u * u * (3 - 2 * u); };

const LINES = {
  n01: "Find one name in a phone book of a million names. How many tries?",
  n02: "Checking one by one could take a million tries.",
  n03: "Binary search opens the middle, and throws away half.",
  n04: "Too high? Keep the left half. Too low? Keep the right.",
  n05: "Every step halves the list, so a million names take just twenty steps.",
  n06: "Double the list, and it costs only one more step.",
};
const HEAD = { n01: "One name in a million", n02: "One by one", n03: "Open the middle", n04: "Too high or too low", n05: "Halve, halve, halve", n06: "Double it: +1 step" };
const IDS = Object.keys(LINES), DUR = 32.78;
const starts = IDS.map((id) => voice.starts[id]), ends = [...starts.slice(1), DUR];

const T = {
  million: at("n01", "million"), names: at("n01", "names"), tries: at("n01", "tries"),
  checking: at("n02", "one"), aMillion: at("n02", "million"),
  middle: at("n03", "middle"), half: at("n03", "throws"),
  high: at("n04", "high"), left: at("n04", "left"), low: at("n04", "low"), right: at("n04", "right"),
  halves: at("n05", "halves"), twenty: at("n05", "twenty"),
  double: at("n06", "Double"), list: at("n06", "list"), one: at("n06", "one"), step: at("n06", "step"),
};

// The picture: a sorted list. The code: real Python. The steps: what that search really does, from trace().
const NAMES = ["Anand", "Bala", "Chitra", "Deepa", "Ezhil", "Farah", "Gopi", "Hari", "Indu", "Jaya", "Kavin", "Lakshmi", "Meena", "Nila", "Priya", "Ravi"];
const TARGET = "Kavin";
const CODE = [
  "def find(names, target):",
  "    lo, hi = 0, len(names) - 1",
  "    while lo <= hi:",
  "        mid = (lo + hi) // 2",
  "        if names[mid] == target: return mid",
  "        if names[mid] < target: lo = mid + 1",
  "        else: hi = mid - 1",
];
// One fixed plain-English note per code line: lit with its line, never changing, so always readable.
const NOTES = ["", "start with the whole list", "until nothing is left", "open the middle", "is it the one? stop", "too low: keep the right", "too high: keep the left"];
function find(rec, names, target) { // the same search as CODE, in JavaScript
  let lo = 0, hi = names.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    rec({ lo, hi, mid });
    if (names[mid] === target) return mid;
    if (names[mid] < target) lo = mid + 1; else hi = mid - 1;
  }
  return -1;
}
const { steps: STEPS, result: FOUND } = trace(find, NAMES, TARGET);
// When each step is picked and when its verdict lands: on the words that say it.
const PICK = [T.middle, T.high - 0.25, T.low - 0.25, T.right + 0.7];
const VERDICT = [T.half, T.left, T.right, T.right + 0.7];
const verdict = (k) => { const s = STEPS[k], n = NAMES[s.mid]; return n === TARGET ? "eq" : n < TARGET ? "low" : "high"; };
// A row leaves when the step that ruled it out lands.
const GONE = NAMES.map((_, i) => { for (let k = 0; k < STEPS.length - 1; k++) { const a = STEPS[k], b = STEPS[k + 1]; if (i >= a.lo && i <= a.hi && (i < b.lo || i > b.hi)) return VERDICT[k]; } return Infinity; });
const stepAt = (t) => { let k = -1; for (let j = 0; j < STEPS.length; j++) if (t >= PICK[j]) k = j; return k; };

// Layout, tall or wide.
const tall = L.tall;
const LIST = tall ? { x: L.safe.left + 10, y: L.top, w: 380, rowH: 52 } : { x: L.safe.left, y: L.top, w: 340, rowH: Math.floor((L.floor - L.top) / 16) };
// Tall: list left, values right, code across the bottom. Wide: list left, code across the top, values and steps under it.
const CODEBOX = tall ? { x: L.safe.left, y: LIST.y + 16 * LIST.rowH + 30, w: L.safe.w, h: L.floor - LIST.y - 16 * LIST.rowH - 30 } : { x: L.safe.left + 560, y: L.top, w: L.safe.w - 560, h: 420 };
const SIDE = tall ? { x: L.safe.left + 610, y: L.top, w: L.safe.w - 610, h: 330 } : { x: CODEBOX.x, y: CODEBOX.y + CODEBOX.h + 30, w: 520, h: L.floor - CODEBOX.y - CODEBOX.h - 30 };
const STEPBAR = tall ? { x: SIDE.x, y: SIDE.y + SIDE.h + 50, w: SIDE.w } : { x: SIDE.x + SIDE.w + 40, y: SIDE.y + SIDE.h / 2 - 20, w: CODEBOX.w - SIDE.w - 40 };

function phoneBook(t, a) {
  const top = L.top, bottom = L.floor - 40, cols = tall ? 4 : 7, cw = (L.safe.w - 80) / cols, drift = t * 26;
  ctx.save(); ctx.globalAlpha = a; ctx.beginPath(); ctx.rect(L.safe.left, top, L.safe.w, bottom - top); ctx.clip();
  for (let c = 0; c < cols; c++) for (let k = 0; k < 70; k++) {
    const y = top + ((((k * 26 - drift - c * 13) % 1820) + 1820) % 1820), len = 0.45 + 0.45 * (((k * 7 + c * 13) % 10) / 10);
    if (y > bottom + 20) continue;
    ctx.fillStyle = `rgba(207,198,245,${0.12 + 0.1 * (((k + c) % 3) / 3)})`;
    ctx.fillRect(L.safe.left + 40 + c * cw, y, cw * 0.62 * len, 8); ctx.fillRect(L.safe.left + 40 + c * cw + cw * 0.7, y, cw * 0.18, 8);
  }
  const fade = ctx.createLinearGradient(0, top, 0, bottom); fade.addColorStop(0, C.bg1); fade.addColorStop(0.2, "rgba(20,17,32,0)"); fade.addColorStop(0.8, "rgba(20,17,32,0)"); fade.addColorStop(1, C.bg1);
  ctx.fillStyle = fade; ctx.fillRect(L.safe.left, top, L.safe.w, bottom - top); ctx.restore();
  const cy = (top + bottom) / 2 - 40, m = on(t, T.million - 0.4, 0.3);
  B.panel(W / 2 - Math.min(400, L.safe.w / 2), cy - 140, Math.min(800, L.safe.w), 250, m, 26);
  B.icon("user", W / 2, cy - 210, 70, C.lemon, m);
  B.bigNumber(1e6 * on(t, T.million, 0.66), "names in the book", { x: 0, y: cy - 30, w: W }, m);
  const q = on(t, T.names, 0.3);
  B.text("How many tries?", W / 2, cy + (tall ? 250 : 190), { size: L.head * (1.4 - 0.4 * q), family: B.F.head, align: "center", baseline: "middle", alpha: q, shadow: true, id: "question" });
}

function render(t) {
  let i = 0; while (i < IDS.length - 1 && t >= ends[i]) i++;
  const id = IDS[i], out = 1 - on(t, ends[i] - 0.25, 0.25), a = on(t, starts[i] - 0.05, 0.3) * out;
  B.frame();

  if (i === 0) phoneBook(t, out);
  if (i === 1) {
    const keep = on(t, starts[1], 0.3) * out, checked = Math.max(0, Math.min(10, Math.floor((t - T.checking) / 0.16) + 1));
    B.list(NAMES, { active: t > T.checking && checked < 10 ? checked - 1 : -1, crossed: (k) => (k < 10 ? on(t, T.checking + k * 0.16, 0.12) : 0) }, LIST, keep);
    const n = t < T.aMillion ? checked : 10 + (1e6 - 10) * on(t, T.aMillion, 0.9);
    B.panel(SIDE.x, SIDE.y, SIDE.w, 220, keep);
    B.text("tries", SIDE.x + 24, SIDE.y + 48, { size: L.body * 0.75, weight: 600, color: C.dim, alpha: keep, id: "tries-title" });
    B.text(Math.round(n).toLocaleString("en-US"), SIDE.x + 24, SIDE.y + 140, { size: L.head * 1.05, family: B.F.head, color: C.coral, alpha: keep, maxWidth: SIDE.w - 48, id: "tries", pass: true });
  }
  if (i === 2 || i === 3) {
    const keep = (i === 2 ? on(t, starts[2], 0.3) : 1) * (i === 3 ? out : 1), k = stepAt(t), s = STEPS[Math.max(0, k)];
    const after = k >= 0 && t >= VERDICT[k], v = k >= 0 ? verdict(k) : "";
    const next = after && k + 1 < STEPS.length ? STEPS[k + 1] : s;
    const lo = k < 0 ? 0 : next.lo, hi = k < 0 ? NAMES.length - 1 : next.hi;
    B.list(NAMES, { active: k >= 0 && v !== "eq" ? s.mid : -1, found: k === STEPS.length - 1 ? FOUND : -1, gone: (r) => on(t, GONE[r], 0.45), tags: [{ name: "lo", row: lo }, ...(k >= 0 ? [{ name: "mid", row: s.mid }] : []), { name: "hi", row: hi }] }, LIST, keep);
    B.vars({ lo, hi, ...(k >= 0 && { mid: s.mid }) }, SIDE, keep, `looking for  ${TARGET}`);
    B.steps(k + 1, 5, STEPBAR, keep, k === STEPS.length - 1 ? C.mint : C.lemon);
    // The running line follows the step itself.
    const line = k < 0 ? 1 : v === "eq" ? 4 : !after ? 3 : v === "low" ? 5 : 6;
    const hl = v === "eq" ? C.mint : after && v === "high" ? C.coral : C.lemon;
    B.codePanel(CODE, "python", line, NOTES, CODEBOX, keep * on(t, starts[2] + 0.4, 0.4), hl, { typed: (t - starts[2] - 0.4) / 1.3 });
  }
  if (i === 4) {
    const k = Math.max(0, Math.min(20, Math.floor((t - T.halves) / ((T.twenty - T.halves) / 20)) + 1)), n = k >= 20 ? 1 : Math.ceil(1e6 / 2 ** k);
    const cy = L.top + (tall ? 420 : 260), done = k >= 20;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = "rgba(207,198,245,.12)"; ctx.fillRect(L.safe.left + 60, cy - 220, L.safe.w - 120, 26);
    ctx.fillStyle = C.lemon; ctx.shadowColor = C.lemon; ctx.shadowBlur = 16; ctx.fillRect(L.safe.left + 60, cy - 220, Math.max(3, ((L.safe.w - 120) * n) / 1e6), 26); ctx.restore();
    B.bigNumber(n, "left to search", { x: 0, y: cy, w: W }, a, done ? C.mint : C.lemon);
    B.steps(k, 20, { x: L.safe.left, y: cy + (tall ? 280 : 210), w: L.safe.w }, a, done ? C.mint : C.lemon);
    const st = on(t, T.twenty, 0.3);
    B.text("20 steps", W / 2, cy + (tall ? 480 : 340), { size: L.head * 1.35 * (1.3 - 0.3 * st), family: B.F.head, color: C.mint, align: "center", baseline: "middle", alpha: st * out, shadow: true, id: "twenty" });
  }
  if (i === 5) {
    const RH = tall ? 210 : 150;
    const rows = [{ label: "1 thousand names", value: 10 }, { label: "1 million names", value: 20 }, { label: "2 million names", value: 20, plus: 1 }, { label: "1 billion names", value: 30 }];
    const grow = (r) => (r < 2 ? on(t, starts[5] + 0.1 * r, 0.7) : r === 2 ? on(t, T.list, 0.7) + on(t, T.one, 0.4) : on(t, T.one + 0.4, 0.7));
    B.icon("database", L.safe.left + 34, L.top + 10, 50, C.lav, a);
    B.text("Steps to find one name", L.safe.left + 80, L.top + 22, { size: L.body * 1.1, weight: 700, color: C.dim, alpha: a, id: "chart-title" });
    B.bars(rows, { x: L.safe.left + 10, y: L.top + 110, w: L.safe.w - 20, rowH: RH }, grow, out, 30);
    if (on(t, T.one, 0.4) > 0) B.pill("+1 step", L.safe.left + 10 + ((L.safe.w - 20 - L.body * 3.2) * 21) / 30 + 110, L.top + 110 + 2 * RH + RH * 0.34, C.mint, L.body * 0.8, on(t, T.one, 0.4) * out);
    // The film's one expert note.
    B.badge("20 steps for a million = log₂ n", { x: L.safe.left, y: L.floor - 70, w: L.safe.w }, on(t, starts[5] + 0.8, 0.4) * out);
  }

  B.headline(HEAD[id], a);
  B.caption(LINES[id], on(t, starts[i], 0.2) * out);
}

window.DUR = DUR;
window.render = render;
window.TEXTS = (t) => { render(t); return B.texts(); };
window.EV = [
  { t: T.million, type: "click" }, { t: T.tries, type: "pop" }, { t: T.checking, type: "click" }, { t: T.aMillion, type: "whoosh" },
  ...PICK.map((p) => ({ t: p, type: "pop" })), ...VERDICT.slice(0, 3).map((p) => ({ t: p, type: "whoosh" })), { t: VERDICT[3], type: "ding" },
  { t: T.halves, type: "click" }, { t: T.twenty, type: "thump" }, { t: T.list, type: "pop" }, { t: T.one, type: "ding" },
];
window.READY = true;
