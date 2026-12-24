// Smooth noise, for lumps and colour that vary over a surface without a pattern you can see.
//   import { noise3, fbm3 } from "../app/noise.js";
//   noise3(x, y, z)          smooth value noise, 0 to 1 (the same numbers every run)
//   fbm3(x, y, z, octaves)   noise3 summed finer and fainter (each octave 2.03x finer, half as strong), 0 to 1
// Scale the point to set the size of the lumps: noise3(x * 40, y * 40, z * 40) has lumps about 1/40 m across.

function hash3(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
const fade = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/** Smooth value noise, 0 to 1. */
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  return mix(
    mix(mix(c(0, 0, 0), c(1, 0, 0), fx), mix(c(0, 1, 0), c(1, 1, 0), fx), fy),
    mix(mix(c(0, 0, 1), c(1, 0, 1), fx), mix(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

/** Noise summed over octaves, each 2.03x finer and half as strong, kept to 0 to 1. */
export function fbm3(x, y, z, octaves = 4) {
  let s = 0, a = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise3(x, y, z);
    total += a;
    x *= 2.03; y *= 2.03; z *= 2.03;
    a *= 0.5;
  }
  return s / total;
}
