// READY PLACE (code): a car's front wheel, seen from outside with the wheel's face cut away. Metres, y up, the car's
// front at +x, its outside at +z. Front part (sharp): the stand point is the hub centre (stand [0, 0.33, 0]); around it
// the tyre's inner half and the rim ring (radius 0.2 to 0.33 m, cut faces towards you), the steering knuckle 0.06 m
// behind the hub with its strut, spring, lower arm and tie rod, the wheel-arch liner behind, the car's front wing with
// the arch, door seam, sill, headlight and bumper, the road under the tyre. Far part (soft): kerb, footpath, houses.
// Build only what mounts on the hub (a disc, a caliper, a drum, a hub) and what it is joined to.
import { tools } from "./ready-kit.js";

export const HUB = [0, 0.33, 0];

export default function carWheel() {
  const { THREE, scene, far, M, mesh, box, rod, rnd } = tools(31);
  const [, cy] = HUB;
  const named = (o, name) => { o.name = name; return o; };
  const group = (name, parent = scene) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };
  const paint = M("#2f5f8a", 0.35, 0.15), trim = M("#1d1f22", 0.6), chrome = M("#d9dde2", 0.2, 0.9);
  const rubber = M("#1b1c1e", 0.85), cutRubber = M("#4a4d52", 0.8), cutMetal = M("#c9ced4", 0.35, 0.6), steel = M("#9aa1a8", 0.35, 0.7), cast = M("#5a5f66", 0.55, 0.4);

  // the road, under the tyre
  mesh(new THREE.BoxGeometry(6, 0.04, 4), M("#3b3d40", 0.95), 0, -0.02, 0, scene, false).name = "road";

  // the wheel, its outer face cut away: the tyre's inner half and the rim barrel, cut faces towards the camera. It is built in
  // four quarters (front, top, back, bottom: places/index.json gives each its role), so a close view opens only the quarter in
  // its way. An angle phi is round the hub from +x (the car's front), turning up.
  const wheel = group("wheel");
  const QUARTERS = [["wheel-front", -Math.PI / 4], ["wheel-top", Math.PI / 4], ["wheel-back", (3 * Math.PI) / 4], ["wheel-bottom", (5 * Math.PI) / 4]];
  const Q = Math.PI / 2;
  for (const [name, phi] of QUARTERS) {
    const part = group(name, wheel);
    // a cylinder stood on its side (rotation.x = PI/2) starts its theta at phi - PI/2; a ring turned about y runs the other way
    const ring = (r0, r1, z0, z1, mat, cut) => {
      const outer = mesh(new THREE.CylinderGeometry(r1, r1, z1 - z0, 16, 1, true, phi + Q, Q), mat, 0, cy, (z0 + z1) / 2, part); outer.rotation.x = Math.PI / 2;
      const inner = mesh(new THREE.CylinderGeometry(r0, r0, z1 - z0, 16, 1, true, phi + Q, Q), mat, 0, cy, (z0 + z1) / 2, part); inner.rotation.x = Math.PI / 2;
      inner.material = mat.clone(); inner.material.side = THREE.BackSide;
      const back = mesh(new THREE.RingGeometry(r0, r1, 16, 1, Math.PI - phi - Q, Q), mat, 0, cy, z0, part); back.rotation.y = Math.PI;
      const face = mesh(new THREE.RingGeometry(r0, r1, 16, 1, phi, Q), cut, 0, cy, z1, part); // the cut face
      // the quarter's two ends, in the cut colour: when the quarter beside it opens, the wheel reads as cut, never hollow
      for (const [a, side] of [[phi, 1], [phi + Q, -1]]) {
        const radial = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), along = new THREE.Vector3(0, 0, side);
        const end = mesh(new THREE.PlaneGeometry(r1 - r0, z1 - z0), cut, ((r0 + r1) / 2) * radial.x, cy + ((r0 + r1) / 2) * radial.y, (z0 + z1) / 2, part);
        end.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(radial, along, radial.clone().cross(along)));
      }
      return { outer, inner, back, face };
    };
    named(ring(0.215, 0.33, -0.075, 0.02, rubber, cutRubber).outer, "tyre");
    for (let i = 0; i < 4; i++) { // tread grooves round the tyre
      const t = mesh(new THREE.TorusGeometry(0.331, 0.004, 6, 16, Q), M("#0f1011", 0.9), 0, cy, -0.065 + i * 0.022, part);
      t.rotation.z = phi; t.castShadow = false;
    }
    named(ring(0.19, 0.215, -0.07, 0.02, steel, cutMetal).outer, "rim");
    const flange = mesh(new THREE.TorusGeometry(0.215, 0.008, 10, 16, Q), chrome, 0, cy, -0.07, part); flange.rotation.z = phi; flange.name = "rim-flange";
  }

  // the steering knuckle behind the hub, and what holds it to the car: strut with spring, lower arm, tie rod
  const knuckle = group("knuckle");
  box(0.1, 0.24, 0.04, cast, 0, cy, -0.06, 0.015, knuckle);
  box(0.07, 0.07, 0.05, cast, 0, cy + 0.15, -0.075, 0.012, knuckle);   // upper ear, clamps the strut
  box(0.06, 0.05, 0.05, cast, 0, cy - 0.15, -0.07, 0.012, knuckle);    // lower ear, the ball joint
  box(0.1, 0.035, 0.04, cast, 0.09, cy - 0.03, -0.075, 0.01, knuckle); // steering arm, forward
  const strut = group("strut");
  const top = [0, cy + 0.6, -0.24], foot = [0, cy + 0.16, -0.085];
  rod(foot, [0, cy + 0.36, -0.15], 0.026, M("#2a2d31", 0.5, 0.4), strut);           // damper body
  rod([0, cy + 0.36, -0.15], top, 0.009, chrome, strut);                            // piston rod
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 90 }, (_, i) => {
    const k = i / 89, a = k * Math.PI * 2 * 6, y = 0.3 + k * 0.24, z = -0.13 - k * 0.09;
    return new THREE.Vector3(Math.cos(a) * 0.055, cy - 0.33 + y + 0.33, z + Math.sin(a) * 0.055);
  })), 240, 0.008, 8), M("#b8322a", 0.45, 0.3));
  coil.castShadow = true; coil.name = "spring"; strut.add(coil);
  box(0.16, 0.02, 0.14, steel, 0, cy + 0.29, -0.13, 0.006, strut);                  // lower spring seat
  box(0.16, 0.02, 0.14, steel, 0, cy + 0.57, -0.22, 0.006, strut);                  // upper seat, into the body
  const arm = group("lower-arm");
  rod([0, cy - 0.16, -0.075], [-0.12, cy - 0.19, -0.5], 0.014, cast, arm);
  rod([0, cy - 0.16, -0.075], [0.16, cy - 0.19, -0.48], 0.014, cast, arm);
  rod([0.13, cy - 0.03, -0.08], [0.15, cy - 0.02, -0.5], 0.009, steel, group("tie-rod"));

  // the wheel arch: a dark liner round the top of the wheel, and the car's front wing with the arch cut in it
  const liner = mesh(new THREE.CylinderGeometry(0.385, 0.385, 0.34, 48, 1, true, Math.PI * 0.38, Math.PI * 1.24), M("#232528", 0.9), 0, cy, -0.02);
  liner.rotation.x = Math.PI / 2; liner.material.side = THREE.DoubleSide; liner.name = "arch-liner";
  const R = 0.4, sill = 0.2, dx = Math.sqrt(R * R - (cy - sill) ** 2), a = Math.asin((cy - sill) / R);
  const sh = new THREE.Shape();
  sh.moveTo(-1.5, sill); sh.lineTo(-dx, sill);
  sh.absarc(0, cy, R, Math.PI + a, -a, true);
  sh.lineTo(1.05, sill); sh.lineTo(1.12, 0.62); sh.lineTo(1.0, 0.86); sh.lineTo(-1.5, 0.92); sh.closePath();
  const wing = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 48 }), paint, 0, 0, 0.13);
  wing.name = "body";
  // the arch is the circle above the sill: from -a round the top to PI + a
  const lip = mesh(new THREE.TorusGeometry(R + 0.006, 0.012, 8, 48, Math.PI + 2 * a), trim, 0, cy, 0.185);
  lip.rotation.z = -a; lip.name = "arch-lip";
  box(0.012, 0.6, 0.012, M("#16181b", 0.7), -0.62, 0.58, 0.19, 0.004);              // door seam
  box(0.9, 0.09, 0.07, trim, -1.05, sill + 0.02, 0.15, 0.02);                       // sill
  box(0.2, 0.025, 0.03, M("#d9a21b", 0.4), 0.72, 0.62, 0.19, 0.008);                // side indicator
  const lamp = mesh(new THREE.SphereGeometry(0.11, 24, 12), M("#f2f4f6", 0.15, 0.2, { emissive: "#fff8e0", emissiveIntensity: 0.25 }), 0.95, 0.72, 0.1);
  lamp.scale.set(1.2, 0.45, 0.6); lamp.name = "headlight";
  box(0.2, 0.26, 0.36, trim, 1.12, 0.33, 0.02, 0.05);                                // bumper corner

  // far: kerb, footpath, a wall and houses down the street
  box(6, 0.15, 0.25, M("#9c9a94", 0.9), 0, 0.075, -1.4, 0.02, far);
  mesh(new THREE.BoxGeometry(6, 0.14, 1.6), M("#b7a98f", 0.95), 0, 0.07, -2.3, far, false);
  for (let i = 0; i < 5; i++) {
    mesh(new THREE.BoxGeometry(1.4 + rnd(), 1.6 + rnd() * 1.2, 1.2), M(["#e9c9a8", "#f0e4b8", "#d9c9b4", "#e6b5b0"][i % 4], 0.9), -3 + i * 1.5, 0.9, -3.6 - rnd() * 0.6, far, false);
  }
  const tree = mesh(new THREE.SphereGeometry(0.8, 16, 12), M("#4f7a3a", 1), 1.6, 1.9, -3.2, far, false); tree.scale.y = 0.85;
  return { near: scene, far };
}
