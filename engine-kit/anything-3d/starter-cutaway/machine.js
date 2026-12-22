// Ready machine parts. Use these before building the same thing from boxes and cylinders.
//   import * as machine from "../app/machine.js";          // from film/objects/<name>.js or a shot
// Each is name(f, parent, options) and returns a THREE.Group. Metres, y up, centred on its own middle.
//   core({ r, inner, height, teeth, plates })     laminated steel core: a toothed stack round a bore
//   winding({ r, inner, height, teeth, turns })   copper coils round the core's teeth (same r, inner, height, teeth)
//   bearing({ r, balls })                         two steel rings with balls between them, axis y
//   wires({ points, colors, r })                  a bundle of coloured wires along points [[x,y,z], ...]
//   boltRow({ from, to, n, r })                   n hex bolts in a row, heads up
//   blade({ length, width, twist, color })        one painted metal fan blade, root at x = 0, along +x, tapered and twisted
//   propeller({ blades, r, color })               hub and twisted blades, axis y
//   pipe({ points, r, color })                    a pipe with rounded elbows through points, a collar at each end
//   board({ w, d, chips })                        green circuit board lying flat, chips with pins, copper tracks
//   shell({ r, height, wall, open, color })       a round casing with "open" radians cut away and clean cut faces
//   cover({ r, height })                          a clear glass dome, open below, its foot at y = 0
//   piston({ r, length, travel, fluid })          a round chrome piston with its seal in a cut-open bore, axis y, pushing
//                                                 towards +y; g.slide(u) moves it out by travel * u (0 in, 1 out) along
//                                                 y only, and the fluid behind it fills the space it leaves
//   section(housing, { depth, color })          cuts a closed housing open on the side the shot's camera looks from,
//                                                 with solid cut faces; the stage aims it at each shot's camera, so one
//                                                 object shows its inside from any shot. Only the housing: what is
//                                                 inside stays whole and round. Returns { plane, aim([x, y, z]) }.
// A gear is f.gear(...), a spring is f.coil(...), crisp coils of pipe are f.serpentine(...).
const group = (f, parent) => {
  const g = new f.THREE.Group();
  parent.add(g);
  return g;
};
const put = (f, g, geometry, material) => {
  const mesh = new f.THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
};

export function core(f, parent, { r = 0.15, inner = 0.05, height = 0.1, teeth = 12, plates = 10 } = {}) {
  const g = group(f, parent), { THREE } = f;
  const yoke = inner + (r - inner) * 0.5, half = (Math.PI / teeth) * 0.28;
  const shape = new THREE.Shape(), at = (radius, a) => [radius * Math.cos(a), radius * Math.sin(a)];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, next = a + (Math.PI * 2) / teeth;
    shape[i ? "lineTo" : "moveTo"](...at(yoke, a - half));
    for (const p of [at(r * 0.9, a - half), at(r, a - half * 2.1), at(r, a + half * 2.1), at(r * 0.9, a + half), at(yoke, a + half), at(yoke, (a + next) / 2)]) shape.lineTo(...p);
  }
  const bore = new THREE.Path();
  bore.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const plate = new THREE.ExtrudeGeometry(shape, { depth: (height / plates) * 0.86, bevelEnabled: false, curveSegments: 24 });
  plate.rotateX(-Math.PI / 2);
  for (let i = 0; i < plates; i++) put(f, g, plate, f.mats.texturedPaint(i % 2 ? "#c3ccd4" : "#8f9aa4")).position.y = -height / 2 + (i * height) / plates;
  return g;
}

export function winding(f, parent, { r = 0.15, inner = 0.05, height = 0.1, teeth = 12, turns = 7 } = {}) {
  const g = group(f, parent), { THREE } = f;
  const yoke = inner + (r - inner) * 0.5, wire = Math.min((r * 0.85 - yoke) / turns / 2.2, height * 0.05);
  const hw = yoke * Math.sin(Math.PI / teeth) * 0.55, hh = height / 2 + wire * 2;
  // one turn: a rounded rectangle round the tooth, in the plane across it (x is out from the middle)
  const corners = [[hw, hh, 0], [-hw, hh, 0.5], [-hw, -hh, 1], [hw, -hh, 1.5]];
  const loop = new THREE.CatmullRomCurve3(corners.flatMap(([w, h, q]) => [0, 0.25, 0.5].map((k) => new THREE.Vector3(0, h - Math.sign(h) * wire * 3 + Math.sin((q + k) * Math.PI) * wire * 3, w - Math.sign(w) * wire * 3 + Math.cos((q + k) * Math.PI) * wire * 3))), true);
  const turn = new THREE.TubeGeometry(loop, 48, wire, 8, true);
  for (let t = 0; t < teeth; t++) {
    const tooth = group(f, g);
    tooth.rotation.y = (t / teeth) * Math.PI * 2;
    for (let i = 0; i < turns; i++) put(f, tooth, turn, f.mats.copper).position.x = yoke + wire * 1.5 + i * wire * 2.2;
  }
  return g;
}

