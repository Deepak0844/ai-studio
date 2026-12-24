import { isCutaway3d } from "./film-form";

/**
 * List-price dollars one second of a finished Cutaway film uses on Sonnet, from the owner's own films (2026-12-24):
 * 17 of 12 to 18 seconds had a middle cost of $4.92; one of 30 to 60 seconds on Opus used $28.68, redraws included.
 * shortcut: one flat figure for Cutaway only, add a look once it has several finished films.
 */
const CUTAWAY_USD_PER_S = 0.32;
/** Opus's list price is twice Sonnet's on every kind of token (PRICES in mango/budget.ts). */
const TIMES = { sonnet: 1, opus: 2 } as const;
const SHORTEST_S = 12;

export interface FilmCostAsk {
  style: string;
  seconds: readonly [number, number];
  /** null: the films are not made on a Claude model, so the rupee limit does not count them. */
  model: "sonnet" | "opus" | null;
  /** Rupees per dollar. */
  rate: number;
}

/** The rupees a film is likely to use, to the nearest 50, or null when there is nothing to judge by. */
export function likelyCostInr({ style, seconds, model, rate }: FilmCostAsk): number | null {
  if (!model || !isCutaway3d(style)) return null;
  return Math.round((((seconds[0] + seconds[1]) / 2) * CUTAWAY_USD_PER_S * TIMES[model] * rate) / 50) * 50;
}

/** What to tell the owner before a film starts that is likely to pass its limit, or null when it should fit. */
export function costWarning({ limitInr, ...film }: FilmCostAsk & { limitInr: number }): string | null {
  const likely = likelyCostInr(film);
  if (likely === null || likely <= limitInr) return null;
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  const less = [film.seconds[0] > SHORTEST_S && "a shorter length", film.model === "opus" && "Sonnet"].filter(Boolean).join(" or ");
  const how = less ? `${less[0]!.toUpperCase()}${less.slice(1)} uses less; you can also allow more when it stops.` : "You can allow more when it stops.";
  return `Likely to stop part-way: this film may use about ${inr(likely)} on ${film.model === "opus" ? "Opus" : "Sonnet"}, and its limit is ${inr(limitInr)}. ${how}`;
}
