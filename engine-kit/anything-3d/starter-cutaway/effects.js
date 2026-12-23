// Things nobody can see, made visible. Each returns { group, set(u) }: u 0 to 1 moves it, and the same u always gives the
// same picture. Put group where it belongs; call set(u) from animate (or from an object's set(move, u)).
//   import * as fx from "../app/effects.js";
//   fx.flow(f, parent, { points, color, count, r })             air, current, data, pressure in a liquid: slim arrows of
//                                                               light running along points; inside a pipe or hose keep r
//                                                               at most half its inner radius
//   fx.ribbon(f, parent, { points, color, waves, amp, r })      sound, signal: a slim glowing wave from the first point to the second
//   fx.glow(f, parent, { r, color, at })                        power, heat: a pulsing ball of light
//   fx.liquid(f, parent, { w, h, d, color, at, level })         a liquid with a moving surface; level 0 to 1 fills it
//   fx.heat(f, part, { color })                                 heat in a solid part (a disc, a wire): set(u) makes the
//                                                               part's own surface glow, 0 cold to 1 red hot; it adds
//                                                               nothing over it (a layer laid on a face flickers)
//   fx.along(f, parent, { process, points, look, color })    what a storyboard process carries, along its path: points are
//                                                               the joined paths of the objects and places it passes
//                                                               (worldPath, place.path), in parent's frame; look "flow"
//                                                               (drops), "pulse" (one bright bead) or "ribbon" (a wave
//                                                               along the whole path); set(u, amount): amount 0 to 1 is how
//                                                               much passes, the shot's flows value. The app checks a flow
//                                                               only through fx.along.
//   fx.pulse(f, parent, { points, color, r })                   one bright bead running along points
//   fx.cross(f, parent, { at, normal, w, h, color, count })     grains crossing a thin sheet from its back to its front
//                                                               (normal points to the front); set(u, amount)
//   fx.gradient(f, part, { from, to, axis })                    the part's own surface shades from one colour to the other
//                                                               along axis ("x", "y" or "z"); set(u) moves the edge, 0 all
//                                                               from to 1 all to. It adds nothing over the part.
//   fx.bubbles(f, parent, { at, w, h, color, count, steam })    bubbles rising in a liquid w wide and h high from at (its
//                                                               floor's middle); steam: true for soft puffs above a surface
// effect: light that runs or pulses on its own (flow, ribbon, glow), never a part's state: app/stage.js leaves it out when it
// compares an object across a cut. A liquid's level is state, so it is not marked.
const made = (f, parent, effect = true) => {
  const g = new f.THREE.Group();
  g.userData.effect = effect;
  parent.add(g);
  return g;
};
const light = (f, color, opacity) => new f.THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: f.THREE.AdditiveBlending, depthWrite: false });
const solid = (f, color) => new f.THREE.MeshBasicMaterial({ color });
const curveOf = (f, points) => new f.THREE.CatmullRomCurve3(points.map((p) => new f.THREE.Vector3(...p)));

export function flow(f, parent, { points, color = "#4cc9f0", count = 14, r = 0.012 }) {
  const group = made(f, parent), { THREE } = f, curve = curveOf(f, points), up = new THREE.Vector3(0, 1, 0);
  // a slim arrow: a thin shaft and a small tip, along the path; a faint glow round it (a fat cone reads as a solid thing)
  const shaft = new THREE.CylinderGeometry(r * 0.32, r * 0.32, r * 2.4, 10), tip = new THREE.ConeGeometry(r * 0.62, r * 1.3, 12);
  const halo = new THREE.SphereGeometry(r * 0.95, 12, 8);
  const drops = Array.from({ length: count }, () => {
    const drop = made(f, group);
    const body = new THREE.Mesh(shaft, solid(f, color)), head = new THREE.Mesh(tip, solid(f, color));
    head.position.y = r * 1.85;
    const glow = new THREE.Mesh(halo, light(f, color, 0.1));
    glow.scale.y = 2;
    drop.add(body, head, glow);
    return drop;
  });
  const set = (u) => drops.forEach((drop, i) => {
    const k = (i / count + u) % 1;
    drop.position.copy(curve.getPointAt(k));
    drop.quaternion.setFromUnitVectors(up, curve.getTangentAt(k));
    drop.scale.setScalar(Math.min(1, k * 8, (1 - k) * 8) || 0.001); // grows in and fades out at the ends
  });
  set(0);
  return { group, set };
}