export function bearing(f, parent, { r = 0.05, balls = 9 } = {}) {
  const g = group(f, parent), { THREE } = f;
  const ring = (from, to) => put(f, g, new THREE.LatheGeometry([[from, -r * 0.18], [to, -r * 0.18], [to, r * 0.18], [from, r * 0.18], [from, -r * 0.18]].map((p) => new THREE.Vector2(...p)), 64), f.mats.chrome);
  ring(r * 0.45, r * 0.62);
  ring(r * 0.84, r);
  for (let i = 0; i < balls; i++) {
    const a = (i / balls) * Math.PI * 2;
    put(f, g, new THREE.SphereGeometry(r * 0.12, 24, 16), f.mats.brass).position.set(Math.cos(a) * r * 0.73, 0, Math.sin(a) * r * 0.73);
  }
  return g;
}

export function wires(f, parent, { points = [[0, 0, 0], [0.1, 0.1, 0], [0.2, 0.1, 0]], colors = ["#c0392b", "#1b1b1b", "#e0b82e"], r = 0.004 } = {}) {
  const g = group(f, parent), { THREE } = f;
  colors.forEach((color, i) => {
    const shift = (i - (colors.length - 1) / 2) * r * 2.4;
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y + shift * 0.5, z + shift)));
    put(f, g, new THREE.TubeGeometry(curve, 64, r, 10), f.mats.paint(color));
  });
  return g;
}

export function boltRow(f, parent, { from = [-0.1, 0, 0], to = [0.1, 0, 0], n = 3, r = 0.008 } = {}) {
  const g = group(f, parent);
  for (let i = 0; i < n; i++) {
    const at = from.map((v, k) => v + ((to[k] - v) * i) / Math.max(1, n - 1));
    f.hexBolt(r, r * 0.9, f.mats.chrome, at[0], at[1], at[2], "y", g);
    f.cyl(r * 1.35, r * 0.2, f.mats.chrome, at[0], at[1] - r * 0.5, at[2], g);
  }
  return g;
}

export function blade(f, parent, { length = 0.55, width = 0.13, twist = 0.2, color = "#e8e2d0" } = {}) {
  const g = group(f, parent), { THREE } = f, t = Math.min(width * 0.04, 0.004);
  const geometry = new THREE.BoxGeometry(length, t, width, 40, 1, 12), pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / length + 0.5, z = pos.getZ(i) / width; // x 0 root to 1 tip, z across
    const wide = 0.55 + 0.45 * Math.min(1, x * 3) - 0.28 * x; // narrow neck, then tapering to the tip
    const tip = x > 0.9 ? Math.sqrt(Math.max(0, 1 - ((x - 0.9) / 0.1) ** 2 * 0.75)) : 1; // rounded end
    const across = z * width * wide * tip, angle = twist * (1 - x * 0.6);
    const y = pos.getY(i) - Math.cos(z * Math.PI) * t * 2; // pressed along the middle for stiffness
    pos.setXYZ(i, x * length, y + Math.sin(angle) * across, Math.cos(angle) * across);
  }
  geometry.computeVertexNormals();
  put(f, g, geometry, f.mats.paint(color));
  return g;
}

export function propeller(f, parent, { blades = 3, r = 0.2, color = "#d8dde2" } = {}) {
  const g = group(f, parent);
  f.cyl(r * 0.17, r * 0.22, f.mats.paint(color), 0, 0, 0, g);
  for (let i = 0; i < blades; i++) {
    const arm = group(f, g);
    arm.rotation.y = (i / blades) * Math.PI * 2;
    blade(f, arm, { length: r, width: r * 0.55, twist: 0.55, color }).position.x = r * 0.12;
  }
  return g;
}

