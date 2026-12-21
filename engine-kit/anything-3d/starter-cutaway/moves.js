// The named moves. u is how far through its shot (0 to 1); every move has ended by 0.85 and holds, so the approved still
// (taken at 0.9) is the pose it ends on. Camera moves take the shot's approved pose {pos, look} and end on it; fade and
// zoomThrough are transitions and finish early, at the shot's start.
//
//   animate(u) { return { camera: s.moves.pushIn(camera, u) }; }        // pushIn pullOut orbit follow zoomThrough
//   animate(u) { signal.userData.set(s.moves.flow(u)); wire.scale.x = s.moves.grow(u); }   // flow grow cutOpen highlight fade: 0 to 1
const ease = (u, end = 0.85) => {
  const x = Math.max(0, Math.min(1, u / end));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, e) => a.map((v, i) => v + (b[i] - v) * e);
const away = (pose, k) => pose.pos.map((v, i) => pose.look[i] + (v - pose.look[i]) * k);

export const pushIn = (pose, u) => ({ pos: mix(away(pose, 1.4), pose.pos, ease(u)), look: pose.look });
export const pullOut = (pose, u) => ({ pos: mix(away(pose, 0.65), pose.pos, ease(u)), look: pose.look });
export function orbit(pose, u, turn = 0.45) {
  const a = -turn * (1 - ease(u));
  const [x, y, z] = pose.pos.map((v, i) => v - pose.look[i]);
  return { pos: [pose.look[0] + x * Math.cos(a) + z * Math.sin(a), pose.look[1] + y, pose.look[2] - x * Math.sin(a) + z * Math.cos(a)], look: pose.look };
}
/** The camera travels beside a moving thing and arrives at the approved pose: `from` is how far back it starts. */
export function follow(pose, u, from = [-4, 0, 0]) {
  const k = 1 - ease(u);
  const shift = (p) => p.map((v, i) => v + from[i] * k);
  return { pos: shift(pose.pos), look: shift(pose.look) };
}
export const flow = (u) => Math.max(0, Math.min(1, u / 0.85));
export const grow = (u) => ease(u);
export const cutOpen = (u) => ease(u);
export const highlight = (u) => ease(u);
export const fade = (u) => ease(u, 0.25);
export const zoomThrough = (pose, u) => ({ pos: mix(away(pose, 0.15), pose.pos, ease(u, 0.25)), look: pose.look });