export function ribbon(f, parent, { points, color = "#ffd166", waves = 4, amp = 0.05, r = 0.005 }) {
  const group = made(f, parent), { THREE } = f;
  const a = new THREE.Vector3(...points[0]), b = new THREE.Vector3(...points[1]);
  const across = new THREE.Vector3(0, 1, 0).cross(b.clone().sub(a)).cross(b.clone().sub(a)).normalize().negate();
  if (across.lengthSq() === 0) across.set(1, 0, 0); // a ribbon running straight up
  const core = new THREE.Mesh(new THREE.BufferGeometry(), solid(f, color)), halo = new THREE.Mesh(new THREE.BufferGeometry(), light(f, color, 0.25));
  group.add(core, halo);
  const set = (u) => {
    const wave = new THREE.CatmullRomCurve3(Array.from({ length: 81 }, (_, i) => {
      const k = i / 80;
      return a.clone().lerp(b, k).addScaledVector(across, Math.sin((k * waves - u * 3) * Math.PI * 2) * amp * Math.sin(k * Math.PI));
    }));
    for (const [mesh, radius] of [[core, r], [halo, r * 2.6]]) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(wave, 160, radius, 8);
    }
  };
  set(0);
  return { group, set };
}

export function glow(f, parent, { r = 0.05, color = "#ff8c42", at = [0, 0, 0] } = {}) {
  const group = made(f, parent), { THREE } = f;
  group.position.set(...at);
  const balls = [[0.5, 0.95], [0.8, 0.35], [1.25, 0.14]].map(([size, opacity]) => new THREE.Mesh(new THREE.SphereGeometry(r * size, 32, 20), light(f, color, opacity)));
  group.add(...balls);
  const set = (u) => balls.forEach((ball, i) => ball.scale.setScalar(1 + 0.18 * Math.sin((u * 4 - i * 0.25) * Math.PI * 2)));
  set(0);
  return { group, set };
}

export function liquid(f, parent, { w = 0.2, h = 0.15, d = 0.15, color = "#2f9bd6", at = [0, 0, 0], level = 0.7 } = {}) {
  const group = made(f, parent, false), { THREE } = f;
  group.position.set(...at); // the middle of its floor
  const geometry = new THREE.BoxGeometry(w, 1, d, 32, 1, 8), pos = geometry.attributes.position;
  const top = Array.from({ length: pos.count }, (_, i) => pos.getY(i) > 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.72, roughness: 0.15, depthWrite: false }));
  group.add(mesh);
  const set = (u, fill = level) => {
    const high = Math.max(0.001, h * fill);
    for (let i = 0; i < pos.count; i++) pos.setY(i, top[i] ? high + Math.sin((pos.getX(i) / w) * 9 + u * Math.PI * 4 + pos.getZ(i) * 20) * h * 0.025 : 0);
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
  };
  set(0);
  return { group, set };
}

/** Heat in a solid part: its own materials glow (copied first, so nothing else that shares them heats up). No layer is laid
 *  over it. Not marked as an effect: how hot it is, is the part's state. */
export function heat(f, part, { color = "#ff5a1f" } = {}) {
  const hot = new f.THREE.Color(color), mats = [];
  part.traverse((o) => {
    if (!o.isMesh || o.name === "cut-face") return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    mats.push(...[o.material].flat().filter((m) => m.emissive));
  });
  const set = (u) => {
    const k = Math.min(1, Math.max(0, u));
    for (const m of mats) { m.emissive.copy(hot); m.emissiveIntensity = 2.4 * k * k; }
  };
  set(0);
  return { group: part, set };
}

/** A small fixed number from i, the same every time: spreads things without Math.random. */
const spread = (i, k = 1) => { const x = Math.sin((i + 1) * 12.9898 * k) * 43758.5453; return x - Math.floor(x); };

