import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Storyboard } from "./storyboard";
import type { Ffmpeg } from "./tools";

// Deterministic mute-first check: measures how much of a shot's frame visibly changes between its start (u=0.15) and end
// (u=0.90) frames. Static shots make muted viewers swipe away immediately, so this catches them before the paid Vision Judge.

export const MOTION_MIN_CHANGED_PCT = 0.015; // 1.5% of pixels must differ meaningfully
export const MOTION_PIXEL_THRESHOLD = 18; // out of 255 grayscale levels

export interface MotionDelta {
  /** Mean absolute pixel difference, 0 to 1. */
  mad: number;
  /** Fraction of pixels whose intensity changed by at least MOTION_PIXEL_THRESHOLD, 0 to 1. */
  changedPct: number;
  /** True when the shot barely moved between start and end frames. */
  static: boolean;
}

/** Pure byte comparison of two equal-length grayscale buffers. */
export function frameDelta(startGray: Uint8Array, endGray: Uint8Array, threshold = MOTION_PIXEL_THRESHOLD, minChangedPct = MOTION_MIN_CHANGED_PCT): MotionDelta {
  const n = Math.min(startGray.length, endGray.length);
  if (n === 0) return { mad: 0, changedPct: 0, static: true };
  let sum = 0;
  let changed = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(startGray[i]! - endGray[i]!);
    sum += d;
    if (d >= threshold) changed++;
  }
  const mad = sum / (n * 255);
  const changedPct = changed / n;
  return { mad, changedPct, static: changedPct < minChangedPct };
}

/** Decodes two frame images to tiny 90x160 grayscale buffers via ffmpeg and compares them. */
export async function measureMotion(ffmpeg: Ffmpeg, startFile: string, endFile: string): Promise<MotionDelta> {
  const dir = await mkdtemp(path.join(tmpdir(), "motion-delta-"));
  try {
    const a = path.join(dir, "start.gray");
    const b = path.join(dir, "end.gray");
    for (const [src, dst] of [[startFile, a], [endFile, b]] as const) {
      await ffmpeg(["-y", "-v", "error", "-i", src, "-vf", "scale=90:160,format=gray", "-f", "rawvideo", dst]);
    }
    const [bufA, bufB] = await Promise.all([readFile(a), readFile(b)]);
    return frameDelta(bufA, bufB);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Returns measured static-shot fault lines (`MOTION s02: ...`) for shots expected to show visible change. */
export function motionFaults(entries: ReadonlyArray<{ shot: Pick<Storyboard["shots"][number], "id" | "moves" | "effect">; delta: MotionDelta }>): string[] {
  const out: string[] = [];
  for (const { shot, delta } of entries) {
    const expectsMotion = shot.moves.some((m) => m !== "none") || (Boolean(shot.effect) && shot.effect !== "none");
    if (!expectsMotion || !delta.static) continue;
    const pct = (delta.changedPct * 100).toFixed(1);
    out.push(`MOTION ${shot.id}: only ${pct}% of the frame changed between start (u=0.15) and end (u=0.90): make the action or effect plainly visible`);
  }
  return out;
}
