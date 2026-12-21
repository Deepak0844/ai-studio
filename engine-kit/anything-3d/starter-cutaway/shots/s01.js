// The example of the finish wanted: a seat belt's lock, cut open inside a car. Study how it is made, not what it shows:
// a large subject filling the frame; rounded and turned shapes with screws, rings and ridges; paint, chrome, brass, cloth
// and dark rubber side by side; a see-through cover; thick arrows for movement; a soft, real place behind.
// One shot: build it, say where the camera is. No movement until the stills are approved.
export function place({ f, group, far, look }) {
  const { THREE, mats } = f, V = (a) => new THREE.Vector3(...a);
  const teal = mats.paint(look.mats.main), yellow = mats.paint(look.mats.accent), orange = mats.paint("#ee6c1f");
  const cloth = mats.paint("#8a5a3c"), lining = mats.paint("#d9d2c3"), trim = mats.paint("#2f3b42"), strap = mats.paint("#2b353b");
  const back = (w, h, d, m, x, y, z, r = 0.2) => f.box(w, h, d, m, x, y, z, r, far);

  // the place: a door pillar, roof lining, sill, a seat and the steering wheel, all soft behind
  back(2.6, 16, 0.8, trim, -1.6, 0, -3.2, 0.5);
  back(16, 2.2, 1, lining, 0, 7.4, -3, 0.6);
  back(16, 4.6, 1, trim, 0, -5.6, -3.6, 0.5);
  back(16, 0.45, 1.3, mats.chrome, 0, -3.25, -3.4);
  back(2.6, 5.6, 1.4, cloth, 3.3, -2.4, -2, 0.9);
  back(1.7, 1.5, 1, cloth, 3.3, 1.5, -2.1, 0.6);
  for (const x of [-0.6, 0.6]) f.cyl(0.12, 1, mats.chrome, 3.3 + x, 0.6, -2.1, far);
  f.ring(2, 0.24, mats.dark, 1.5, -5, -1, far);
  f.disc(0.62, 0.4, trim, 1.5, -5, -1, far);

  const lock = new THREE.Group();
  group.add(lock);
  // the housing: a back plate with screws and a see-through cover
  f.box(5, 5, 0.3, teal, 0, 0, -1.05, 0.14, lock);
  for (const [x, y] of [[-2.2, 2.2], [2.2, 2.2], [-2.2, -2.2], [2.2, -2.2]]) f.screw(x, y, -0.84, lock);
  const cover = f.box(5, 5, 1.9, mats.ghost, 0, 0, 0.12, 0.25, lock);
  f.outline(cover);
  // the spool of belt: many thin rings read as wound cloth
  for (let r = 0.42, i = 0; r < 1.42; r += 0.09, i++) f.ring(r, 0.046, mats.paint(i % 2 ? "#39464d" : "#56646b"), -0.35, 0.55, -0.35, lock);
  f.disc(0.38, 1.2, mats.chrome, -0.35, 0.55, -0.25, lock);
  f.ring(1.5, 0.07, mats.chrome, -0.35, 0.55, -0.35, lock);
  // the toothed wheel on the shaft
  f.gear(1.05, 18, 0.3, mats.brass, -0.35, 0.55, 0.42, lock);
  f.disc(0.2, 0.5, mats.chrome, -0.35, 0.55, 0.55, lock);
  f.box(0.26, 0.08, 0.05, mats.dark, -0.35, 0.55, 0.82, 0.02, lock);
  // the belt leaving the spool, with stitching
  f.box(0.2, 5.6, 0.9, strap, -1.83, 3.3, -0.35, 0.06, lock);
  for (let y = 1.1; y < 6; y += 0.28) f.box(0.03, 0.05, 0.7, yellow, -1.71, y, -0.35, 0.01, lock);
  // a ball in a turned cup, and the lever it pushes
  const cup = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.3, 0.02], [0.52, 0.2], [0.6, 0.42], [0.52, 0.42], [0.44, 0.24], [0.25, 0.12], [0, 0.1]].map((a) => new THREE.Vector2(...a)), 64), teal);
  cup.position.set(0.95, -1.92, 0.55);
  lock.add(cup);
  f.ball(0.33, mats.chrome, 1.02, -1.52, 0.55, lock);
  f.box(1.45, 0.2, 0.3, orange, 0.62, -0.88, 0.55, 0.09, lock).rotation.z = 0.52;
  f.box(0.22, 0.45, 0.3, orange, 0.06, -1.05, 0.55, 0.08, lock).rotation.z = 0.5;
  f.disc(0.17, 0.5, mats.chrome, 1.3, -0.5, 0.55, lock);
  // thick arrows say what moves what
  f.arrow([[1.9, -1.55, 0.7], [1.45, -1.55, 0.7]], yellow, 0.06, lock);
  f.arrow([[-0.02, -0.95, 0.9], [-0.1, -0.55, 0.9], [-0.18, -0.34, 0.9]], yellow, 0.06, lock);
  f.label("Steel ball", V([1.15, -1.6, 0.8]), { dx: 90, dy: 130 });
  f.label("Lever", V([0.55, -0.9, 0.75]), { dx: 210, dy: 20 });
  f.label("Toothed wheel", V([0.4, 1.25, 0.6]), { dx: -70, dy: -165 });
  f.gauge("Pull").set(0.92);
  return { camera: { pos: [3.6, 2.3, 19], look: [0, 0.2, 0] }, headline: "Why it locks", focus: [cover] };
}
