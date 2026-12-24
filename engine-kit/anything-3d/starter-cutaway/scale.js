// Very small and very big things. The storyboard gives real sizes in metres; the app builds each object, place and shot at
// a power of ten (app/board.js scales) so it is a few units across.
//   import * as scale from "./app/scale.js";   import board from "./app/board.js";
//   scale.toShot(w.group, board.scales.objects.grain, board.scales.shots.s03)   // an object shown at its shot's scale
//   scale.sizeCue(f, group, { real: 1e-5, scale: board.scales.shots.s03, at: [x, y, z], kind: "bar" })   // returns { group }
//       beside a subject under 1 mm or over 100 m in life: kind "bar" is a white bar with its real length ("5 µm"),
//       kind "hair" a hair 70 µm thick, for a subject from 10 µm to 1 mm. at: where the bar's left end sits, in group's frame.
//   scale.realLabel(m)  a real length as words: 1e-5 -> "10 µm", 150 -> "150 m"
//   scale.niceLength(m) the largest 1, 2 or 5 times a power of ten that is no more than m

const UNITS = [[1e-6, 1e-9, "nm"], [1e-4, 1e-6, "µm"], [1e-2, 1e-3, "mm"], [1, 1e-2, "cm"], [1e3, 1, "m"], [Infinity, 1e3, "km"]];
const HAIR = 70e-6;

/** A real length in metres as words, to two figures, in the unit that reads best. @param {number} m */
export function realLabel(m) {
  const [, unit, name] = UNITS.find(([below]) => m < below);
  return `${Number((m / unit).toPrecision(2))} ${name}`;
}

/** The largest 1, 2 or 5 times a power of ten that is no more than m. @param {number} m */
export function niceLength(m) {
  const e = Math.floor(Math.log10(m) + 1e-9), unit = Number(`1e${e}`), lead = m / unit + 1e-9;
  return Number(`${lead >= 5 ? 5 : lead >= 2 ? 2 : 1}e${e}`);
}

/** Shows an object built at scale `from` at its shot's scale `to`. */
export function toShot(group, from, to) {
  group.scale.multiplyScalar(to / from);
  return group;
}

/** A size cue beside a subject `real` metres across in life, in a shot built at `scale`. */
export function sizeCue(f, parent, { real, scale, at = [0, 0, 0], kind = "bar" }) {
  const { THREE } = f;
  const group = new THREE.Group();
  group.position.set(...at);
  group.userData.sizeCue = { real };
  parent.add(group);
  let text, mid;
  if (kind === "hair") {
    const r = (HAIR / 2) * scale, long = Math.max(3 * real, 6 * HAIR) * scale; // always long and thin, beside a tiny subject too
    const hair = new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, 24), new THREE.MeshStandardMaterial({ color: "#3a2618", roughness: 0.45 }));
    hair.rotation.z = Math.PI / 2;
    hair.position.set(long / 2, r, 0);
    group.add(hair);
    text = "a hair";
    mid = [long / 2, 2 * r, 0];
  } else {
    const length = niceLength(real / 2), bar = length * scale, thick = bar / 30;
    const white = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.35, roughness: 0.5 });
    const rod = new THREE.Mesh(new THREE.BoxGeometry(bar, thick, thick), white);
    rod.position.set(bar / 2, thick / 2, 0);
    group.add(rod);
    for (const x of [thick / 2, bar - thick / 2]) { // inside the ends: the bar is exactly its length
      const tick = new THREE.Mesh(new THREE.BoxGeometry(thick, bar / 8, thick), white);
      tick.position.set(x, bar / 16, 0);
      group.add(tick);
    }
    text = realLabel(length);
    mid = [bar / 2, bar / 8, 0];
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  group.updateWorldMatrix(true, true);
  f.label?.(text, group.localToWorld(new THREE.Vector3(...mid)), { dx: 0, dy: -90 });
  return { group };
}
