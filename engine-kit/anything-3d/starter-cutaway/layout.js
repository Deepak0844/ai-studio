// Where labels and the camera go. No Three.js here, so it can be tested on its own. Pixels; frames depend only on t.

/** A label's centre, moved so it is whole inside the frame and above the captions (the lower quarter). */
export function clampTag({ x, y, w, h }, { W, H }) {
  const m = 0.02 * W;
  return {
    x: w > W - 2 * m ? W / 2 : Math.max(w / 2 + m, Math.min(W - w / 2 - m, x)),
    y: Math.max(h / 2 + m, Math.min(0.74 * H - h / 2, y)),
  };
}

/** The kit's lights and camera are made for a shot about 7 units round its middle: the sun up and to the left (-5, 9, 7),
 *  its shadow box ±9, the camera's near plane 0.1. fitLights gives them for a shot r units round mid instead; what stands far
 *  behind is still drawn (far 500). */
const SUN = [-5, 9, 7], ROOM = 7;
export function fitLights(r, mid) {
  const k = r / ROOM;
  return { sun: SUN.map((v, i) => mid[i] + v * k), shadow: 9 * k, near: 0.1 * k, normalBias: 0.05 * k, far: 500 * Math.max(1, k) };
}

/** A zoom between sizes (a shot whose storyboard says into, and the shot inside it). into: the centre of the part the shot
 *  pushes into: after the still (u 0.9) the camera goes 85% of the way to it. wide: the shot inside starts three times as
 *  far from what it looks at and comes to its own pose by u 0.15. */
export function zoomPose(cam, u, { into, wide } = {}) {
  const ease = (x) => x * x * (3 - 2 * x);
  if (into && u > 0.9) {
    const k = 0.85 * ease(Math.min(1, (u - 0.9) / 0.1));
    return { pos: cam.pos.map((v, i) => v + (into[i] - v) * k), look: cam.look.map((v, i) => v + (into[i] - v) * k) };
  }
  if (wide && u < 0.15) {
    const s = 1 + 2 * (1 - ease(Math.max(0, u) / 0.15));
    return { pos: cam.pos.map((v, i) => cam.look[i] + (v - cam.look[i]) * s), look: cam.look };
  }
  return cam;
}

/** The pairs of boxes ({id, x0, y0, x1, y1}) that cover each other. */
export function clashes(boxes) {
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).map((b) => [a.id, b.id]));
}

/** The camera at time t between keys [{t, pos, look}], eased; before the first and after the last it holds still. */
export function poseAt(keys, t) {
  const next = keys.findIndex((k) => k.t > t);
  const b = keys[next < 0 ? keys.length - 1 : next];
  const a = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)];
  const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  const e = u * u * (3 - 2 * u);
  const mix = (p, q) => p.map((v, i) => v + (q[i] - v) * e);
  return { pos: mix(a.pos, b.pos), look: mix(a.look, b.look) };
}

/** Which shot is on screen at t and how far through it (0 to 1). A line runs from its start to the next line's start (the
 * last to dur); the shots of one line split that evenly. The app times its stills by the same rule. */
/** When shot i begins (seconds) and how long it lasts: its line's time, shared evenly by the shots on that line. */
export function shotSpan(shots, starts, dur, i) {
  const s = shots[i], from = starts[s.line] ?? 0;
  const begins = Object.values(starts).sort((a, b) => a - b);
  const mine = shots.filter((x) => x.line === s.line);
  const each = ((begins.find((b) => b > from) ?? dur) - from) / mine.length;
  return { from: from + each * mine.indexOf(s), each };
}

export function shotAt(shots, starts, dur, t) {
  const spans = shots.map((_, i) => shotSpan(shots, starts, dur, i));
  const next = spans.findIndex((x) => x.from > t);
  const index = next < 0 ? spans.length - 1 : Math.max(0, next - 1);
  const { from, each } = spans[index];
  return { index, u: Math.max(0, Math.min(1, (t - from) / each)), since: Math.max(0, t - from), each };
}
