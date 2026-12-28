import { describe, expect, it } from "vitest";
import { drawCard, drawSteps } from "../../engine-kit/anything-3d/starter-cutaway/cards.js";

/** A 2D context that only remembers the words drawn and where; each letter is half the font size wide. */
function fakeContext() {
  const texts: { text: string; x: number; y: number; width: number; align: string }[] = [];
  const g = {
    font: "", textAlign: "left", textBaseline: "", fillStyle: "", strokeStyle: "", lineWidth: 0, lineCap: "", lineJoin: "", globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, roundRect() {}, fillRect() {},
    measureText(t: string) { return { width: t.length * parseInt(/(\d+)px/.exec(this.font)![1]!) * 0.5 }; },
    fillText(text: string, x: number, y: number, max = Infinity) { if (this.globalAlpha > 0) texts.push({ text, x, y, width: Math.min(max, this.measureText(text).width), align: this.textAlign }); },
  };
  return { g, texts, words: () => texts.map((t) => t.text).join(" ").replaceAll("\u00a0", " ") };
}
const colours = { main: "#128577", accent: "#f2b51f" };
const inside = (t: { x: number; width: number; align: string }) => {
  const left = t.align === "center" ? t.x - t.width / 2 : t.align === "right" ? t.x - t.width : t.x;
  return left >= 90 && left + t.width <= 990;
};

describe("cutaway cards", () => {
  for (const layout of ["steps", "compare", "number", "graph", "example"]) {
    it(`${layout}: the first item first, every item by the still, all inside the card`, () => {
      const items = ["Noise", "Opposite", "Quiet"];
      const early = fakeContext();
      drawCard(early.g, { layout, items }, 0.05, colours);
      expect(early.words()).not.toContain("Quiet");
      const late = fakeContext();
      drawCard(late.g, { layout, items }, 0.9, colours);
      for (const item of items) expect(late.words()).toContain(item);
      for (const t of late.texts) expect(inside(t), t.text).toBe(true);
    });
  }
  it("wraps or shrinks a long Tamil item and a long single word", () => {
    for (const long of ["சத்தத்திற்கு எதிரான அலையை உருவாக்கி அதை அமைதியாக மாற்றும் சிப்", "W".repeat(60)]) {
      for (const layout of ["steps", "compare", "number", "graph", "example"]) {
        const c = fakeContext();
        drawCard(c.g, { layout, items: [long, long] }, 0.9, colours);
        for (const t of c.texts) expect(inside(t), `${layout}: ${t.text}`).toBe(true);
      }
    }
  });
  it("keeps the two compared items clear of the vs badge between them", () => {
    const c = fakeContext();
    drawCard(c.g, { layout: "compare", items: ["Old fan: 75 W", "New fan: 30 W"] }, 0.9, colours);
    for (const t of c.texts.filter((x) => x.text !== "vs")) expect(t.x + t.width / 2 <= 480 || t.x - t.width / 2 >= 600, t.text).toBe(true);
  });
  it("keeps a short unit on the line of its number", () => {
    const c = fakeContext();
    drawCard(c.g, { layout: "compare", items: ["Old fan: 75 W", "New fan: 30 W"] }, 0.9, colours);
    expect(c.texts.map((t) => t.text.replaceAll("\u00a0", " "))).not.toContain("W");
  });
  it("draws bars for items with numbers", () => {
    const c = fakeContext();
    drawCard(c.g, { layout: "graph", items: ["Fan: 75 W", "AC: 1500 W"] }, 0.9, colours);
    expect(c.words()).toContain("Fan: 75 W");
    expect(c.words()).toContain("AC: 1500 W");
  });
  it("lights the steps one after another", () => {
    const lit = (u: number) => {
      const c = fakeContext();
      const seen: string[] = [];
      const fillText = c.g.fillText;
      c.g.fillText = function (this: typeof c.g, t: string, x: number, y: number, max?: number) { if (this.fillStyle === "#10201f") seen.push(t); fillText.call(this, t, x, y, max); };
      drawSteps(c.g, ["mic", "chip", "speaker"], u, colours);
      return seen;
    };
    expect(lit(0.05)).toEqual(["mic"]);
    expect(lit(0.9)).toEqual(["mic", "chip", "speaker"]);
  });
});

describe("the code card", () => {
  const code = (n: number, wide = false) => ({ layout: "code", items: ["code"], lines: Array.from({ length: n }, (_, i) => (wide && i === 0 ? "x".repeat(34) : `${" ".repeat(4 * (i % 3))}line${i}`)), light: Array.from({ length: n }, (_, i) => i), note: "Half goes each time" });
  it("draws the code as written, with its indentation, in the frame", () => {
    for (const card of [code(1), code(8), code(8, true)]) {
      const c = fakeContext();
      drawCard(c.g, card, 0.9, colours);
      for (const l of card.lines) expect(c.texts.map((t) => t.text)).toContain(l);
      expect(c.words()).toContain("Half goes each time");
      for (const t of c.texts) { expect(t.width).toBeLessThanOrEqual(900); expect(inside(t), t.text).toBe(true); }
    }
  });
  it("lights one line at a time, in the order they run", () => {
    const card = { ...code(3), light: [0, 2, 1, 2] };
    const lit = (u: number) => {
      const c = fakeContext(), colour: string[] = [], fill = c.g.fillText.bind(c.g);
      c.g.fillText = (text: string, x: number, y: number, max?: number) => { if (c.g.fillStyle === "#10201f") colour.push(text.trim()); fill(text, x, y, max); };
      drawCard(c.g, card, u, colours);
      return colour;
    };
    expect([0.12, 0.35, 0.5, 0.7, 0.95].map(lit)).toEqual([["line0"], ["line2"], ["line1"], ["line2"], ["line2"]]);
  });
});
