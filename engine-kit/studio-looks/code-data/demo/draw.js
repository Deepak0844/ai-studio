// Code & Data: drawing on a 2D canvas. Every text goes through one helper so window.TEXTS knows where it is.
// Use: const B = createBoard(ctx, { lang }); per frame B.frame(), the panels, B.headline / B.caption, and
// window.TEXTS = (t) => { render(t); return B.texts(); }.
import { fitText, layoutTags, niceScale, tokenize } from "./code.js";

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export const C = {
  bg0: "#2B2444", bg1: "#141120", lav: "#CFC6F5", dim: "#7D7499", lemon: "#F7E35A", coral: "#FF7A6B", mint: "#6EE7B7", sky: "#7CC7FF",
  kw: "#F59AD3", num: "#FFB86B", str: "#9EE6A8", fn: "#F7E35A", comment: "#7D7499", panel: "rgba(14,11,26,.78)", white: "#FFFFFF",
  series: ["#F7E35A", "#7CC7FF", "#FF7A6B", "#6EE7B7", "#F59AD3", "#FFB86B"],
};
const KIND = { kw: C.kw, num: C.num, str: C.str, fn: C.fn, comment: C.comment, name: C.lav, punct: C.dim, space: C.lav };

function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The frame's safe area and type sizes, tall or wide. */
export function layout(W, H) {
  const tall = H > W;
  const safe = tall ? { left: 50, right: W - 50, top: 110, bottom: H - 110 } : { left: 80, right: W - 80, top: 50, bottom: H - 50 };
  safe.w = safe.right - safe.left;
  const capSize = tall ? 46 : 42, capLh = tall ? 58 : 50, capTop = safe.bottom - 2 * capLh - 10;
  return { tall, safe, head: tall ? 66 : 56, body: tall ? 34 : 30, code: tall ? 27 : 25, capSize, capLh, capTop, top: safe.top + (tall ? 130 : 100), floor: capTop - 40 };
}

