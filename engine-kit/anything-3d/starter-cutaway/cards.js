// The 2D cards of a card shot and the steps of a 3D shot, drawn by the app's kit from the storyboard's words.
// A shot file only returns them: card: { layout: "steps|compare|number|graph|example", items: [...] } or steps: [...].
// drawCard and drawSteps are pure: any 2D context, a 1080 x 1920 frame, u 0 to 1 through the shot.
import { makeCard } from "./card.js";

const FONT = "system-ui,'Noto Sans Tamil',sans-serif";
const CODE_FONT = "ui-monospace,Menlo,Consolas,'DejaVu Sans Mono',monospace"; // from the system: nothing is loaded
const INK = "#10201f", PAPER = "#ffffff", DIM = "rgba(255,255,255,.22)";
const clamp = (x) => Math.max(0, Math.min(1, x));
/** How far item i of n has appeared: one after another, all in by u = 0.75 (the still is taken at 0.9). */
export const reveal = (i, n, u) => clamp((u + 0.05 - (i * 0.7) / n) / 0.1);

/** The words in lines no wider than `width`, at the largest size from `size` down that fits `max` lines. */
function fit(g, text, width, size, max) {
  for (let s = size; ; s -= 4) {
    g.font = `700 ${s}px ${FONT}`;
    const lines = [""];
    // a short unit stays with its number ("75 W"): the space between them does not break
    for (const word of text.replace(/(\d) (?=\S{1,3}( |$))/g, "$1\u00a0").split(/[ \t\n]+/)) {
      const tried = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (!lines.at(-1) || g.measureText(tried).width <= width) lines[lines.length - 1] = tried;
      else lines.push(word);
    }
    const ok = lines.length <= max && lines.every((l) => g.measureText(l).width <= width);
    if (ok || s <= 16) return { lines, size: s };
  }
}
function words(g, text, x, y, width, { size = 56, max = 3, colour = INK, align = "center" } = {}) {
  const f = fit(g, text, width, size, max);
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = "middle";
  // the last argument squeezes a single word that is still too long at the smallest size
  f.lines.forEach((line, i) => g.fillText(line, x, y + (i - (f.lines.length - 1) / 2) * f.size * 1.25, width));
}
function panel(g, x, y, w, h, colour = PAPER) {
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(x, y, w, h, 36);
  g.fill();
}
function line(g, points, colour, width = 14) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}
const down = (g, x, y, colour) => { line(g, [[x, y - 26], [x, y + 26]], colour); line(g, [[x - 20, y + 6], [x, y + 26], [x + 20, y + 6]], colour); };
/** Draws one part of the card as it appears: it fades in and rises a little. */
function part(g, k, draw) {
  if (k <= 0) return;
  g.save();
  g.globalAlpha = k;
  draw((1 - k) * 40);
  g.restore();
}

const layouts = {
  steps(g, items, u, c) {
    const h = Math.min(230, 1040 / items.length), top = 860 - (items.length * h) / 2;
    items.forEach((item, i) => part(g, reveal(i, items.length, u), (lift) => {
      const y = top + i * h + lift;
      panel(g, 120, y, 840, h - 70);
      words(g, item, 540, y + (h - 70) / 2, 760, { max: 2, size: 52 });
      if (i < items.length - 1) down(g, 540, y + h - 35, c.accent);
    }));
  },
  compare(g, items, u, c) {
    const [a, b, ...rest] = items;
    [a, b].forEach((item, i) => item && part(g, reveal(i, items.length, u), (lift) => {
      const x = i ? 590 : 100; // the gap between them holds "vs"
      panel(g, x, 560 + lift, 390, 520);
      panel(g, x, 560 + lift, 390, 26, i ? c.accent : c.main);
      words(g, item, x + 195, 830 + lift, 310, { max: 5 });
    }));
    if (b) part(g, reveal(1, items.length, u), () => { panel(g, 480, 760, 120, 120, INK); words(g, "vs", 540, 820, 90, { colour: PAPER }); });
    rest.forEach((item, i) => part(g, reveal(i + 2, items.length, u), (lift) => {
      const y = 1110 + i * 100 + lift;
      panel(g, 110, y, 860, 84, c.accent);
      words(g, item, 540, y + 42, 800, { max: 1, size: 44 });
    }));
  },
  number(g, items, u, c) {
    const [big, ...rest] = items;
    part(g, reveal(0, items.length, u), (lift) => {
      panel(g, 120, 520 + lift, 840, 420);
      words(g, big, 540, 690 + lift, 760, { size: 210, max: 2 });
      panel(g, 200, 850 + lift, 680, 30, "#dfe7e6");
      panel(g, 200, 850 + lift, 680 * clamp(u / 0.6), 30, c.main);
    });
    rest.forEach((item, i) => part(g, reveal(i + 1, items.length, u), (lift) => words(g, item, 540, 1040 + i * 86 + lift, 840, { colour: PAPER, max: 2, size: 48 })));
  },
  graph(g, items, u, c) {
    const h = Math.min(260, 1040 / items.length), top = 860 - (items.length * h) / 2;
    // "Fan: 75 W" items are bars against the largest; other items are waves, each the opposite of the one before.
    const values = items.map((t) => Number(/-?\d+(\.\d+)?/.exec(t.slice(t.indexOf(":") + 1).replaceAll(",", ""))?.[0]));
    const bars = items.every((t) => t.includes(":")) && values.every((v) => v > 0);
    items.forEach((item, i) => part(g, reveal(i, items.length, u), () => {
      const y = top + i * h;
      words(g, item, 120, y + 40, 840, { colour: PAPER, align: "left", max: 1, size: 48 });
      const colour = i % 2 ? c.accent : c.main, mid = y + h * 0.62, amp = Math.min(60, h * 0.24);
      if (bars) panel(g, 120, mid - amp / 2, Math.max(72, 840 * (values[i] / Math.max(...values)) * reveal(i, items.length, u)), amp, colour);
      else line(g, Array.from({ length: 85 }, (_, p) => [120 + p * 10, mid + Math.sin(p / 6 + u * 9 + i * Math.PI) * amp]), colour);
    }));
  },
  example(g, items, u, c) {
    const [a, b, ...rest] = items;
    [a, b].forEach((item, i) => item && part(g, reveal(i, items.length, u), (lift) => {
      const y = 420 + i * 430 + lift;
      panel(g, 170, y, 740, 300);
      panel(g, 170, y, 26, 300, i ? c.accent : c.main);
      words(g, item, 540, y + 150, 640, { max: 4 });
    }));
    if (b) part(g, reveal(1, items.length, u), () => down(g, 540, 785, c.accent));
    rest.forEach((item, i) => part(g, reveal(i + 2, items.length, u), (lift) => words(g, item, 540, 1220 + i * 70 + lift, 840, { colour: PAPER, max: 1, size: 44 })));
  },
};