export function pulse(f, parent, { points, color = "#9ef0ff", r = 0.018 }) {
  const group = made(f, parent), { THREE } = f, curve = curveOf(f, points);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), light(f, color, 1));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 2.4, 16, 12), light(f, color, 0.3));
  group.add(bead, halo);
  const set = (u, bright = 1) => {
    const k = ((u % 1) + 1) % 1;
    for (const m of [bead, halo]) m.position.copy(curve.getPointAt(k));
    bead.material.opacity = Math.max(0, Math.min(1, bright));
    halo.material.opacity = 0.3 * Math.max(0, Math.min(1, bright));
  };
  set(0);
  return { group, set };
}

/** A wave that follows a whole path (along's ribbon look): it waves across the path, up to 2.5 r off it, so a ribbon in a
 *  pipe stays in the pipe; set(u, amount) moves the wave, and less amount waves less and shows dimmer. */
function pathWave(f, parent, { points, color = "#ffd166", r = 0.012 }) {
  const group = made(f, parent), { THREE } = f, curve = curveOf(f, points), n = 200;
  const waves = Math.max(2, Math.round(curve.getLength() / (r * 20)));
  const at = curve.getSpacedPoints(n), up = new THREE.Vector3(0, 1, 0);
  const across = at.map((_, i) => {
    const t = curve.getTangentAt(i / n), c = up.clone().addScaledVector(t, -up.dot(t)); // up, square to the path
    return c.lengthSq() < 1e-6 ? new THREE.Vector3(1, 0, 0) : c.normalize();
  });
  const core = new THREE.Mesh(new THREE.BufferGeometry(), light(f, color, 1)), halo = new THREE.Mesh(new THREE.BufferGeometry(), light(f, color, 0.25));
  group.add(core, halo);
  const set = (u, amount = 1) => {
    const amp = r * 2.5 * amount;
    const wave = new THREE.CatmullRomCurve3(at.map((p, i) => p.clone().addScaledVector(across[i], Math.sin(((i / n) * waves - u * 3) * Math.PI * 2) * amp * Math.sin((i / n) * Math.PI))));
    for (const [mesh, radius] of [[core, r * 0.4], [halo, r]]) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(wave, n * 2, radius, 8);
    }
    core.material.opacity = 0.35 + 0.65 * amount;
    halo.material.opacity = 0.25 * amount;
    core.visible = halo.visible = amount > 0;
  };
  set(0);
  return { group, set };
}

/** @param {any} f @param {any} parent
 *  @param {{ process: string, points: number[][], look?: "flow" | "pulse" | "ribbon" | string, color?: string, count?: number, r?: number }} options */
export function along(f, parent, { process, points, look = "flow", color, count = 14, r = 0.012 }) {
  const { THREE } = f, curve = curveOf(f, points);
  const base = look === "pulse" ? pulse(f, parent, { points, ...(color && { color }), r: r * 1.5 })
    : look === "ribbon" ? pathWave(f, parent, { points, ...(color && { color }), r })
    : flow(f, parent, { points, ...(color && { color }), count, r });
  const { group } = base;
  const world = (p) => { group.updateWorldMatrix(true, false); return p.clone().applyMatrix4(group.matrixWorld).toArray(); };
  const record = { process, points: [], amount: 1, at: (u) => world(curve.getPointAt(((u % 1) + 1) % 1)) };
  group.userData.flow = record;
  const set = (u, amount = 1) => {
    const a = Math.max(0, Math.min(1, amount));
    if (look === "pulse" || look === "ribbon") base.set(u, a);
    else {
      base.set(u);
      // An even share of the drops shows: half the amount, every other drop.
      group.children.forEach((drop, i) => { drop.visible = Math.floor((i + 1) * a) > Math.floor(i * a); });
    }
    record.amount = a;
    record.points = points.map((p) => world(new THREE.Vector3(...p)));
  };
  set(0);
  return { group, set };
}

