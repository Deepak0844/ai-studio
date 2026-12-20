// Where labels and the camera go. No Three.js here, so it can be tested on its own. Pixels; frames depend only on t.

/** A label's centre, moved so it is whole inside the frame and above the captions (the lower quarter). */
export function clampTag({ x, y, w, h }, { W, H }) {
  const m = 0.02 * W;
  return {
    x: w > W - 2 * m ? W / 2 : Math.max(w / 2 + m, Math.min(W - w / 2 - m, x)),
    y: Math.max(h / 2 + m, Math.min(0.74 * H - h / 2, y)),
  };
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
