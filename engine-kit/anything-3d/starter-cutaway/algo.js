// The steps of an algorithm film. The app ran the film's code and wrote every step into app/board.js; here they become the states
// a thing is drawn in. shot.js uses this for a shot with run: { way, from, to }: never call it, and never write a count by hand.
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** A step moves in this share of its time and then holds, so each one is seen to land. */
const MOVES = 0.6;

/** The thing before the first step and after each one: steps.length + 1 states. look is the step's own; the rest adds up. */
export function statesOf(start, steps) {
  const first = { items: start.items, look: new Set(), out: new Set(), done: new Set(), link: { ...start.link }, value: { ...start.value }, at: { ...start.at }, count: 0 };
  return steps.reduce((all, s) => {
    const a = all[all.length - 1];
    all.push({
      items: a.items, look: new Set(s.look), out: new Set([...a.out, ...(s.out ?? [])]), done: new Set([...a.done, ...(s.done ?? [])]),
      link: { ...a.link, ...s.link }, value: { ...a.value, ...s.value }, at: { ...a.at, ...s.at }, count: a.count + s.count,
    });
    return all;
  }, [first]);
}

/** x steps gone of the `to - from` in hand: the step under way and how far it has moved. */
const stepOf = (x, from, to) => {
  if (to <= from || x <= 0) return { i: from, k: 0 };
  if (x >= to - from) return { i: to - 1, k: 1 };
  const n = Math.floor(x);
  return { i: from + n, k: ease((x - n) / MOVES) };
};
const share = (u, [a, b]) => (u >= b ? 1 : Math.max(0, (u - a) / (b - a)));

/** Which step runs at u: from state i to state i + 1, k 0 to 1. The last one has landed at span[1]. */
export const stepAt = (u, { from, to, span }) => stepOf(share(u, span) * (to - from), from, to);

/** Both ways at one rate, in numbers of steps: the longer one ends at span[1], the shorter one earlier, and waits. */
export function raceAt(u, { fast, plain, span }) {
  const x = share(u, span) * Math.max(fast, plain);
  return { fast: stepOf(x, 0, fast), plain: stepOf(x, 0, plain) };
}

/** Where the two copies of a thing of this size stand: [the plain way, the fast way]. Side by side, or for a wide thing the plain
 *  one behind, far enough back to be seen over the other. */
export function racePlaces([w, h, d]) {
  if (h >= w) { const x = w * 0.65; return [[-x, 0, 0], [x, 0, 0]]; }
  const z = (d + 2 * h) * 0.5 + d * 0.1;
  return [[0, 0, -z], [0, 0, z]];
}