export function pipe(f, parent, { points = [[0, 0, 0], [0.3, 0, 0], [0.3, 0.3, 0]], r = 0.025, color = "#b9c2ca" } = {}) {
  const g = group(f, parent), { THREE } = f, m = f.mats.brushed(color);
  const at = points.map((p) => new THREE.Vector3(...p)), path = new THREE.CurvePath();
  let from = at[0];
  for (let i = 1; i < at.length - 1; i++) {
    const bend = Math.min(r * 3, at[i].distanceTo(at[i - 1]) / 2, at[i].distanceTo(at[i + 1]) / 2);
    const enter = at[i].clone().add(at[i - 1].clone().sub(at[i]).setLength(bend));
    const leave = at[i].clone().add(at[i + 1].clone().sub(at[i]).setLength(bend));
    path.add(new THREE.LineCurve3(from, enter));
    path.add(new THREE.QuadraticBezierCurve3(enter, at[i], leave));
    from = leave;
  }
  path.add(new THREE.LineCurve3(from, at.at(-1)));
  put(f, g, new THREE.TubeGeometry(path, 200, r, 24), m);
  for (const [end, next] of [[at[0], at[1]], [at.at(-1), at.at(-2)]]) {
    const collar = put(f, g, new THREE.CylinderGeometry(r * 1.35, r * 1.35, r * 0.8, 32), f.mats.brass);
    const along = next.clone().sub(end).normalize();
    collar.position.copy(end).addScaledVector(along, r * 0.4);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
  }
  return g;
}

export function board(f, parent, { w = 0.16, d = 0.1, chips = 2 } = {}) {
  const g = group(f, parent), t = w * 0.015;
  f.box(w, t, d, f.mats.paint("#1f7a45"), 0, 0, 0, t * 0.3, g);
  for (let i = 0; i < 6; i++) f.box(w * 0.82, t * 0.15, d * 0.012, f.mats.copper, 0, t * 0.55, d * (i / 7 - 0.36), 0.0002, g);
  for (let i = 0; i < chips; i++) {
    const x = w * ((i + 0.5) / chips - 0.5) * 0.85, side = Math.min(w / chips, d) * 0.45;
    f.box(side, t * 2.2, side, f.mats.paint("#1b1f24"), x, t * 1.6, 0, t * 0.3, g);
    for (let k = 0; k < 6; k++) for (const s of [1, -1]) f.box(side * 0.16, t * 0.4, side * 0.06, f.mats.chrome, x + s * side * 0.56, t * 0.7, side * (k / 6 - 0.42), 0.0002, g);
  }
  return g;
}

export function shell(f, parent, { r = 0.2, height = 0.16, wall = 0.012, open = Math.PI * 0.6, color = "#d9d4c5" } = {}) {
  const g = group(f, parent), { THREE } = f, h = height / 2;
  const profile = [[r * 0.28, h], [r * 0.86, h], [r, h * 0.55], [r, -h * 0.55], [r * 0.86, -h], [r * 0.28, -h], [r * 0.28, -h + wall], [r * 0.82, -h + wall], [r - wall, -h * 0.5], [r - wall, h * 0.5], [r * 0.82, h - wall], [r * 0.28, h - wall], [r * 0.28, h]].map((p) => new THREE.Vector2(...p));
  const paint = f.mats.paint(color).clone();
  paint.side = THREE.DoubleSide;
  const from = open / 2; // the cut faces the front (+z)
  put(f, g, new THREE.LatheGeometry(profile, 96, from, Math.PI * 2 - open), paint);
  const cut = f.mats.paint("#8b939c").clone();
  cut.side = THREE.DoubleSide;
  for (const phi of [from, -from]) put(f, g, new THREE.ShapeGeometry(new THREE.Shape(profile)), cut).rotation.y = phi - Math.PI / 2;
  return g;
}

export function cover(f, parent, { r = 0.1, height = 0.06 } = {}) {
  const g = group(f, parent), { THREE } = f;
  const dome = put(f, g, new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), f.mats.ghost);
  dome.scale.y = height / r;
  dome.castShadow = false;
  const rim = put(f, g, new THREE.TorusGeometry(r, r * 0.02, 12, 96), f.mats.chrome);
  rim.rotation.x = Math.PI / 2;
  return g;
}

