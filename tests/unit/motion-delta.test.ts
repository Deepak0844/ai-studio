import { describe, expect, it } from "vitest";
import { frameDelta, motionFaults } from "@/server/mango/motion-delta";

describe("frameDelta", () => {
  it("flags identical buffers as static", () => {
    const a = new Uint8Array(1000).fill(120);
    const b = new Uint8Array(1000).fill(120);
    const d = frameDelta(a, b);
    expect(d.static).toBe(true);
    expect(d.mad).toBe(0);
    expect(d.changedPct).toBe(0);
  });

  it("ignores tiny compression noise below threshold", () => {
    const a = new Uint8Array(1000).fill(100);
    const b = new Uint8Array(1000).fill(106); // delta = 6 < 18
    expect(frameDelta(a, b).static).toBe(true);
  });

  it("passes when enough pixels change visibly", () => {
    const a = new Uint8Array(1000).fill(100);
    const b = new Uint8Array(1000).fill(100);
    for (let i = 0; i < 60; i++) b[i] = 220; // 6% changed
    const d = frameDelta(a, b);
    expect(d.static).toBe(false);
    expect(d.changedPct).toBeCloseTo(0.06);
  });

  it("flags empty buffers as static without NaN", () => {
    const d = frameDelta(new Uint8Array(), new Uint8Array());
    expect(d.static).toBe(true);
    expect(Number.isNaN(d.mad)).toBe(false);
  });
});

describe("motionFaults", () => {
  const staticDelta = { mad: 0.002, changedPct: 0.004, static: true };
  const movingDelta = { mad: 0.09, changedPct: 0.18, static: false };

  it("reports static shots expected to move", () => {
    const out = motionFaults([{ shot: { id: "s02", moves: ["flow"], effect: "glow-dots" }, delta: staticDelta }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("MOTION s02:");
    expect(out[0]).toContain("0.4%");
  });

  it("skips shots that explicitly declare no move and no effect, and shots that moved", () => {
    expect(motionFaults([
      { shot: { id: "s01", moves: ["none"], effect: "none" }, delta: staticDelta },
      { shot: { id: "s03", moves: ["grow"], effect: "arrows" }, delta: movingDelta },
    ])).toEqual([]);
  });
});
