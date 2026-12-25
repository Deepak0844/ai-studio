// READY PLACE (code): the driver's footwell of a car, seen from the open door. Metres, y up, the car's front at -z.
// Front part (sharp): the floor at the stand point (stand [0, 0, 0], under where the pedals hang), a ribbed rubber mat,
// a sloping toe board rising to the firewall 0.5 m ahead, the firewall with a cut-open window (x -0.25 to 0.2, y 0.28 to
// 0.66) through which what is fixed on its engine side shows, the dashboard's underside 0.75 m up with the steering
// column, the centre tunnel at the right (+x), the A-pillar base and door sill at the left. On the engine side of the
// firewall (-z): the cowl along its top, the inner wing and strut tower at the left, a frame rail and the undertray low
// down, the engine block at the right, so a camera there (index.json "sides": engine) sees what is bolted to the firewall.
// The driver's seat behind (SEAT: the middle of its cushion's top, for P.sitOn), close enough that a kit person's foot
// reaches a pedal. Round it the rest of the car, so no shot looks into empty sky: the dash's right half, the passenger's and
// the back seat, the shut passenger door, the driver's door swung open, the screen frame and roof rails (the roof is cut away), and the rest of the engine
// bay; each is a cover that opens for a camera it stands before. Far part (soft): the radiator, and a street all round. A pedal box hangs from the firewall under the dash:
// build only it and what it is joined to (a pushrod, a booster, a master cylinder through the window).
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tools } from "./ready-kit.js";

export const FIREWALL_Z = -0.5;
export const WINDOW = { x: [-0.25, 0.2], y: [0.28, 0.66] };
export const SEAT = [-0.11, 0.3, 0.47];

/** The street's hundreds of blocks as one mesh a colour: every shot draws them, and nobody opens or names one. */
function joined(THREE, group) {
  group.updateMatrixWorld(true);
  const byColor = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const key = o.material.color.getHexString(), had = byColor.get(key) ?? { material: o.material, parts: [] };
    had.parts.push((o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld));
    byColor.set(key, had);
  });
  const out = new THREE.Group();
  for (const { material, parts } of byColor.values()) out.add(new THREE.Mesh(mergeGeometries(parts), material));
  return out;
}

