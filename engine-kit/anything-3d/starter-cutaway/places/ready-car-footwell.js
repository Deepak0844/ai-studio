// READY PLACE (code): the driver's footwell of a car, seen from the open door. Metres, y up, the car's front at -z.
// Front part (sharp): the floor at the stand point (stand [0, 0, 0], under where the pedals hang), a ribbed rubber mat,
// a sloping toe board rising to the firewall 0.5 m ahead, the firewall with a cut-open window (x -0.25 to 0.2, y 0.28 to
// 0.66) through which what is fixed on its engine side shows, the dashboard's underside 0.75 m up with the steering
// column, the centre tunnel at the right (+x), the A-pillar base and door sill at the left. On the engine side of the
// firewall (-z): the cowl along its top, the inner wing and strut tower at the left, a frame rail and the undertray low
// down, the engine block at the right, so a camera there (index.json "sides": engine) sees what is bolted to the firewall.
// The driver's seat behind (SEAT: the middle of its cushion's top, for P.sitOn), close enough that a kit person's foot
// reaches a pedal. Far part (soft): the radiator at the front. A pedal box hangs from the firewall under the dash:
// build only it and what it is joined to (a pushrod, a booster, a master cylinder through the window).
import { tools } from "./ready-kit.js";

export const FIREWALL_Z = -0.5;
export const WINDOW = { x: [-0.25, 0.2], y: [0.28, 0.66] };
export const SEAT = [-0.11, 0.3, 0.47];

export default function carFootwell() {
  const { THREE, scene, far, M, mesh, box, rod } = tools(37);
  const named = (o, name) => { o.name = name; return o; };
  const carpet = M("#5a5e64", 0.95), mat = M("#2a2c30", 0.85), panel = M("#2f5f8a", 0.4, 0.2), cut = M("#e6dfd2", 0.7);
  const dash = M("#3a3d42", 0.6), plastic = M("#4a4e54", 0.55), z0 = FIREWALL_Z;

  // floor, mat and the toe board up to the firewall
  named(box(1.3, 0.04, 1.3, carpet, -0.05, -0.02, 0.15, 0.01), "floor");
  named(box(0.46, 0.012, 0.46, mat, -0.05, 0.006, 0.12, 0.004), "floor-mat");
  for (let i = 0; i < 6; i++) box(0.4, 0.006, 0.012, M("#141517", 0.9), -0.05, 0.015, -0.06 + i * 0.07, 0.002);
  // from the floor 0.3 m before the firewall up to its foot, 0.22 m high
  const toe = box(1.1, 0.03, Math.hypot(0.3, 0.22), carpet, -0.05, 0.11, z0 + 0.15, 0.01); toe.rotation.x = Math.atan2(0.22, 0.3); toe.name = "toe-board";

  // the firewall, cut open where things pass to the engine side: four panels round the window and its cut edge
  const fw = new THREE.Group(); fw.name = "firewall"; scene.add(fw);
  const [x0, x1] = WINDOW.x, [y0, y1] = WINDOW.y, X = [-0.62, 0.66], Y = [0, 0.95];
  const part = (xa, xb, ya, yb) => box(xb - xa, yb - ya, 0.025, panel, (xa + xb) / 2, (ya + yb) / 2, z0, 0.004, fw);
  part(X[0], x0, Y[0], Y[1]); part(x1, X[1], Y[0], Y[1]); part(x0, x1, Y[0], y0); part(x0, x1, y1, Y[1]);
  for (const [w, h, x, y] of [[x1 - x0, 0.012, (x0 + x1) / 2, y0], [x1 - x0, 0.012, (x0 + x1) / 2, y1], [0.012, y1 - y0, x0, (y0 + y1) / 2], [0.012, y1 - y0, x1, (y0 + y1) / 2]]) box(w, h, 0.03, cut, x, y, z0, 0.002, fw);
  for (const [x, y] of [[-0.12, 0.36], [0.07, 0.36], [-0.12, 0.58], [0.07, 0.58]]) mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), M("#c9ccd0", 0.3, 0.8), x, y, z0 + 0.018, fw).rotation.x = Math.PI / 2; // studs that hold a pedal box

  // dashboard: its underside over the pedals, the steering column coming out of it towards the seat
  named(box(1.25, 0.12, 0.62, dash, -0.02, 0.81, z0 + 0.3, 0.03), "dashboard");
  box(1.25, 0.05, 0.04, plastic, -0.02, 0.74, z0 + 0.6, 0.015);
  named(rod([0, 0.78, z0 + 0.42], [0, 0.9, z0 + 0.76], 0.045, plastic), "steering-column");

  // centre tunnel at the right, A-pillar base and the door sill at the left
  named(box(0.32, 0.3, 1.25, carpet, 0.5, 0.15, 0.1, 0.06), "tunnel");
  named(box(0.08, 0.95, 0.12, M("#2f5f8a", 0.35, 0.15), -0.66, 0.475, z0 + 0.04, 0.02), "a-pillar");
  named(box(0.12, 0.12, 1.3, M("#2b2d31", 0.6), -0.66, 0.06, 0.15, 0.02), "door-sill");

  // the engine side: open to a camera there, with nothing round it (a box over the whole bay hid the cylinder)
  const bay = M("#3b3f45", 0.6, 0.3), metal = M("#6b7079", 0.45, 0.6);
  named(box(1.28, 0.04, 0.26, panel, 0.02, 0.97, z0 - 0.13, 0.01), "cowl");
  named(box(0.03, 0.65, 1.0, panel, -0.62, 0.52, z0 - 0.55, 0.01), "inner-fender");
  named(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.32, 20), panel, -0.47, 0.7, z0 - 0.55), "strut-tower");
  named(box(0.08, 0.1, 1.0, bay, -0.5, 0.15, z0 - 0.55, 0.01), "frame-rail");
  named(box(1.3, 0.02, 1.0, M("#1e2023", 0.9), 0, 0.03, z0 - 0.55, 0.005), "undertray");
  const engine = new THREE.Group(); engine.name = "engine"; scene.add(engine);
  box(0.5, 0.42, 0.5, bay, 0.34, 0.45, z0 - 0.58, 0.04, engine);
  box(0.46, 0.06, 0.4, metal, 0.34, 0.69, z0 - 0.58, 0.02, engine);
  // the driver's seat: a base, the cushion (its top at SEAT) and the back, leaning a little
  const seat = new THREE.Group(); seat.name = "seat"; scene.add(seat);
  const cloth = M("#33363b", 0.9), [sx, sy, sz] = SEAT;
  box(0.36, sy - 0.1, 0.36, M("#1f2124", 0.7), sx, (sy - 0.1) / 2, sz, 0.02, seat);
  box(0.5, 0.1, 0.48, cloth, sx, sy - 0.05, sz, 0.04, seat);
  box(0.5, 0.62, 0.1, cloth, sx, sy + 0.3, sz + 0.28, 0.04, seat).rotation.x = -0.18;
  // far: the radiator at the front of the bay
  box(0.9, 0.5, 0.06, M("#2a2c2f", 0.8), 0, 0.5, z0 - 1.35, 0.02, far);
  return { near: scene, far };
}