export function piston(f, parent, { r = 0.025, length = 0.04, travel = 0.012, fluid = "#f2b233" } = {}) {
  const g = group(f, parent), { THREE } = f, wall = r * 0.32, deep = length + travel + r * 0.4;
  // the bore: a sleeve round the piston, cut open towards the front (+z) with clean cut faces; its floor at y = 0
  const profile = [[r * 1.04, 0], [r + wall, 0], [r + wall, deep], [r * 1.04, deep], [r * 1.04, 0]].map((p) => new THREE.Vector2(...p));
  const sleeve = f.mats.paint("#5a5f66").clone();
  sleeve.side = THREE.DoubleSide;
  put(f, g, new THREE.LatheGeometry(profile, 64, Math.PI * 0.25, Math.PI * 1.5), sleeve).name = "bore";
  put(f, g, new THREE.CylinderGeometry(r + wall, r + wall, wall * 0.8, 48), sleeve).position.y = -wall * 0.4;
  const cut = f.mats.paint("#c9ced4").clone();
  cut.side = THREE.DoubleSide;
  for (const phi of [Math.PI * 0.25, Math.PI * 1.75]) put(f, g, new THREE.ShapeGeometry(new THREE.Shape(profile)), cut).rotation.y = phi - Math.PI / 2;
  // the seal sits in a groove of the bore near its mouth and holds still; the dust boot closes the mouth
  const seal = put(f, g, new THREE.TorusGeometry(r * 1.02, r * 0.09, 10, 64), f.mats.paint("#7a1f1f"));
  seal.rotation.x = Math.PI / 2; seal.position.y = deep - r * 0.5; seal.name = "seal";
  const boot = put(f, g, new THREE.TorusGeometry(r * 1.08, r * 0.12, 10, 64), f.mats.rubber ? f.mats.rubber("#1c1c1e") : f.mats.paint("#1c1c1e"));
  boot.rotation.x = Math.PI / 2; boot.position.y = deep; boot.name = "boot";
  // the piston: a round chrome cup, its open back towards the fluid, its face (+y) towards what it pushes
  const p = new THREE.Group(); p.name = "piston"; g.add(p);
  put(f, p, new THREE.CylinderGeometry(r, r, length, 64), f.mats.chrome).position.y = length / 2;
  put(f, p, new THREE.TorusGeometry(r * 0.97, r * 0.04, 8, 64), f.mats.paint("#3a3d42")).rotation.x = Math.PI / 2;
  // the fluid fills the bore behind the piston
  const liquid = put(f, g, new THREE.CylinderGeometry(r * 1.02, r * 1.02, 1, 48), f.mats.paint(fluid));
  liquid.name = "fluid";
  const rest = r * 0.4;
  g.slide = (u) => {
    const out = rest + travel * Math.min(1, Math.max(0, u));
    p.position.set(0, out, 0);
    liquid.scale.y = out;
    liquid.position.y = out / 2;
  };
  g.slide(0);
  g.parts = { piston: p, seal, boot, fluid: liquid };
  return g;
}

/** Cut a housing open towards a camera: a clipping plane through its middle (depth -1 to 1 moves it towards the camera or
 *  away), facing away from the camera, and a solid face where its walls are cut. Raycasts in the kit skip what it cut away
 *  (place-view.js firstSolid), so the frame check sees what is inside.
 *  @param {any} f the film (createFilm)
 *  @param {any} target the housing to cut
 *  @param {{ depth?: number, color?: string, toward?: any }} [options] */
export function section(f, target, { depth = 0, color = "#9aa1a9", toward = null } = {}) {
  const { THREE } = f;
  if (f.renderer) f.renderer.localClippingEnabled = true;
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  const face = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.25, side: THREE.BackSide, clippingPlanes: [plane], clipShadows: true });
  const meshes = [];
  target.traverse((o) => { if (o.isMesh && o.name !== "cut-face") meshes.push(o); });
  for (const m of meshes) {
    const clip = (mat) => Object.assign(mat.clone(), { clippingPlanes: [plane], clipShadows: true, side: THREE.FrontSide });
    m.material = Array.isArray(m.material) ? m.material.map(clip) : clip(m.material);
    const cut = new THREE.Mesh(m.geometry, face);
    cut.name = "cut-face";
    cut.castShadow = false;
    m.add(cut);
  }
  const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3(), from = new THREE.Vector3();
  const handle = {
    plane,
    aim(point) {
      target.updateWorldMatrix(true, true);
      box.setFromObject(target, true).getCenter(mid);
      box.getSize(size);
      const n = mid.clone().sub(point.isVector3 ? point : from.set(...point));
      if (n.lengthSq() === 0) return handle;
      n.normalize();
      plane.setFromNormalAndCoplanarPoint(n, mid.clone().addScaledVector(n, (-depth * size.length()) / 2));
      return handle;
    },
  };
  target.userData.section = handle;
  if (toward) handle.aim(toward);
  return handle;
}