/** The code that ran, as it is written, with the line that runs now lit (light: the lines in the order they run). */
function drawCode(g, { lines, light, note }, u, c) {
  const long = lines.reduce((a, b) => (b.length > a.length ? b : a)), left = 110, h = Math.min(96, 860 / lines.length), top = 800 - (lines.length * h) / 2;
  let size = 52;
  while (size > 16 && ((g.font = `600 ${size}px ${CODE_FONT}`), g.measureText(long).width > 860)) size -= 2;
  const lit = light[Math.max(0, Math.min(light.length - 1, Math.floor(((u - 0.1) / 0.7) * light.length)))];
  panel(g, 60, top - 50, 960, lines.length * h + 100, "#0b1f22");
  lines.forEach((text, i) => {
    const y = top + i * h;
    if (i === lit) panel(g, 78, y + 4, 924, h - 8, c.accent);
    g.font = `600 ${size}px ${CODE_FONT}`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = i === lit ? INK : PAPER;
    g.fillText(text, left, y + h / 2);
  });
  words(g, note, 540, top + lines.length * h + 130, 840, { colour: PAPER, max: 2, size: 52 });
}

export function drawCard(g, card, u, colours) {
  if (card.layout === "code" && card.lines) return drawCode(g, card, u, colours);
  (layouts[card.layout] ?? layouts.steps)(g, card.items.slice(0, 6), u, colours);
}

/** 2 or 3 chips above the captions, each lit in its turn. */
export function drawSteps(g, steps, u, colours) {
  const n = Math.min(3, steps.length), w = (940 - (n - 1) * 24) / n;
  steps.slice(0, n).forEach((step, i) => {
    const on = reveal(i, n, u) >= 0.5, x = 70 + i * (w + 24) + 20;
    g.save();
    panel(g, x - 20, 1300, w, 110, on ? colours.accent : DIM);
    words(g, step, x - 20 + w / 2, 1355, w - 40, { colour: on ? INK : PAPER, max: 2, size: 42 });
    g.restore();
  });
}

/** For the page: one canvas over the world. show(card, steps, u) draws this frame's; with neither it is put away. */
export function createCards(f, look = {}) {
  const layer = makeCard(f.renderer.domElement);
  const colours = { main: look.mats?.main ?? "#128577", accent: look.mats?.accent ?? "#f2b51f" };
  return {
    show(card, steps, u) {
      // A card blurs and darkens the world; steps alone leave it as it is.
      const g = layer.show(card || steps?.length ? (card ? clamp(u / 0.08 + 0.4) : 1) : 0);
      if (!card) Object.assign(f.renderer.domElement.style, { filter: "", transform: "" });
      if (!g) return;
      if (card) {
        g.fillStyle = "rgba(8,22,24,.55)";
        g.fillRect(0, 0, 1080, 1920);
        drawCard(g, card, u, colours);
      } else drawSteps(g, steps, u, colours);
    },
  };
}
