// Where the camera is at time t, between the views you give: {t, at: [x, y, z], dist, yaw, lift} (angles in radians).
export function pathAt(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1] ?? a;
  const raw = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0, f = raw * raw * (3 - 2 * raw); // eases in and out
  const mix = (x, y) => x + (y - x) * f;
  return {
    at: a.at.map((v, k) => mix(v, b.at[k])),
    dist: a.dist * Math.pow(b.dist / a.dist, f),
    yaw: mix(a.yaw, b.yaw),
    lift: Math.max(0.04, mix(a.lift, b.lift)),
  };
}
