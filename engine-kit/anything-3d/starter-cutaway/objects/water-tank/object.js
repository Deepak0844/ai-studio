// READY OBJECT: an overhead water tank with a float valve, cut open at the front. Metres, y up, front +z, standing on y = 0.
// make(f, parent) -> { group, parts, set("fill", u) }: u 0 to 1 is 5 seconds. The inlet pipe fills the tank, the float
// rises with the water, and at u = 0.7 the float closes the valve and the stream stops. Rest (u = 0): low water, valve open.
// Its inlet pipe comes up the outside from y = 0 at x = -0.74: put the supply there. Size it with group.scale.
import * as machine from "../app/machine.js";

export function make(f, parent) {
  const { THREE, mats } = f;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const group = new THREE.Group();
  parent.add(group);
  const part = (name) => { const g = new THREE.Group(); g.name = name; group.add(g); return g; };
  const shell = part("shell"), waterG = part("water"), inletG = part("inlet-pipe"), valveG = part("valve"), floatG = part("float"), flowG = part("stream");
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = true, parent = shell) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const base = 0, R = 0.56, wall = 0.04, H = 1.0, Ri = R - wall;
  const half = 0.98;                                   // half-width of the cut-away window (radians)
  const a0 = -Math.PI / 2 + half, sweep = Math.PI * 2 - half * 2;
  const blue = mats.texturedPaint("#1f62ad");
  const blueIn = new THREE.MeshStandardMaterial({ color: "#c9dff0", roughness: 0.7 });
  const cutFace = new THREE.MeshStandardMaterial({ color: "#e9f2f9", roughness: 0.5 });

  // ---- tank wall: thick arc, open at the front (clean cut faces)
  const sector = new THREE.Shape();
  sector.absarc(0, 0, R, a0, a0 + sweep, false);
  sector.absarc(0, 0, Ri, a0 + sweep, a0, true);
  sector.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(sector, { depth: H, bevelEnabled: false, curveSegments: 96 });
  wallGeo.rotateX(-Math.PI / 2);
  add(wallGeo, [blue, blue], 0, base, 0);
  for (const a of [a0, a0 + sweep]) {
    const rm = (R + Ri) / 2;
    const s = add(new THREE.BoxGeometry(wall * 1.02, H + 0.002, 0.012), cutFace, rm * Math.cos(a), base + H / 2, -rm * Math.sin(a));
    s.rotation.y = a;
  }
  add(new THREE.CylinderGeometry(R + 0.01, R + 0.02, 0.05, 96), blue, 0, base + 0.025, 0);
  add(new THREE.CylinderGeometry(Ri, Ri, 0.02, 96), blueIn, 0, base + 0.06, 0);
  for (const y of [0.35, 0.68]) {
    const g = new THREE.TorusGeometry(R + 0.004, 0.012, 10, 96, sweep);
    g.rotateZ(a0); g.rotateX(-Math.PI / 2);
    add(g, blue, 0, base + y, 0);
  }
  const lip = new THREE.TorusGeometry(R - wall / 2, wall * 0.62, 12, 96, sweep);
  lip.rotateZ(a0); lip.rotateX(-Math.PI / 2);
  add(lip, blue, 0, base + H, 0);

  // ---- layout of the float valve
  const pvc = "#e8e4d8";
  const px = -0.3, pz = -0.1, vy = base + H - 0.1;
  const sx = px - 0.06;                                // where the stream leaves the nozzle and lands
  const nozzleY = vy - 0.1;
  const A = V(px + 0.18, vy - 0.03, pz);               // arm pivot
  const L = 0.52;                                      // arm length
  const u = V(0.85, 0, 0.52).normalize();              // arm direction seen from above

  // ---- water: unit-height cylinder scaled each frame
  const waterMat = new THREE.MeshPhysicalMaterial({ color: "#3fa7dc", roughness: 0.08, transparent: true, opacity: 0.62, clearcoat: 1, depthWrite: false });
  const wg = new THREE.CylinderGeometry(Ri - 0.002, Ri - 0.002, 1, 96);
  wg.translate(0, 0.5, 0);
  const water = add(wg, waterMat, 0, base + 0.07, 0, false, waterG);
  water.renderOrder = 2;
  const surf = add(new THREE.CircleGeometry(Ri - 0.002, 96), new THREE.MeshPhysicalMaterial({ color: "#8fd3f2", roughness: 0.05, transparent: true, opacity: 0.8, clearcoat: 1 }), 0, 0, 0, false, waterG);
  surf.rotation.x = -Math.PI / 2;

  // ripples spreading from where the stream lands
  const rippleGeo = new THREE.RingGeometry(0.93, 1, 64);
  const ripples = [0, 1, 2].map(() => {
    const m = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const r = add(rippleGeo, m, sx, 0, pz, false, waterG);
    r.rotation.x = -Math.PI / 2;
    r.renderOrder = 3;
    return r;
  });
  // a ripple round the float
  const ballRipple = add(rippleGeo, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0, false, waterG);
  ballRipple.rotation.x = -Math.PI / 2;
  ballRipple.scale.setScalar(0.15);

  // ---- the stream: a clear column, moving beads inside it, a mound and drops where it lands
  const streamMat = new THREE.MeshPhysicalMaterial({ color: "#7cc8f0", roughness: 0.05, transparent: true, opacity: 0.6, clearcoat: 1, depthWrite: false });
  const beadMat = new THREE.MeshBasicMaterial({ color: "#eaf8ff", transparent: true, opacity: 0.75, depthWrite: false });
  const cg = new THREE.CylinderGeometry(1, 1.35, 1, 24, 1, true);
  cg.translate(0, -0.5, 0);                            // top at origin, hangs downward
  const stream = add(cg, streamMat, sx, nozzleY, pz, false, flowG);
  stream.renderOrder = 4;
  const beads = Array.from({ length: 9 }, () => {
    const b = add(new THREE.SphereGeometry(1, 12, 8), beadMat, sx, nozzleY, pz, false, flowG);
    b.renderOrder = 5;
    return b;
  });
  const mound = add(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshPhysicalMaterial({ color: "#b8e6fa", roughness: 0.1, transparent: true, opacity: 0.8 }), sx, 0, pz, false, flowG);
  const dropGeo = new THREE.SphereGeometry(1, 10, 8);
  const dropMat = new THREE.MeshBasicMaterial({ color: "#d8f2ff", transparent: true, opacity: 0.9 });
  const drops = Array.from({ length: 12 }, (_, k) => {
    const d = add(dropGeo, dropMat, sx, 0, pz, false, flowG);
    d.userData = { ang: (k / 12) * Math.PI * 2 + (k % 2) * 0.3, sp: 0.07 + (k % 3) * 0.03, up: 0.16 + (k % 4) * 0.035, ph: (k * 0.37) % 1 };
    return d;
  });

  // ---- inlet pipe: up the outside, over the rim, down to the valve
  const ix = -0.74;
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 32), mats.chrome, ix, 0.01, pz, true, inletG); // flange on the floor
  machine.pipe(f, inletG, { points: [[ix, 0.02, pz], [ix, base + H + 0.28, pz], [px, base + H + 0.28, pz], [px, vy + 0.06, pz]], r: 0.03, color: pvc });

  // ---- float valve: brass body, nozzle, pivot lugs
  const brass = mats.brass, steel = mats.chrome;
  const vb = add(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 32), brass, px + 0.04, vy, pz, true, valveG);
  vb.rotation.z = Math.PI / 2;
  add(new THREE.SphereGeometry(0.047, 24, 16), brass, px - 0.06, vy, pz, true, valveG);
  add(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 24), brass, px, vy + 0.06, pz, true, valveG);
  const cap = add(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 32), brass, px + 0.145, vy, pz, true, valveG);
  cap.rotation.z = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 6), steel, px - 0.006, vy + 0.1, pz, true, valveG);
  add(new THREE.CylinderGeometry(0.02, 0.026, 0.06, 20), brass, sx, vy - 0.07, pz, true, valveG);   // nozzle
  for (const dz of [-0.035, 0.035]) add(new THREE.BoxGeometry(0.05, 0.07, 0.01), steel, A.x - 0.01, A.y + 0.01, pz + dz, true, valveG);
  const pin = add(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 16), steel, A.x, A.y, pz, true, valveG);
  pin.rotation.x = Math.PI / 2;

  // ---- arm (turns about the pin) and float ball
  const armGroup = new THREE.Group();
  armGroup.position.copy(A);
  floatG.add(armGroup);
  const armRod = add(new THREE.CylinderGeometry(0.009, 0.009, L, 12), steel, L / 2, 0, 0, true, armGroup);
  armRod.rotation.z = Math.PI / 2;
  add(new THREE.SphereGeometry(0.016, 12, 8), steel, 0, 0, 0, true, armGroup);
  const ballGroup = new THREE.Group();
  floatG.add(ballGroup);
  add(new THREE.SphereGeometry(0.1, 48, 32), new THREE.MeshStandardMaterial({ color: "#f2a21b", roughness: 0.35 }), 0, 0.015, 0, true, ballGroup);
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 16), steel, -0.02, 0.1, -0.01, true, ballGroup);

  // ---- motion: everything below depends only on t
  const lvl0 = 0.36, lvl1 = 0.74;
  const rate = 0.93 / 3.5, T = 0.53;                   // linear fill to 3.5 s, then the valve closes and the rise eases out
  const fillAt = (t) => {
    if (t <= 3.5) return rate * t;
    const s = Math.min(t - 3.5, T);
    return 0.93 + rate * (s - (s * s) / (2 * T));
  };
  const openAt = (t) => (t <= 3.5 ? 1 : Math.max(0, 1 - (t - 3.5) / T));
  const fract = (x) => x - Math.floor(x);
  const tmp = V(0, 0, 0);

  const apply = (t) => {
    t = Math.min(5, Math.max(0, t));
    const open = openAt(t);
    const calm = Math.exp(-Math.max(0, t - 3.5) * 1.6);
    const bob = Math.sin(t * 7) * 0.005 * (0.25 + 0.75 * calm) * (t < 3.5 ? 1 : 1) + (t > 4 ? Math.sin(t * 5) * 0.002 * calm : 0);
    const level = lvl0 + (lvl1 - lvl0) * fillAt(t);
    const topY = base + H * level;
    // water
    water.scale.y = topY - (base + 0.07);
    surf.position.set(0, topY + 0.001, 0);
    // arm and float follow the surface
    const by = topY + 0.015 + bob;
    const dy = by - A.y;
    const horiz = Math.sqrt(Math.max(0, L * L - dy * dy));
    const dir = V(u.x * horiz, dy, u.z * horiz).normalize();
    armGroup.quaternion.setFromUnitVectors(V(1, 0, 0), dir);
    tmp.set(A.x + dir.x * L, A.y + dir.y * L, A.z + dir.z * L);
    ballGroup.position.copy(tmp);
    ballRipple.position.set(tmp.x, topY + 0.004, tmp.z);
    ballRipple.scale.setScalar(0.13 + 0.01 * Math.sin(t * 6));
    ballRipple.material.opacity = 0.45;

    // stream
    const len = Math.max(0.001, nozzleY - topY);
    const rad = 0.03 * Math.pow(open, 0.7);
    stream.visible = open > 0.02;
    stream.scale.set(Math.max(rad, 0.0001), len, Math.max(rad, 0.0001));
    beads.forEach((b, i) => {
      const k = fract(i / beads.length + t * 1.9);
      b.visible = stream.visible;
      b.position.set(sx, nozzleY - k * len, pz);
      const br = rad * (0.8 + 0.4 * ((i * 5) % 3) / 2) * 1.05;
      b.scale.set(br, br * 2.6, br);
    });
    // splash
    const hit = open > 0.02;
    mound.visible = hit;
    mound.position.set(sx, topY, pz);
    mound.scale.set(0.06 * Math.pow(open, 0.6) * (1 + 0.15 * Math.sin(t * 20)), 0.025 * open, 0.06 * Math.pow(open, 0.6));
    drops.forEach((d) => {
      const { ang, sp, up, ph } = d.userData;
      const p = fract(t * 2.4 + ph);
      const y = up * 4 * p * (1 - p);
      d.visible = hit && y > 0;
      d.position.set(sx + Math.cos(ang) * sp * p * 1.6, topY + Math.max(0, y), pz + Math.sin(ang) * sp * p * 1.6);
      d.scale.setScalar(0.011 * Math.pow(open, 0.5) * (1 - 0.4 * p));
    });
    ripples.forEach((r, i) => {
      const p = fract(t * 0.9 + i / 3);
      r.position.set(sx, topY + 0.003, pz);
      r.scale.setScalar(0.03 + p * 0.13);
      r.material.opacity = 0.75 * (1 - p) * Math.min(1, open * 1.4 + calm * 0.0) * (t < 3.5 ? 1 : Math.max(open, 0));
    });

  };
  apply(0);
  return { group, parts: { shell, water: waterG, "inlet-pipe": inletG, valve: valveG, float: floatG, stream: flowG }, set(move, u) { if (move === "fill") apply(u * 5); } };
}
