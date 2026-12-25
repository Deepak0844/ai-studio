// Soft moves: a part that changes shape, not only place. Each returns { set(u) }: u 0 at rest to 1 done, and the same u
// always gives the same shape. Call set from the object's set(move, u). Give a part that bends enough segments along it.
//   import * as soft from "../app/soft.js";
// Two moves on one part add up, in the order they were made.
//   soft.squeeze(f, part, { axis: "y", to: 0.6 })   shorter along axis and wider across, keeping its volume, on its base
//   soft.bend(f, part, { axis: "y", angle: 60 })    bends along axis from its base toward +x (+y if axis is x), the tip turned by angle°
//   soft.swell(f, part, { to: 1.4 })                grows (or shrinks, to < 1) evenly about its middle
//   soft.split(f, part, { axis: "x", gap: 0.3 })    two halves that move apart by gap x its size; both show solid cut faces
//   soft.melt(f, part, { sag: 0.5 })                the top sinks by sag x its height and the base spreads; the base stays
import { clipWith } from "./reveal.js";

const AXES = { x: 0, y: 1, z: 2 };

/** The part's meshes with their rest positions in the part's own frame, and the part's rest box in that frame. */
function rest(f, part) {
  const { THREE } = f;
  part.updateWorldMatrix(true, true);
  const inv = part.matrixWorld.clone().invert(), meshes = [], box = new THREE.Box3(), v = new THREE.Vector3();
  part.traverse((o) => {
    if (!o.isMesh || o.name === "cut-face" || !o.geometry?.attributes?.position) return;
    if (!o.userData.rest) {
      o.geometry = o.geometry.clone(); // its own copy: a geometry another part shares never moves with this one
      o.userData.rest = Float32Array.from(o.geometry.attributes.position.array);
    }
    const toPart = inv.clone().multiply(o.matrixWorld), back = toPart.clone().invert();
    const at = o.userData.rest;
    for (let i = 0; i < at.length; i += 3) box.expandByPoint(v.set(at[i], at[i + 1], at[i + 2]).applyMatrix4(toPart));
    meshes.push({ o, toPart, back });
  });
  return { meshes, box };
}

const moves = new WeakMap(); // mesh -> its soft moves in the order they were made: { toPart, back, u, to }

/** Moves every vertex from rest through each of its mesh's moves, `to(p)` (in the part's frame) being this one's; how far
 *  each has gone is kept on the meshes for the object check. */
function deform(f, r, u, to) {
  const v = new f.THREE.Vector3();
  for (const m of r.meshes) {
    const { o } = m, pos = o.geometry.attributes.position, at = o.userData.rest;
    if (!moves.has(o)) moves.set(o, []);
    const all = moves.get(o);
    if (!all.includes(m)) all.push(m);
    Object.assign(m, { u, to });
    const going = all.filter((x) => x.u !== 0);
    for (let i = 0; i < pos.count; i++) {
      v.fromArray(at, 3 * i);
      for (const x of going) v.set(...x.to(v.applyMatrix4(x.toPart).toArray())).applyMatrix4(x.back);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingBox();
    o.geometry.computeBoundingSphere();
    o.userData.deform = all.length > 1 ? all.map((x) => x.u).join(" ") : u;
  }
}

const clamp = (u) => Math.max(0, Math.min(1, u));

export function squeeze(f, part, { axis = "y", to = 0.6 } = {}) {
  const r = rest(f, part), a = AXES[axis], mid = r.box.getCenter(new f.THREE.Vector3()).toArray(), base = r.box.min.getComponent(a);
  const set = (u) => {
    const s = 1 + (to - 1) * clamp(u), across = 1 / Math.sqrt(s);
    deform(f, r, clamp(u), (p) => p.map((x, i) => (i === a ? base + (x - base) * s : mid[i] + (x - mid[i]) * across)));
  };
  set(0);
  return { set };
}

export function bend(f, part, { axis = "y", angle = 60 } = {}) {
  const r = rest(f, part), a = AXES[axis], side = a === 0 ? 1 : 0; // it bends toward +x (toward +y when axis is x), as the front camera sees it
  const base = r.box.min.getComponent(a), len = Math.max(r.box.max.getComponent(a) - base, 1e-9), mid = r.box.getCenter(new f.THREE.Vector3()).getComponent(side);
  const set = (u) => {
    const theta = (angle * Math.PI / 180) * clamp(u);
    deform(f, r, clamp(u), (p) => {
      if (theta < 1e-9) return p;
      const R = len / theta, along = p[a] - base, phi = (along / len) * theta, off = p[side] - mid;
      const q = [...p];
      q[side] = mid + R - (R - off) * Math.cos(phi);
      q[a] = base + (R - off) * Math.sin(phi);
      return q;
    });
  };
  set(0);
  return { set };
}

export function swell(f, part, { to = 1.4 } = {}) {
  const r = rest(f, part), mid = r.box.getCenter(new f.THREE.Vector3()).toArray();
  const set = (u) => { const s = 1 + (to - 1) * clamp(u); deform(f, r, clamp(u), (p) => p.map((x, i) => mid[i] + (x - mid[i]) * s)); };
  set(0);
  return { set };
}

export function melt(f, part, { sag = 0.5 } = {}) {
  const r = rest(f, part), mid = r.box.getCenter(new f.THREE.Vector3()).toArray(), base = r.box.min.y, h = Math.max(r.box.max.y - base, 1e-9);
  const set = (u) => {
    const k = clamp(u) * sag;
    deform(f, r, clamp(u), (p) => {
      const t = (p[1] - base) / h, spread = 1 + k * 0.8 * (1 - t);
      return [mid[0] + (p[0] - mid[0]) * spread, base + (p[1] - base) * (1 - k), mid[2] + (p[2] - mid[2]) * spread];
    });
  };
  set(0);
  return { set };
}

/** Two halves of the part, each its own copy cut at the middle with a solid face, moving apart along axis. The part's own
 *  meshes are hidden; the halves are its children, so whatever moves the part moves them. */
export function split(f, part, { axis = "x", gap = 0.3, color = null } = {}) {
  const { THREE } = f, a = AXES[axis];
  const own = [...part.children];
  part.updateWorldMatrix(true, true);
  const restBox = new THREE.Box3();
  for (const c of own) restBox.union(new THREE.Box3().setFromObject(c));
  const inv = part.matrixWorld.clone().invert(), local = restBox.clone().applyMatrix4(inv);
  const size = Math.max(...local.getSize(new THREE.Vector3()).toArray()), mid = local.getCenter(new THREE.Vector3());
  const halves = [-1, 1].map((sign) => {
    const half = new THREE.Group();
    for (const c of own) half.add(c.clone());
    part.add(half);
    const plane = new THREE.Plane();
    const place = () => {
      // In the part's frame: keep the sign side of the middle, moved with the half; then into the world, as clipping needs.
      half.updateWorldMatrix(true, true);
      const n = new THREE.Vector3().setComponent(a, sign), point = mid.clone().setComponent(a, mid.getComponent(a) + half.position.getComponent(a));
      plane.setFromNormalAndCoplanarPoint(n, point).applyMatrix4(part.matrixWorld);
    };
    clipWith(f, half, [plane], { color, aim: place });
    return { half, sign, place };
  });
  for (const c of own) c.visible = false;
  const set = (u) => {
    for (const { half, sign, place } of halves) {
      half.position.set(0, 0, 0).setComponent(a, (sign * gap * size * clamp(u)) / 2);
      place();
    }
  };
  set(0);
  return { set, halves: halves.map((h) => h.half) };
}
