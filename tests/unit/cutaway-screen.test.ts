import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

/** A 2D context that draws nothing and remembers the last text: measureText is 0.55 x font px per character. */
function recorder() {
  const rec = { font: "10px sans-serif", lastWidth: 0, lastFontPx: 0, lastText: "", texts: [] as string[], fills: 0 };
  const px = () => Number(/([\d.]+)px/.exec(rec.font)?.[1] ?? 10);
  const ctx = new Proxy(rec as Record<string, unknown>, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === "measureText") return (s: string) => ({ width: 0.55 * px() * [...s].length });
      if (k === "fillText") return (s: string) => { rec.lastText = s; rec.lastWidth = 0.55 * px() * [...s].length; rec.lastFontPx = px(); rec.texts.push(s); };
      if (k === "createLinearGradient") return () => ({ addColorStop() {} });
      if (k === "fill" || k === "fillRect") return () => { rec.fills++; };
      return () => {};
    },
    set(t, k: string, v) { t[k] = v; return true; },
  });
  return { rec, ctx };
}

describe("screen drawing", async () => {
  const { makeUi } = await import("../../engine-kit/anything-3d/starter-cutaway/screen.js");

  it("long text shrinks to fit and never spills", () => {
    const { rec, ctx } = recorder();
    const ui = makeUi(ctx, 1000, 2000);
    ui.text("A very long name that keeps going and going", 6, 50, { size: 5, max: 40 });
    expect(rec.lastWidth).toBeLessThanOrEqual(400);
    expect(rec.lastFontPx).toBeGreaterThanOrEqual(25);
    expect(rec.lastText.endsWith("…")).toBe(true);
  });

  it("text never runs past the screen edge, wherever it starts", () => {
    const long = "A very long name that keeps going and going and going";
    for (const [x, align, room] of [[40, "left", 60], [30, "right", 30], [80, "center", 40]] as const) {
      const { rec, ctx } = recorder();
      makeUi(ctx, 1000, 2000).text(long, x, 50, { size: 5, align });
      expect(rec.lastWidth, `${x} ${align}`).toBeLessThanOrEqual(room * 10);
    }
  });

  it("text that fits keeps its size", () => {
    const { rec, ctx } = recorder();
    makeUi(ctx, 1000, 2000).text("Hello", 6, 50, { size: 5 });
    expect(rec.lastFontPx).toBe(50);
    expect(rec.lastText).toBe("Hello");
  });

  it("text a little too long shrinks before it is cut", () => {
    const { rec, ctx } = recorder();
    makeUi(ctx, 1000, 2000).text("Twelve chars", 6, 50, { size: 8, max: 40 }); // 12 x 0.55 x 80 = 528 > 400
    expect(rec.lastText).toBe("Twelve chars");
    expect(rec.lastWidth).toBeLessThanOrEqual(400);
  });

  it("the parts of a screen draw", () => {
    const { rec, ctx } = recorder();
    const ui = makeUi(ctx, 1000, 2000);
    ui.status();
    ui.title("Tickets");
    ui.card(6, 26, 88, 40);
    ui.button("Buy", 180);
    ui.avatar("R", 50, 38, 7, "#ffb703");
    ui.row("Return", "Two stops", 120);
    ui.bar();
    expect(rec.texts).toEqual(expect.arrayContaining(["9:41", "Tickets", "Buy", "R", "Return", "Two stops"]));
    expect(rec.fills).toBe(5); // card, button, avatar, row card, home bar
  });
});

describe.skipIf(!THREE)("device screens", async () => {
  const { device } = await import("../../engine-kit/anything-3d/starter-cutaway/screen.js");
  const film = () => {
    const { rec, ctx } = recorder();
    return { rec, f: { THREE, makeCanvas: (w: number, h: number) => ({ width: w, height: h, getContext: () => ctx }) } };
  };

  it("a device has frame, face, screen and glass in order", () => {
    const { f, rec } = film();
    const g = device(f, { draw: (ui: { title: (s: string) => void }) => ui.title("Hi") });
    for (const n of ["frame", "face", "screen", "glass"]) expect(g.getObjectByName(n)).toBeTruthy();
    const z = (n: string) => g.getObjectByName(n)!.position.z;
    expect(z("face")).toBeLessThan(z("screen"));
    expect(z("screen")).toBeLessThan(z("glass"));
    const screen = g.getObjectByName("screen") as InstanceType<typeof THREE.Mesh>;
    expect((screen.material as { toneMapped: boolean }).toneMapped).toBe(false);
    const uv = screen.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) { expect(uv.getX(i)).toBeGreaterThanOrEqual(-1e-6); expect(uv.getX(i)).toBeLessThanOrEqual(1 + 1e-6); }
    expect(g.userData.screen.w).toBeLessThan(0.076);
    expect(rec.texts).toContain("Hi");
  });

  it("redraw repaints and flags the texture", () => {
    const { f, rec } = film();
    const g = device(f, { draw: () => {} });
    const tex = ((g.getObjectByName("screen") as InstanceType<typeof THREE.Mesh>).material as { map: { version: number } }).map;
    const before = tex.version;
    g.redraw((ui: { text: (s: string, x: number, y: number) => void }) => ui.text("Paid", 10, 50));
    expect(tex.version).toBeGreaterThan(before);
    expect(rec.texts).toContain("Paid");
  });

  it("a device joins its parent and plastic frames are not metal", () => {
    const { f } = film();
    const parent = new THREE.Group();
    const g = device(f, { parent, frame: "plastic", w: 0.3, h: 0.5, d: 0.04, radius: 0.02 });
    expect(g.parent).toBe(parent);
    expect(((g.getObjectByName("frame") as InstanceType<typeof THREE.Mesh>).material as { metalness: number }).metalness).toBe(0);
  });
});