export default function carFootwell() {
  const { THREE, scene, far, M, mesh, box, rod, rnd } = tools(37);
  const named = (o, name) => { o.name = name; return o; };
  const carpet = M("#5a5e64", 0.95), mat = M("#2a2c30", 0.85), panel = M("#2f5f8a", 0.4, 0.2), cut = M("#e6dfd2", 0.7);
  const dash = M("#3a3d42", 0.6), plastic = M("#4a4e54", 0.55), z0 = FIREWALL_Z;

  const group = (name) => { const g = new THREE.Group(); g.name = name; scene.add(g); return g; };
  const tube = (points, r, mat, parent) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 32, r, 10), mat, 0, 0, 0, parent);

  // floor, mat and the toe board up to the firewall
  named(box(2.4, 0.04, 2.5, carpet, 0.5, -0.02, 0.75, 0.01), "floor");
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
  named(box(0.12, 0.12, 2.5, M("#2b2d31", 0.6), -0.66, 0.06, 0.75, 0.02), "door-sill");

  // the engine side: open to a camera there, with nothing round it (a box over the whole bay hid the cylinder)
  const bay = M("#3b3f45", 0.6, 0.3), metal = M("#6b7079", 0.45, 0.6);
  named(box(1.28, 0.04, 0.26, panel, 0.02, 0.97, z0 - 0.13, 0.01), "cowl");
  // the inner wing: its panel down to the rail, pressed ribs, a taped loom in clips, bolts, a fuse box and the washer bottle
  const wing = group("inner-fender"), lit = M("#3d74a6", 0.4, 0.2), bolt = M("#c9ccd0", 0.3, 0.8), loom = M("#1b1d20", 0.7);
  box(0.03, 0.72, 1.25, panel, -0.62, 0.49, z0 - 0.66, 0.01, wing);
  for (let i = 0; i < 7; i++) box(0.012, 0.3, 0.05, lit, -0.602, 0.4, z0 - 0.16 - i * 0.17, 0.006, wing);
  box(0.012, 0.03, 1.2, lit, -0.602, 0.6, z0 - 0.66, 0.006, wing);
  tube([[-0.594, 0.4, z0 - 0.06], [-0.59, 0.38, z0 - 0.35], [-0.59, 0.39, z0 - 0.7], [-0.59, 0.37, z0 - 1.2]], 0.011, loom, wing);
  const copper = M("#b9764a", 0.35, 0.6);
  for (const y of [0.3, 0.325]) tube([[-0.596, y, z0 - 0.04], [-0.596, y, z0 - 0.62], [-0.596, y - 0.03, z0 - 0.74], [-0.596, y - 0.03, z0 - 1.24]], 0.0045, copper, wing);
  for (let i = 0; i < 6; i++) {
    box(0.014, 0.034, 0.016, M("#3b3f45", 0.6), -0.596, 0.385, z0 - 0.1 - i * 0.2, 0.004, wing);
    box(0.012, 0.05, 0.014, M("#3b3f45", 0.6), -0.598, i > 2 ? 0.283 : 0.313, z0 - 0.08 - i * 0.2, 0.004, wing);
    mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 6), bolt, -0.602, 0.21, z0 - 0.12 - i * 0.2, wing).rotation.z = Math.PI / 2;
  }
  box(0.1, 0.09, 0.18, loom, -0.555, 0.74, z0 - 0.98, 0.012, wing);
  box(0.104, 0.02, 0.184, M("#f2b51f", 0.6), -0.555, 0.79, z0 - 0.98, 0.006, wing);
  box(0.09, 0.2, 0.14, M("#e9eef0", 0.35), -0.555, 0.72, z0 - 1.2, 0.03, wing);
  mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.025, 20), M("#2c78c4", 0.5), -0.555, 0.83, z0 - 1.2, wing);
  named(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.32, 20), panel, -0.47, 0.7, z0 - 0.55), "strut-tower");
  const rail = group("frame-rail");
  box(0.08, 0.1, 1.0, M("#5f7f9a", 0.45, 0.25), -0.5, 0.15, z0 - 0.55, 0.01, rail);
  for (let i = 0; i < 6; i++) {
    box(0.006, 0.03, 0.07, M("#22303c", 0.8), -0.459, 0.15, z0 - 0.13 - i * 0.16, 0.003, rail);
    mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), M("#c9ccd0", 0.3, 0.8), -0.475, 0.203, z0 - 0.08 - i * 0.2, rail);
  }
  const tray = group("undertray");
  box(1.3, 0.02, 1.25, M("#4a4f55", 0.9), 0, 0.03, z0 - 0.66, 0.005, tray);
  for (let i = 0; i < 9; i++) box(1.2, 0.014, 0.03, M("#61676e", 0.85), 0, 0.044, z0 - 0.14 - i * 0.13, 0.005, tray);
  const engine = new THREE.Group(); engine.name = "engine"; scene.add(engine);
  box(0.5, 0.42, 0.5, bay, 0.34, 0.45, z0 - 0.58, 0.04, engine);
  box(0.46, 0.06, 0.4, metal, 0.34, 0.69, z0 - 0.58, 0.02, engine);
  for (let i = 0; i < 5; i++) box(0.4, 0.014, 0.03, bay, 0.34, 0.726, z0 - 0.42 - i * 0.08, 0.005, engine);
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 20), M("#f2b51f", 0.5), 0.2, 0.745, z0 - 0.58, engine);
  for (const y of [0.32, 0.5]) mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 28), metal, 0.34, y, z0 - 0.85, engine).rotation.x = Math.PI / 2;
  tube([[0.42, 0.62, z0 - 0.8], [0.45, 0.72, z0 - 1.0], [0.3, 0.68, z0 - 1.28]], 0.026, loom, engine);

  // the rest of the bay: the other wing, battery, coolant tank, air box and the panel the lamps sit in
  const rest = group("engine-bay");
  box(0.03, 0.8, 1.3, panel, 1.64, 0.47, z0 - 0.68, 0.01, rest);
  mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.32, 20), panel, 1.5, 0.7, z0 - 0.55, rest);
  box(1.05, 0.95, 0.025, panel, 1.18, 0.475, z0, 0.004, rest);
  box(1.05, 0.04, 0.26, panel, 1.18, 0.97, z0 - 0.13, 0.01, rest);
  box(1.0, 0.02, 1.25, M("#1e2023", 0.9), 1.15, 0.03, z0 - 0.67, 0.005, rest);
  box(0.26, 0.2, 0.18, loom, 1.2, 0.52, z0 - 0.35, 0.012, rest);
  for (const [x, c] of [[1.12, "#d2352c"], [1.28, "#3b3f45"]]) mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.03, 16), M(c, 0.5), x, 0.635, z0 - 0.35, rest);
  box(0.2, 0.2, 0.16, M("#e3e7e2", 0.35), 1.42, 0.6, z0 - 0.95, 0.04, rest);
  box(0.36, 0.16, 0.3, bay, 0.95, 0.62, z0 - 0.8, 0.03, rest);
  tube([[0.78, 0.62, z0 - 0.75], [0.68, 0.7, z0 - 0.7], [0.56, 0.68, z0 - 0.62]], 0.04, loom, rest);
  box(2.3, 0.16, 0.06, panel, 0.51, 0.78, z0 - 1.3, 0.02, rest);
  for (const x of [-0.42, 1.44]) mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 24), loom, x, 0.62, z0 - 1.28, rest).rotation.x = Math.PI / 2;

  // the driver's seat: a base, the cushion (its top at SEAT) and the back, leaning a little
  const seat = new THREE.Group(); seat.name = "seat"; scene.add(seat);
  const cloth = M("#33363b", 0.9), [sx, sy, sz] = SEAT;
  box(0.36, sy - 0.1, 0.36, M("#1f2124", 0.7), sx, (sy - 0.1) / 2, sz, 0.02, seat);
  box(0.5, 0.1, 0.48, cloth, sx, sy - 0.05, sz, 0.04, seat);
  box(0.5, 0.62, 0.1, cloth, sx, sy + 0.3, sz + 0.28, 0.04, seat).rotation.x = -0.18;
  // the cabin round the footwell. Every part of it is a cover, and casts no shadow into the cabin.
  const trim = M("#8f877a", 0.85), pale = M("#d9d2c4", 0.9), cloth2 = M("#4d545d", 0.9);
  const seatAt = (g, x, z, w) => {
    box(w * 0.75, 0.2, 0.36, M("#1f2124", 0.7), x, 0.1, z, 0.02, g);
    box(w, 0.1, 0.48, cloth2, x, 0.25, z, 0.04, g);
    box(w, 0.62, 0.1, cloth2, x, 0.6, z + 0.28, 0.04, g).rotation.x = -0.18;
  };
  const right = group("dash-right");
  box(1.12, 0.12, 0.62, dash, 1.15, 0.81, z0 + 0.3, 0.03, right);
  box(1.12, 0.05, 0.04, plastic, 1.15, 0.74, z0 + 0.6, 0.015, right);
  box(0.46, 0.2, 0.03, plastic, 1.2, 0.62, z0 + 0.56, 0.02, right); // glove box
  box(0.12, 0.018, 0.012, bolt, 1.2, 0.68, z0 + 0.58, 0.005, right);
  box(0.26, 0.24, 0.05, M("#1b1d20", 0.4), 0.5, 0.6, z0 + 0.58, 0.02, right); // the middle panel, over the tunnel
  for (const x of [0.44, 0.56]) mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 20), bolt, x, 0.54, z0 + 0.61, right).rotation.x = Math.PI / 2;
  const other = group("passenger-seat");
  seatAt(other, 1.12, SEAT[2], 0.5);
  box(0.26, 0.16, 0.08, cloth2, 1.12, 1.02, SEAT[2] + 0.36, 0.03, other);
  const back = group("back-seat");
  seatAt(back, 0.5, 1.5, 2.1);
  box(2.2, 0.3, 0.06, trim, 0.5, 0.9, 1.96, 0.02, back);
  for (const x of [-0.1, 1.1]) box(0.26, 0.16, 0.08, cloth2, x, 1.02, 1.86, 0.03, back);
  /** A door, its hinge at the group's origin and its length along +z: skin, trim, armrest, handle, speaker, window frame. */
  const door = (g, inside) => {
    box(0.04, 0.8, 1.15, M("#2f5f8a", 0.35, 0.15), 0, 0.45, 0.58, 0.02, g);
    box(0.04, 0.66, 1.05, trim, inside * 0.035, 0.46, 0.58, 0.03, g);
    box(0.07, 0.05, 0.5, plastic, inside * 0.08, 0.5, 0.62, 0.02, g);
    box(0.02, 0.03, 0.12, bolt, inside * 0.065, 0.66, 0.3, 0.008, g);
    mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 28), plastic, inside * 0.06, 0.26, 0.28, g).rotation.z = Math.PI / 2;
    for (const [a, b] of [[[0, 0.84, 0.02], [0, 1.46, 0.58]], [[0, 1.46, 0.58], [0, 1.46, 1.15]], [[0, 1.46, 1.15], [0, 0.84, 1.15]]]) rod(a, b, 0.022, plastic, g);
  };
  const shut = group("passenger-door"); shut.position.set(1.7, 0, z0 + 0.08);
  door(shut, -1);
  box(0.06, 0.85, 0.95, trim, 0, 0.45, 1.75, 0.03, shut); // the side beside the back seat
  box(0.05, 0.7, 0.1, plastic, 0, 1.15, 1.22, 0.02, shut);
  const open = group("driver-door"); open.position.set(-0.7, 0, z0 + 0.08); open.rotation.y = -1.15; // swung wide open, clear of a camera at the door
  door(open, 1);
  const screen = group("screen-frame");
  for (const s of [-1, 1]) rod([0.5 + s * 1.17, 0.95, z0 + 0.02], [0.5 + s * 1.06, 1.5, 0.12], 0.035, pale, screen);
  rod([-0.56, 1.5, 0.12], [1.56, 1.5, 0.12], 0.035, pale, screen);
  const roof = group("roof-rails"); // the roof itself is cut away: it stood over a seated person's head
  for (const s of [-1, 1]) {
    rod([0.5 + s * 1.06, 1.5, 0.12], [0.5 + s * 1.06, 1.5, 1.9], 0.03, pale, roof);
    rod([0.5 + s * 1.06, 1.5, 1.9], [0.5 + s * 1.1, 0.95, 2.1], 0.035, pale, roof);
  }
  rod([-0.56, 1.5, 1.9], [1.56, 1.5, 1.9], 0.03, pale, roof);
  for (const g of [right, other, back, shut, open, screen, roof]) g.traverse((o) => { o.castShadow = false; });

  // far: a street in daylight all round, soft: the road 0.3 m below the floor, pavements, houses, shops and trees
  const flat = (w, d, color, x, y, z) => mesh(new THREE.BoxGeometry(w, 0.1, d), M(color, 0.95), x, y - 0.05, z, far);
  flat(120, 120, "#9aa07a", 0, -0.34, 0);
  flat(8.4, 120, "#85868a", 1.8, -0.3, 0);
  for (let i = -6; i < 7; i++) flat(0.14, 2.2, "#efe9d8", 3, -0.29, i * 5);
  for (const x of [-5.4, 9.2]) flat(6, 120, "#c9bfae", x, -0.18, 0);
  const walls = ["#e6cba6", "#dcb294", "#ecdcb8", "#bfcfc0", "#e3c9bd", "#e8dcc6", "#b9c9d2"], pane = M("#8ba3ae", 0.4), sill = M("#f6efe0", 0.9), awn = ["#c98263", "#6f9a8d", "#d9a84e", "#7d97ad"];
  /** A house front: its middle at x, z, its face turned to the car. */
  const house = (x, z, w, h, turn, k) => {
    const g = new THREE.Group(); g.position.set(x, -0.3, z); g.rotation.y = turn; far.add(g);
    const put = (w2, h2, d2, mat, x2, y2, z2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), mat); m.position.set(x2, y2, z2); g.add(m); };
    put(w, h, 4, M(walls[k % walls.length], 0.9), 0, h / 2, -2);
    put(w + 0.3, 0.25, 4.3, sill, 0, h, -2);
    put(w * 0.86, 0.12, 1.1, M(awn[k % awn.length], 0.8), 0, 2.7, 0.5); // the shop's awning
    for (const s of [-0.22, 0.22]) put(w * 0.36, 1.7, 0.1, pane, s * w, 1.45, 0.02);
    put(w, 0.5, 0.2, sill, 0, 0.25, 0.02);
    for (let y = 4; y < h - 0.8; y += 2.4) {
      put(w, 0.1, 0.2, sill, 0, y - 1.15, 0.05);
      for (const s of [-0.34, 0, 0.34]) { put(0.95, 1.3, 0.1, pane, s * w, y, 0.02); put(1.2, 0.1, 0.3, sill, s * w, y - 0.7, 0.1); }
    }
  };
  for (let i = -4; i < 5; i++) {
    house(-8.5, i * 6.4, 6.1, 6.5 + 3 * rnd(), Math.PI / 2, i + 3);
    house(12.5, i * 6.4 + 1.5, 6.1, 6.5 + 3 * rnd(), -Math.PI / 2, i + 5);
  }
  for (let i = -2; i < 3; i++) { house(1.8 + i * 6.4, -25, 6.1, 8 + 2 * rnd(), 0, i + 2); house(1.8 + i * 6.4, 25, 6.1, 8 + 2 * rnd(), Math.PI, i + 6); }
  for (const [x, z] of [[-4.6, -9], [-4.8, 5.6], [-4.6, 13], [8.4, -11], [8.6, -3], [8.4, 7]]) {
    mesh(new THREE.CylinderGeometry(0.1, 0.16, 2.4, 8), M("#6d543d", 0.95), x, 0.9, z, far);
    for (const [dx, dy, r] of [[0, 2.7, 1.1], [0.6, 2.3, 0.8], [-0.5, 2.4, 0.85]]) mesh(new THREE.IcosahedronGeometry(r, 1), M(rnd() > 0.5 ? "#86a672" : "#97b27e", 0.95), x + dx * 0.6, dy, z + dx, far).scale.y = 0.8;
  }
  // far: the radiator at the front of the bay
  box(0.9, 0.5, 0.06, M("#2a2c2f", 0.8), 0, 0.5, z0 - 1.35, 0.02, far);
  return { near: scene, far: joined(THREE, far) };
}