export function createBoard(ctx, { lang = "en" } = {}) {
  const W = ctx.canvas.width, H = ctx.canvas.height, L = layout(W, H);
  const tamil = lang === "ta" ? ', "Noto Sans Tamil"' : "";
  const F = { head: `Fraunces${tamil}, Georgia, serif`, sans: `Inter${tamil}, "Helvetica Neue", Arial, sans-serif`, mono: `"JetBrains Mono", Menlo, Consolas, monospace` };
  let TXT = [];

  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = grainCanvas.height = 180;
  const g = grainCanvas.getContext("2d"), img = g.createImageData(180, 180), rnd = mulberry(42);
  for (let i = 0; i < img.data.length; i += 4) { const v = rnd() < 0.5 ? 0 : 255; img.data.set([v, v, v, rnd() * 14], i); }
  g.putImageData(img, 0, 0);
  const grain = ctx.createPattern(grainCanvas, "repeat");

  const measure = (str, size, weight, family) => { ctx.save(); ctx.font = `${weight} ${size}px ${family}`; const w = ctx.measureText(str).width; ctx.restore(); return w; };

  /** Text, shrunk to maxWidth, recorded for readcheck (pass: true for text that is heard, not read). Returns its width. */
  function text(str, x, y, o = {}) {
    const { size = L.body, weight = 700, family = F.sans, color = C.white, align = "left", baseline = "alphabetic", alpha = 1, shadow = false, maxWidth = Infinity, id, pass = false } = o;
    if (alpha <= 0.01 || str === "" || str == null) return 0;
    str = String(str);
    const s = fitText((tx, sz) => measure(tx, sz, weight, family), str, size, maxWidth);
    ctx.save(); ctx.font = `${weight} ${s}px ${family}`;
    const w = ctx.measureText(str).width;
    ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = s * 0.22; }
    ctx.fillText(str, x, y); ctx.restore();
    const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    const y0 = baseline === "middle" ? y - s * 0.55 : baseline === "top" ? y : y - s * 0.85;
    let key = id ?? str, n = 1;
    while (TXT.some((t) => t.id === key)) key = `${id ?? str}#${++n}`;
    TXT.push({ id: key, text: str, x0, y0, x1: x0 + w, y1: y0 + s * 1.1, ...(pass && { pass: true }) });
    return w;
  }

  function panel(x, y, w, h, a = 1, r = 18) {
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.panel; ctx.strokeStyle = "rgba(207,198,245,.2)"; ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.shadowColor = "transparent"; ctx.stroke(); ctx.restore();
  }
  /** A soft glow round a box: k = 0..1. */
  function glow(x, y, w, h, color, k = 1) {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = 0.9 * k; ctx.shadowColor = color; ctx.shadowBlur = 28 * k; ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); ctx.restore();
  }

  /** Starts a frame: the violet board, its dot grid and grain. */
  function frame() {
    TXT = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = ctx.createRadialGradient(W * 0.3, H * 0.2, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    bg.addColorStop(0, C.bg0); bg.addColorStop(1, C.bg1); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(207,198,245,.07)";
    for (let x = 30; x < W; x += 60) for (let y = 30; y < H; y += 60) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill(); }
    ctx.fillStyle = grain; ctx.fillRect(0, 0, W, H);
  }

  /**
   * A code panel: lines of real code with syntax colours; the running line glows. note is either one plain-English line
   * under the code (a string), or one short note per code line (an array, "" for none), set beside the code and lit
   * with its line. Per-line notes never change, so they stay readable however fast the steps go: prefer them.
   * box = { x, y, w, h }. hl is the glow colour (lemon = running, coral = wrong way, mint = done). Returns the line height.
   * o.typed (0..1) types the code in, letter by letter, with a cursor. o.was = { lineIndex: "old text" } with
   * o.swap (0..1) shows a changed line: the old text struck out in coral, then the new one in its place.
   */
  function codePanel(lines, codeLang, active, note, box, a = 1, hl = C.lemon, o = {}) {
    if (a <= 0) return 0;
    // Shrink the code to fit the widest line, so no line runs out of the panel. Notes go beside the code, or under each
    // line when the panel is tall enough and that lets the code be bigger (tall frames).
    const side = Array.isArray(note) ? note : null, nSize = L.body * 0.8, cwL = measure("M", L.code, 500, F.mono);
    // The note column takes at most 45% of the panel; a longer note (often Tamil) shrinks to fit it.
    const notesW = side ? Math.min(box.w * 0.45, Math.max(0, ...side.map((n) => (n ? measure(n, nSize, 600, F.sans) : 0))) + 40) : 0;
    const longest = Math.max(...lines.map((l) => l.length));
    const sizeBeside = L.code * Math.min(1.3, (box.w - 48 - notesW) / (longest * cwL)), sizeAlone = L.code * Math.min(1.3, (box.w - 48) / (longest * cwL));
    const noteRows = side ? side.filter(Boolean).length : 0, nh = nSize * 1.35;
    const sizeUnder = Math.min(sizeAlone, (box.h - 60 - noteRows * nh) / (lines.length * 1.5)), under = side && sizeUnder > sizeBeside * 1.1;
    const size = under ? sizeUnder : sizeBeside, lh = under ? size * 1.5 : Math.max(size * 1.6, L.code * 1.45), cw = measure("M", size, 500, F.mono);
    panel(box.x, box.y, box.w, box.h, a);
    // Three dots, like an editor window.
    [C.coral, C.lemon, C.mint].forEach((c, i) => { ctx.save(); ctx.globalAlpha = a * 0.8; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(box.x + 24 + i * 20, box.y + 22, 6, 0, TAU); ctx.fill(); ctx.restore(); });
    let y = box.y + 52, before = 0;
    const total = lines.reduce((n, l) => n + l.length, 0), shown = o.typed == null ? Infinity : Math.floor(clamp(o.typed) * total);
    lines.forEach((src, k) => {
      const ly = y, extra = under && side[k] ? nh : 0, top = ly - lh * 0.5, h = lh + extra;
      if (k === active) {
        ctx.save(); ctx.globalAlpha = a * 0.2; ctx.fillStyle = hl; ctx.fillRect(box.x + 8, top, box.w - 16, h); ctx.globalAlpha = a; ctx.fillRect(box.x + 8, top, 6, h); ctx.restore();
        glow(box.x + 8, top, box.w - 16, h, hl, a);
      }
      const old = o.was?.[k], swap = old == null ? 1 : clamp(o.swap ?? 0);
      if (old != null && swap < 1 && shown > before) {
        const ow = old.length * cw, x0 = box.x + 28;
        text(old, x0, ly, { size, weight: 500, family: F.mono, color: C.coral, baseline: "middle", alpha: a * (1 - swap), id: `was${k}` });
        ctx.save(); ctx.globalAlpha = a * (1 - swap); ctx.strokeStyle = C.coral; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x0 + ow * clamp(swap * 4 + 0.6), ly); ctx.stroke(); ctx.restore();
      }
      if (old != null && swap > 0 && swap < 1) glow(box.x + 8, top, box.w - 16, h, C.mint, Math.sin(swap * Math.PI));
      let col = 0;
      for (const tk of tokenize(src, codeLang)) {
        const v = Math.max(0, Math.min(tk.text.length, shown - before - col));
        // A token half typed is passed by the reading check: it is read once it is whole.
        if (tk.kind !== "space" && v > 0) text(tk.text.slice(0, v), box.x + 28 + col * cw, ly, { size, weight: 500, family: F.mono, color: KIND[tk.kind], baseline: "middle", alpha: a * swap * (k === active || active < 0 ? 1 : 0.55), id: `code${k}:${col}`, pass: v < tk.text.length });
        col += tk.text.length;
      }
      if (shown < total && shown >= before && shown < before + src.length) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.lemon; ctx.fillRect(box.x + 28 + (shown - before) * cw, ly - size * 0.6, cw * 0.55, size * 1.2); ctx.restore(); }
      before += src.length;
      const nOpt = { size: nSize, weight: 600, color: k === active ? hl : C.dim, baseline: "middle", alpha: a * (k === active ? 1 : 0.75), id: `note${k}` };
      const typedOut = shown >= before; // before is now this line's end: its note shows once the line is typed
      const indent = (src.length - src.trimStart().length) * cw;
      if (side?.[k] && under && typedOut) text(`↳ ${side[k]}`, box.x + 28 + indent, ly + lh * 0.5 + nh * 0.4, { ...nOpt, maxWidth: box.w - 56 - indent });
      else if (side?.[k] && typedOut) text(side[k], box.x + box.w - 24, ly, { ...nOpt, align: "right", maxWidth: notesW - 40 });
      y += lh + extra;
    });
    if (note && !side) {
      const ny = box.y + box.h - 34;
      ctx.save(); ctx.globalAlpha = a * 0.35; ctx.strokeStyle = C.dim; ctx.beginPath(); ctx.moveTo(box.x + 20, ny - 30); ctx.lineTo(box.x + box.w - 20, ny - 30); ctx.stroke(); ctx.restore();
      // One note line that changes with each step must stay up long enough to read (about 1.5 s + 1 s per 15 letters).
      text(`▸ ${note}`, box.x + 28, ny, { size: L.body * 0.85, weight: 600, color: hl, baseline: "middle", alpha: a, maxWidth: box.w - 56, id: "note" });
    }
    return lh;
  }

  /**
   * A list of items as rows (an array, a queue, names). state: { active, found, gone: (i) => 0..1, crossed: (i) => 0..1,
   * tags: [{ name, row }] }. box = { x, y, w, rowH }. The tags sit to the right of the rows.
   */
  function list(items, state, box, a = 1) {
    if (a <= 0) return;
    const { active = -1, found = -1, gone = () => 0, crossed = () => 0, tags = [] } = state, rh = box.rowH;
    items.forEach((name, k) => {
      const y = box.y + k * rh + rh / 2, out = gone(k), al = a * (1 - 0.78 * out), dx = -30 * out;
      const on = k === active && out < 0.5, isFound = k === found;
      const fill = isFound ? C.mint : on ? C.lemon : "rgba(207,198,245,.07)", ink = isFound || on ? C.bg1 : C.lav;
      ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(box.x + dx, y - rh / 2 + 4, box.w, rh - 8, 10); ctx.fill(); ctx.restore();
      if (on || isFound) glow(box.x + dx, y - rh / 2 + 4, box.w, rh - 8, fill, a);
      text(String(k).padStart(2, "0"), box.x + dx + 16, y, { size: rh * 0.4, weight: 600, family: F.mono, color: ink === C.bg1 ? C.bg1 : C.dim, baseline: "middle", alpha: al, id: `idx${k}` });
      text(name, box.x + dx + rh * 1.45, y + 1, { size: rh * 0.58, weight: 600, family: F.head, color: ink, baseline: "middle", alpha: al, maxWidth: box.w - rh * 2.4, id: `item${k}` });
      const c = crossed(k); if (c > 0) text("✗", box.x + box.w - 30, y, { size: rh * 0.55, color: C.coral, align: "center", baseline: "middle", alpha: c * a, id: `x${k}` });
    });
    const widths = { lo: 58, mid: 80, hi: 58 };
    for (const tg of layoutTags(tags, widths, 6)) {
      const y = box.y + tg.row * rh + rh / 2;
      pill(tg.name, box.x + box.w + 14 + tg.dx, y, tg.name === "mid" ? C.lemon : C.lav, rh * 0.42, a);
    }
  }
  /** A rounded label. Returns its width. */
  function pill(str, x, y, color, size, a = 1, align = "left") {
    if (a <= 0) return 0;
    const w = measure(str, size, 700, F.mono) + size * 0.9, h = size * 1.45, x0 = align === "left" ? x : align === "right" ? x - w : x - w / 2;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x0, y - h / 2, w, h, h / 2); ctx.fill(); ctx.restore();
    text(str, x0 + w / 2, y, { size, family: F.mono, color: C.bg1, align: "center", baseline: "middle", alpha: a, id: `pill:${str}` });
    return w;
  }

  /** The values as they change: rows of name = value in mono. title above (e.g. "looking for"). Values are live, so the reading check passes them. */
  function vars(obj, box, a = 1, title = "") {
    if (a <= 0) return;
    panel(box.x, box.y, box.w, box.h, a);
    let y = box.y + 44;
    if (title) { text(title, box.x + 24, y, { size: L.body * 0.7, weight: 600, color: C.dim, alpha: a, id: "vars-title" }); y += L.body * 0.5; }
    for (const [k, v] of Object.entries(obj)) {
      y += L.body * 1.35;
      text(k, box.x + 24, y, { size: L.body * 0.8, weight: 600, family: F.mono, color: C.dim, alpha: a, id: `var:${k}` });
      text(String(v), box.x + box.w - 24, y, { size: L.body * 1.05, weight: 700, family: F.mono, color: C.lemon, align: "right", alpha: a, maxWidth: box.w * 0.6, id: `val:${k}`, pass: true });
    }
  }
  /** Step dots and "step n of total". */
  function steps(n, total, box, a = 1, color = C.lemon) {
    if (a <= 0) return;
    const gap = Math.min(46, box.w / total), r = gap * 0.32;
    for (let j = 0; j < total; j++) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = j < n ? color : "rgba(207,198,245,.15)"; if (j === n - 1) { ctx.shadowColor = color; ctx.shadowBlur = 16; } ctx.beginPath(); ctx.arc(box.x + box.w / 2 + (j - (total - 1) / 2) * gap, box.y, r, 0, TAU); ctx.fill(); ctx.restore(); }
    if (n > 0) text(`step ${n}`, box.x + box.w / 2, box.y + 52, { size: L.body, family: F.mono, color: C.lav, align: "center", baseline: "middle", alpha: a, id: "steps", pass: true });
  }
  /** A big number with a label under it. */
  function bigNumber(value, label, box, a = 1, color = C.lemon) {
    text(typeof value === "number" ? Math.round(value).toLocaleString("en-US") : value, box.x + box.w / 2, box.y, { size: L.head * 2.2, family: F.head, color, align: "center", baseline: "middle", alpha: a, maxWidth: box.w, id: "big", pass: true });
    text(label, box.x + box.w / 2, box.y + L.head * 1.5, { size: L.body * 1.05, weight: 600, color: C.lav, align: "center", baseline: "middle", alpha: a, id: "big-label" });
  }

  /**
   * Horizontal bars, one row each: rows [{ label, value, color, plus }] (plus: a second, mint part added on the end).
   * grow(i) = 0..1 for each row. The scale is fixed by max so bars never rescale mid-film.
   */
  function bars(rows, box, grow, a = 1, max) {
    if (a <= 0) return;
    const top = niceScale(max ?? Math.max(...rows.map((r) => r.value + (r.plus ?? 0)))).top, rh = box.rowH, full = box.w - L.body * 3.2;
    rows.forEach((r, i) => {
      const k = grow(i); if (k <= 0) return;
      const y = box.y + i * rh, bw = (full * r.value * clamp(k)) / top, pw = (full * (r.plus ?? 0) * clamp(k - 1)) / top;
      text(r.label, box.x, y, { size: L.body * 1.05, weight: 600, color: C.lav, alpha: a * clamp(k * 3), id: `bar-label${i}` });
      ctx.save(); ctx.globalAlpha = a * clamp(k * 3); ctx.fillStyle = "rgba(207,198,245,.1)"; ctx.fillRect(box.x, y + rh * 0.18, full, rh * 0.32);
      ctx.fillStyle = r.color ?? C.lemon; ctx.shadowColor = r.color ?? C.lemon; ctx.shadowBlur = 14; ctx.fillRect(box.x, y + rh * 0.18, bw, rh * 0.32);
      if (pw > 0) { ctx.fillStyle = C.mint; ctx.shadowColor = C.mint; ctx.fillRect(box.x + bw, y + rh * 0.18, pw, rh * 0.32); }
      ctx.restore();
      const val = r.value * clamp(k) + (r.plus ?? 0) * clamp(k - 1);
      text(Math.round(val).toLocaleString("en-US"), box.x + bw + pw + 16, y + rh * 0.34, { size: L.body * 1.25, family: F.head, color: pw > 0 ? C.mint : C.white, baseline: "middle", alpha: a * clamp(k * 3), id: `bar-val${i}`, pass: true });
    });
  }
  /** Upright bars: rows [{ label, value, color }] side by side, labels under, values on top. grow(i) = 0..1. */
  function columns(rows, box, grow, a = 1, max) {
    if (a <= 0) return;
    const top = niceScale(max ?? Math.max(...rows.map((r) => r.value))).top, gap = box.w / rows.length, bw = gap * 0.62, base = box.y + box.h;
    rows.forEach((r, i) => {
      const k = clamp(grow(i)); if (k <= 0) return;
      const x = box.x + gap * i + (gap - bw) / 2, bh = (box.h - L.body * 1.6) * (r.value / top) * k, c = r.color ?? C.lemon;
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.beginPath(); ctx.roundRect(x, base - bh, bw, bh, [8, 8, 0, 0]); ctx.fill(); ctx.restore();
      text(Math.round(r.value * k).toLocaleString("en-US"), x + bw / 2, base - bh - 12, { size: L.body * 1.1, family: F.head, color: C.white, align: "center", alpha: a, id: `col-val${i}`, pass: true });
      text(r.label, x + bw / 2, base + L.body * 1.2, { size: L.body * 0.8, weight: 600, color: C.lav, align: "center", alpha: a, maxWidth: gap - 10, id: `col-label${i}` });
    });
  }
  /** A line chart: series [{ name, color, points: [[x, y], ...] }], drawn up to fraction grow. Axes from niceScale. */
  function lineChart(series, box, grow = 1, a = 1, { xLabel = "", yLabel = "" } = {}) {
    if (a <= 0) return;
    const xs = series.flatMap((s) => s.points.map((p) => p[0])), ys = series.flatMap((s) => s.points.map((p) => p[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), { top, ticks } = niceScale(Math.max(...ys));
    const X = (x) => box.x + ((x - x0) / (x1 - x0 || 1)) * box.w, Y = (y) => box.y + box.h - (y / top) * box.h;
    ctx.save(); ctx.globalAlpha = a * 0.25; ctx.strokeStyle = C.lav; ctx.lineWidth = 1;
    for (const tk of ticks) { ctx.beginPath(); ctx.moveTo(box.x, Y(tk)); ctx.lineTo(box.x + box.w, Y(tk)); ctx.stroke(); }
    ctx.restore();
    ticks.forEach((tk) => text(tk.toLocaleString("en-US"), box.x - 12, Y(tk), { size: L.body * 0.6, weight: 600, color: C.dim, align: "right", baseline: "middle", alpha: a, id: `tick${tk}` }));
    series.forEach((s, i) => {
      const n = Math.max(1, Math.floor(s.points.length * clamp(grow)));
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = s.color ?? C.series[i]; ctx.lineWidth = 6; ctx.lineJoin = "round"; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 16;
      ctx.beginPath(); s.points.slice(0, n).forEach(([x, y], k) => (k ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.stroke(); ctx.restore();
      const [lx, ly] = s.points[n - 1];
      text(s.name, X(lx) + 12, Y(ly), { size: L.body * 0.8, color: s.color ?? C.series[i], baseline: "middle", alpha: a, id: `series${i}` });
    });
    if (xLabel) text(xLabel, box.x + box.w / 2, box.y + box.h + L.body * 1.3, { size: L.body * 0.7, weight: 600, color: C.dim, align: "center", alpha: a, id: "xlabel" });
    if (yLabel) text(yLabel, box.x, box.y - L.body * 0.8, { size: L.body * 0.7, weight: 600, color: C.dim, alpha: a, id: "ylabel" });
  }
  /**
   * A ranking race: frames [{ at, values: { name: value } }] in film seconds; between frames values ease and rows swap
   * places smoothly. colors: { name: color }. Shows the top n.
   */
  function race(frames, t, box, colors = {}, n = 6, a = 1) {
    if (a <= 0 || !frames.length) return;
    let i = 0; while (i < frames.length - 2 && t >= frames[i + 1].at) i++;
    const f0 = frames[i], f1 = frames[Math.min(i + 1, frames.length - 1)], u = f1 === f0 ? 1 : clamp((t - f0.at) / (f1.at - f0.at));
    const names = [...new Set([...Object.keys(f0.values), ...Object.keys(f1.values)])];
    const val = (nm) => (f0.values[nm] ?? 0) + ((f1.values[nm] ?? 0) - (f0.values[nm] ?? 0)) * u;
    const rank = (vals) => names.slice().sort((p, q) => vals(q) - vals(p));
    const r0 = rank((nm) => f0.values[nm] ?? 0), r1 = rank((nm) => f1.values[nm] ?? 0);
    const max = Math.max(...names.map(val)), top = niceScale(max).top, rh = box.h / n;
    for (const nm of names) {
      const pos = r0.indexOf(nm) + (r1.indexOf(nm) - r0.indexOf(nm)) * (u * u * (3 - 2 * u));
      if (pos > n - 0.5) continue;
      // Name at the left of its own bar, so rows can pass each other without names landing on other bars.
      const y = box.y + pos * rh + rh / 2, lw = L.body * 4.2, full = box.w - lw - L.body * 3.2, bw = (full * val(nm)) / top, c = colors[nm] ?? C.lemon;
      text(nm, box.x + lw - 14, y, { size: L.body * 0.95, weight: 700, color: C.lav, align: "right", baseline: "middle", alpha: a, maxWidth: lw - 20, id: `race:${nm}` });
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.beginPath(); ctx.roundRect(box.x + lw, y - rh * 0.3, Math.max(4, bw), rh * 0.6, 6); ctx.fill(); ctx.restore();
      text(Math.round(val(nm)).toLocaleString("en-US"), box.x + lw + bw + 14, y, { size: L.body * 1.1, family: F.head, color: C.white, baseline: "middle", alpha: a, id: `race-val:${nm}`, pass: true });
    }
  }
  /** Small drawn icons: file, server, phone, user, lock, database. */
  function icon(kind, x, y, s, color = C.lav, a = 1) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s * 0.08); ctx.lineJoin = "round";
    const r = (x0, y0, w, h, rad = s * 0.08) => { ctx.beginPath(); ctx.roundRect(x0, y0, w, h, rad); ctx.stroke(); };
    if (kind === "file") { ctx.beginPath(); ctx.moveTo(-s * 0.35, -s * 0.5); ctx.lineTo(s * 0.15, -s * 0.5); ctx.lineTo(s * 0.35, -s * 0.3); ctx.lineTo(s * 0.35, s * 0.5); ctx.lineTo(-s * 0.35, s * 0.5); ctx.closePath(); ctx.stroke(); for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 0.1 + k * s * 0.18); ctx.lineTo(s * 0.2, -s * 0.1 + k * s * 0.18); ctx.stroke(); } }
    if (kind === "server") for (let k = 0; k < 3; k++) { r(-s * 0.45, -s * 0.5 + k * s * 0.34, s * 0.9, s * 0.28); ctx.beginPath(); ctx.arc(s * 0.3, -s * 0.36 + k * s * 0.34, s * 0.04, 0, TAU); ctx.fill(); }
    if (kind === "phone") { r(-s * 0.28, -s * 0.5, s * 0.56, s, s * 0.1); ctx.beginPath(); ctx.arc(0, s * 0.38, s * 0.05, 0, TAU); ctx.fill(); }
    if (kind === "user") { ctx.beginPath(); ctx.arc(0, -s * 0.22, s * 0.2, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, s * 0.5, s * 0.38, Math.PI, TAU); ctx.stroke(); }
    if (kind === "lock") { r(-s * 0.35, -s * 0.05, s * 0.7, s * 0.55); ctx.beginPath(); ctx.arc(0, -s * 0.05, s * 0.22, Math.PI, TAU); ctx.stroke(); }
    if (kind === "database") { for (const yy of [-s * 0.35, 0, s * 0.35]) { ctx.beginPath(); ctx.ellipse(0, yy, s * 0.4, s * 0.13, 0, 0, TAU); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.35); ctx.lineTo(-s * 0.4, s * 0.35); ctx.moveTo(s * 0.4, -s * 0.35); ctx.lineTo(s * 0.4, s * 0.35); ctx.stroke(); }
    ctx.restore();
  }
  /** The one deeper fact for experts, small, in a corner: a sky-blue tag and one line. */
  function badge(str, box, a = 1) {
    if (a <= 0) return;
    const size = L.body * 0.72, w = Math.min(box.w, measure(str, size, 600, F.mono) + size * 2.4), h = size * 3.4;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = "rgba(124,199,255,.12)"; ctx.strokeStyle = C.sky; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(box.x, box.y, w, h, 14); ctx.fill(); ctx.stroke(); ctx.restore();
    text(lang === "ta" ? "நிபுணர்களுக்கு" : "FOR EXPERTS", box.x + size, box.y + size * 1.2, { size: size * 0.75, weight: 800, color: C.sky, baseline: "middle", alpha: a, id: "badge-tag" });
    text(str, box.x + size, box.y + size * 2.45, { size, weight: 600, family: F.mono, color: C.white, baseline: "middle", alpha: a, maxWidth: w - size * 2, id: "badge" });
  }

  function headline(str, a = 1) {
    text(str, W / 2, L.safe.top + L.head * 0.9, { size: L.head, family: F.head, color: C.white, align: "center", alpha: a, maxWidth: L.safe.w, shadow: true, id: "headline" });
  }
  /** The spoken line, at most two lines, bottom centre. It is heard as it is read, so the reading-time check passes it. */
  function caption(str, a = 1) {
    const grad = ctx.createLinearGradient(0, L.capTop - 140, 0, H); grad.addColorStop(0, "rgba(20,17,32,0)"); grad.addColorStop(1, "rgba(20,17,32,.85)");
    ctx.save(); ctx.fillStyle = grad; ctx.fillRect(0, L.capTop - 140, W, H); ctx.restore();
    let size = L.capSize, lines;
    const wrap = () => { ctx.save(); ctx.font = `600 ${size}px ${F.sans}`; lines = []; for (const w of String(str).split(/\s+/)) { const last = lines[lines.length - 1]; if (last !== undefined && ctx.measureText(`${last} ${w}`).width <= L.safe.w - 40) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); } ctx.restore(); };
    wrap();
    while (lines.length > 2 && size > L.capSize * 0.75) { size -= 1; wrap(); }
    const lh = L.capLh * (size / L.capSize), y0 = L.safe.bottom - (lines.length - 1) * lh;
    lines.forEach((ln, i) => text(ln, W / 2, y0 + i * lh, { size, weight: 600, align: "center", alpha: a, maxWidth: L.safe.w - 40, pass: true, id: `caption${i}` }));
  }

  return { L, F, C, frame, panel, glow, codePanel, list, pill, vars, steps, bigNumber, bars, columns, lineChart, race, icon, badge, headline, caption, text, texts: () => TXT.slice() };
}
