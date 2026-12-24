import type { Storyboard } from "./storyboard";

/** Sizes from 5 cm to 20 m are built life size; anything else is built at a power of ten that makes it 0.5 to 5 units
 *  across at its largest, so the kit's camera, lights and shadows stay the size they are made for. */
const LIFE = [0.05, 20] as const;

/** The power of ten a thing realMax metres across at its largest is built at (1 from 5 cm to 20 m). */
export function buildScale(realMax: number): number {
  if (!(realMax > 0) || (realMax >= LIFE[0] && realMax <= LIFE[1])) return 1;
  let k = Math.floor(Math.log10(5 / realMax));
  const at = (e: number) => realMax * Number(`1e${e}`);
  while (at(k) >= 5) k -= 1;
  while (at(k) < 0.5) k += 1;
  return Number(`1e${k}`);
}

export type FilmScales = { objects: Record<string, number>; places: Record<string, number>; shots: Record<string, number> };

/** Each object's, place's and shot's build scale. A shot takes the scale of the first object its parts name, else its place's;
 *  a ready place is life size, and the film's new place is built at its subject's scale. */
export function filmScales(board: Storyboard): FilmScales {
  const objects = Object.fromEntries(board.objects.map((o) => [o.name, buildScale(Math.max(...o.size))]));
  const places: Record<string, number> = {};
  for (const s of board.shots) if (s.place) places[s.place] = 1;
  if (board.place) places[board.place.name] = buildScale(Math.max(...board.place.size));
  const shots = Object.fromEntries(board.shots.map((s) => {
    const first = s.parts.map((p) => p.split("/")[0]!).find((n) => Object.hasOwn(objects, n));
    return [s.id, first ? objects[first]! : s.place && Object.hasOwn(places, s.place) ? places[s.place]! : 1];
  }));
  return { objects, places, shots };
}

export type BoardScales = FilmScales & { real: Record<string, number> };

/** The film's scales and each object's largest real side (app/board.js scales); empty lists with no storyboard. */
export function boardScales(board: Storyboard | null): BoardScales {
  return { ...(board ? filmScales(board) : { objects: {}, places: {}, shots: {} }), real: Object.fromEntries((board?.objects ?? []).map((o) => [o.name, Math.max(...o.size)])) };
}

const UNITS: ReadonlyArray<readonly [number, number, string]> = [[1e-6, 1e-9, "nm"], [1e-4, 1e-6, "µm"], [1e-2, 1e-3, "mm"], [1, 1e-2, "cm"], [1e3, 1, "m"], [Infinity, 1e3, "km"]];
/** A real length in metres as words, as the kit's scale.js realLabel says it: 1e-5 -> "10 µm". */
export function realLabel(m: number): string {
  const [, unit, name] = UNITS.find(([below]) => m < below)!;
  return `${Number((m / unit).toPrecision(2))} ${name}`;
}