export function cross(f, parent, { at = [0, 0, 0], normal = [0, 0, 1], w = 0.2, h = 0.2, color = "#ffd166", count = 24 }) {
  const group = made(f, parent), { THREE } = f;
  group.position.set(...at);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...normal).normalize());
  const depth = Math.min(w, h) * 0.6, geo = new THREE.SphereGeometry(Math.min(w, h) * 0.035, 10, 8);
  const grains = Array.from({ length: count }, (_, i) => {
    const g = new THREE.Mesh(geo, solid(f, color));
    group.add(g);
    return { g, x: (spread(i) - 0.5) * w, y: (spread(i, 2) - 0.5) * h };
  });
  const set = (u, amount = 1) => grains.forEach(({ g, x, y }, i) => {
    const k = (i / count + u) % 1;
    g.position.set(x, y, (k - 0.5) * 2 * depth);
    g.visible = Math.floor((i + 1) * amount) > Math.floor(i * amount);
  });
  set(0);
  return { group, set };
}

/** The part's own surface shades from `from` to `to` along axis: vertex colours on its own copies of its geometry and
 *  materials, so nothing else that shares them changes. Not marked as an effect: how far it has gone is the part's state. */
export function gradient(f, part, { from = "#3a7bd5", to = "#e94f37", axis = "y" } = {}) {
  const { THREE } = f, a = new THREE.Color(from), b = new THREE.Color(to), c = new THREE.Color();
  part.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(part), lo = box.min[axis], span = Math.max(box.max[axis] - lo, 1e-6);
  const meshes = [], v = new THREE.Vector3();
  part.traverse((o) => {
    if (!o.isMesh || o.name === "cut-face") return;
    o.geometry = o.geometry.clone();
    o.material = [o.material].flat().map((m) => Object.assign(m.clone(), { vertexColors: true }));
    if (o.material.length === 1) o.material = o.material[0];
    for (const m of [o.material].flat()) m.color?.set("#ffffff");
    const pos = o.geometry.attributes.position;
    o.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    const t = Array.from({ length: pos.count }, (_, i) => (o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld)[axis] - lo) / span);
    meshes.push({ o, t });
  });
  const edge = 0.12;
  const set = (u) => {
    const e = Math.max(0, Math.min(1, u)) * (1 + 2 * edge) - edge;
    for (const { o, t } of meshes) {
      const col = o.geometry.attributes.color;
      t.forEach((k, i) => { c.copy(a).lerp(b, Math.max(0, Math.min(1, (e - k) / edge + 0.5))); col.setXYZ(i, c.r, c.g, c.b); });
      col.needsUpdate = true;
    }
  };
  set(0);
  return { group: part, set };
}

/** @param {any} f @param {any} parent
 *  @param {{ at?: number[], w?: number, h?: number, color?: string, count?: number, steam?: boolean }} options */
export function bubbles(f, parent, { at = [0, 0, 0], w = 0.2, h = 0.2, color, count = 18, steam = false }) {
  const group = made(f, parent), { THREE } = f;
  group.position.set(...at);
  const tint = color ?? (steam ? "#f2f4f7" : "#dff4ff");
  const geo = new THREE.SphereGeometry(Math.min(w, h) * (steam ? 0.12 : 0.04), 14, 10);
  const all = Array.from({ length: count }, (_, i) => {
    const m = new THREE.Mesh(geo, steam ? light(f, tint, 0.35) : new THREE.MeshPhysicalMaterial({ color: tint, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false }));
    group.add(m);
    return { m, x: (spread(i) - 0.5) * w * 0.8, z: (spread(i, 3) - 0.5) * w * 0.8 };
  });
  const set = (u) => all.forEach(({ m, x, z }, i) => {
    const k = (i / count + u) % 1;
    m.position.set(x + Math.sin((k + spread(i, 5)) * Math.PI * 4) * w * 0.03, (steam ? h : 0) + k * h, z);
    m.scale.setScalar(steam ? 0.4 + k * 1.4 : 0.6 + k * 0.6);
    if (steam) m.material.opacity = 0.35 * Math.sin(k * Math.PI);
  });
  set(0);
  return { group, set };
}
