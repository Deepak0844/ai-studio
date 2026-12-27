import { OBJECT_NAME } from "@/server/mango/model-file";
import { fmtDuration } from "@/server/core/video-page-view";
import { istTime } from "@/server/engine/limit";
import type { ReportRow } from "@/server/mango/steps";

// What a Mango film shows while it is made: step names, progress, time left (IST) and money. Pure: no IO.

/** The object names in a stored body. Only names our own steps make: they go into file paths and onto the page. */
export const objectNames = (v: unknown): string[] => (Array.isArray(v) ? v.filter((n): n is string => typeof n === "string" && OBJECT_NAME.test(n)) : []);

export const FILM_STEP_LABELS = { draft: "Research and plan", look: "Test pictures", render: "Make the film", qa: "Check" } as const;
export const FILM_STEP_VERBS = { draft: "Researching and planning", look: "Making test pictures", render: "Making the film", qa: "Checking quality" } as const;

/** How many films must have been timed before their times are used. */
const TIMED_FILMS = 3;

/** The time left in the running step: its usual time (`usualMs` until enough films are timed), less the part the bar says is done. */
export function filmEta(a: { step: "draft" | "look" | "render"; percent: number; usualMs: number; now: number; pastMs: readonly number[]; film3d?: boolean }): string {
  // A 3D render takes as long as its scene is heavy: the line under the bar says when, once frames are being drawn.
  if (a.film3d && a.step === "render") return "the long render takes about 45 to 80 minutes";
  const sorted = [...a.pastMs].sort((x, y) => x - y);
  const usual = sorted.length >= TIMED_FILMS ? sorted[sorted.length >> 1]! : a.usualMs;
  const left = usual * (1 - a.percent / 100);
  return `about ${fmtDuration(left)} left, ready around ${istTime(new Date(a.now + left), new Date(a.now))} IST`;
}

export const moneyLine = (usedInr: number, limitInr: number): string => `₹${usedInr} of ₹${limitInr} (list price; your subscription, nothing is billed)`;

const STEP_NAMES: Readonly<Record<string, string>> = { treatment: "Research and plan", board: "Storyboard", "storyboard check": "Storyboard check", "storyboard recheck": "Storyboard check after the fix", object: "Hero object", "object check": "Object check", look: "Test pictures", build: "Drawing and sound", "render and check": "Render and checks", fix: "Fix round", "stopped run": "A run that was cut off" };

/**
 * Cost by step. A step gets its row only when it ends, but the total counts its money live: `unsavedUsd` (live total
 * minus saved rows) is shown as its own row so the steps add up to the total.
 */
export function costByStep(rows: readonly ReportRow[], rate: number, unsavedUsd = 0, running = false): Array<{ label: string; inr: number; minutes: number | null }> {
  const by = new Map<string, { usd: number; minutes: number }>();
  for (const r of rows) {
    const label = STEP_NAMES[r.step] ?? r.step;
    const have = by.get(label) ?? { usd: 0, minutes: 0 };
    by.set(label, { usd: have.usd + r.usd, minutes: have.minutes + r.minutes });
  }
  const out: Array<{ label: string; inr: number; minutes: number | null }> = [...by].map(([label, v]) => ({ label, inr: Math.round(v.usd * rate), minutes: Math.round(v.minutes) }));
  if (unsavedUsd > 1e-6) out.push({ label: running ? "Running now (so far)" : "A run that was cut off", inr: Math.round(unsavedUsd * rate), minutes: null });
  return out;
}

/** A film's money used, in whole rupees: the live figure of a run, or the saved total if that is higher. */
export const filmUsedInr = (liveUsd: number, spentUsd: number, rate: number): number => Math.round(Math.max(liveUsd, spentUsd) * rate);

/**
 * The limit "Allow more" gives. The step is added to what is already used when that is past the limit (the reply that hit
 * the stop can go far over it), so there is always that much room. `usedInr` includes what reopening the film's chat can cost.
 */
export const nextFilmLimit = (limitInr: number, usedInr: number, addInr: number): number => Math.max(limitInr, usedInr) + addInr;

/** Claude keeps a saved film session cheap to continue for one hour after its last reply. */
const FILM_MEMORY_MS = 60 * 60_000;

/** What the owner needs before spending: by when to act, or that the hour is over. Null before the film's first AI run. */
export function memoryNote(lastRunEnd: Date | null, now: Date, act: string): string | null {
  if (!lastRunEnd) return null;
  const until = new Date(lastRunEnd.getTime() + FILM_MEMORY_MS);
  const cost = "(it was about ₹100 late in one film)";
  if (now >= until) return `The AI's one-hour memory of this film ended at ${istTime(until, now)} IST, so the next step will first cost more ${cost}.`;
  return `${act} before ${istTime(until, now)} IST if you can: the AI keeps this film's work in memory for one hour. Later, the next step first costs more ${cost}.`;
}

/** True when this error is the stop of the limit the film has now. After "Allow more" the old stop no longer counts. */
export const stoppedByLimit = (error: string | null, limitInr: number): boolean => error?.includes(`over its ₹${limitInr} limit`) === true;

/** What the finished film step told the owner to check (render warnings, a script check with no answer, drift, movement):
 *  only a film step that succeeded has them, and only words are kept. */
export function filmWarnings(render: { status?: string; result: unknown }): string[] {
  if (render.status !== "succeeded" || typeof render.result !== "object" || render.result === null) return [];
  const w = (render.result as { warnings?: unknown }).warnings;
  return Array.isArray(w) ? w.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [];
}
