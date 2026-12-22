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
