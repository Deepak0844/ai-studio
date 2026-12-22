// Measures one object on its own (the app's check page), so a loose, missing or wrongly sized part is found by numbers.
// The object module: make(f, parent) -> { group, parts: { name: Object3D }, set(move, u) }; u runs 0 to 1, 0 is rest.
import { firstSolid } from "./place-view.js";

/** spec: the storyboard's object. m: the boxes of its parts at rest and during each move (world, metres). */
export function judgeObject(spec, m) {
  const say = (why) => `${spec.name}: ${why}`;
  // Rest is every move at 0, as the pictures show it; full is every move at 1. A part that grows from nothing is only in full.
  const states = [m.rest, m.full].filter(Boolean);
  const at = (name) => m.rest[name] ?? m.full?.[name];
  const extent = (built) => {
    const low = [0, 1, 2].map((i) => Math.min(...built.map((b) => b.min[i])));
    const high = [0, 1, 2].map((i) => Math.max(...built.map((b) => b.max[i])));
    return Math.max(...high.map((v, i) => v - low[i]));
  };
  if (!states.some((st) => Object.keys(st).length)) return [say("nothing was drawn: make() must add the object to parent and return parts")];
  const out = [];
  const big = Math.max(...states.filter((st) => Object.keys(st).length).map((st) => extent(Object.values(st))));
  const near = big * 0.02;
  // shortcut: boxes, so a gap inside two overlapping boxes is missed; the AI that looks at the pictures covers that.
  const touch = (a, b) => [0, 1, 2].every((i) => a.min[i] - near <= b.max[i] && b.min[i] - near <= a.max[i]);
  // "ground" is wherever the object is fixed (floor, ceiling, wall): the shot's own check sees whether it rests on something.
  const side = (b) => Math.max(...[0, 1, 2].map((i) => b.max[i] - b.min[i]));
  // A holder still growing (under half its full size) has nothing to hold yet: the part growing on it is not loose.
  const growing = (boxes, name) => !!m.full?.[name] && side(boxes[name]) < side(m.full[name]) * 0.5;
  const joined = (boxes, part) => part.on === "ground" || !boxes[part.on] || growing(boxes, part.on) || touch(boxes[part.name], boxes[part.on]);
  for (const p of spec.parts) if (!at(p.name)) out.push(say(`the part ${p.name} was not built (make() returns parts: { "${p.name}": ... })`));
  const held = spec.free ? [] : spec.parts.filter((p) => m.rest[p.name]);
  const loose = held.filter((p) => !joined(m.rest, p));
  for (const p of loose) out.push(say(`${p.name} does not touch ${p.on}: join them`));
  for (const move of spec.moves ?? []) {
    const seen = m.moves[move.name];
    if (!seen?.changed) { out.push(say(`the move ${move.name} changes nothing: set("${move.name}", u) must move ${move.part}`)); continue; }
    for (const p of held) if (!loose.includes(p) && seen.at.some((boxes) => boxes[p.name] && !joined(boxes, p))) out.push(say(`${p.name} comes loose from ${p.on} during ${move.name}`));
  }
  // A main part that is one plain shape reads as a placeholder. A thin plate (screen, board), a rod or wire and glass are
  // what they are; a part under half the object's longest side is a detail.
  for (const [name, shape] of Object.entries(m.plain ?? {})) {
    const box = at(name);
    if (!box) continue;
    const sides = [0, 1, 2].map((i) => box.max[i] - box.min[i]).sort((a, b) => a - b);
    if (sides[2] >= big * 0.5 && sides[0] >= sides[2] * 0.12) out.push(say(`${name} is only a bare ${shape}: give it the real thing's shape and detail (app/machine.js has ready parts)`));
  }
  for (const name of m.teal ?? []) {
    if (spec.parts.find((p) => p.name === name)?.color?.toLowerCase() !== "#128577") out.push(say(`${name} is the starter's teal (#128577): use the real thing's colour`));
  }
  for (const [a, b] of m.overlaps ?? []) out.push(say(`${a === b ? `${a} has two faces` : `${a} and ${b} have faces`} in the same place, so they flicker: move one off the other by a millimetre, or light the part itself with fx.heat`));
  // The shots skip a marked object when they look for things that float, so the mark must match the storyboard's free.
  if (m.free === false && spec.free) out.push(say("it hangs in the air on purpose (free): set group.userData.free = true, so the shots do not report it floating"));
  if (m.free && !spec.free) out.push(say("it is not free in the storyboard: remove group.userData.free and fix it to what holds it"));
  const want = Math.max(...spec.size);
  if (big > want * 2 || big < want / 2) out.push(say(`its size is ${big.toFixed(2)} m, listed ${want} m: build it to size`));
  return out;
}

/** Where to look closely at one move: the middle and biggest side of everywhere its part goes, and the camera's turn
 * from the front, across the way the part travels or changes length. Null: the part is missing. */
export function closeUp(m, move) {
  const seen = [m.rest, ...(m.moves[move.name]?.at ?? [])].map((boxes) => boxes[move.part]).filter(Boolean);
  if (!seen.length) return null;
  const span = (boxes) => [0, 1, 2].map((i) => [Math.min(...boxes.map((b) => b.min[i])), Math.max(...boxes.map((b) => b.max[i]))]);
  const part = span(seen), whole = span(Object.values(m.rest));
  const side = (s) => Math.max(...s.map(([lo, hi]) => hi - lo));
  // how far each face of the part's box goes, sideways (x) and front to back (z)
  const travel = (i) => Math.max(...seen.flatMap((b) => [Math.abs(b.min[i] - seen[0].min[i]), Math.abs(b.max[i] - seen[0].max[i])]));
  const x = travel(0), z = travel(2), enough = side(part) * 0.03;
  const [wSpan, hSpan, dSpan] = whole.map(([lo, hi]) => hi - lo);
  const thinFace = dSpan < Math.max(wSpan, hSpan) * 0.35;
  const turn = Math.max(x, z) < enough ? Math.PI / 5 : z > x ? (thinFace ? 0.62 : 1.35) : 0.25;
  return { mid: part.map(([lo, hi]) => (lo + hi) / 2), size: Math.min(side(whole) * 1.1, Math.max(side(part), side(whole) * 0.35)), turn };
}

/** The world box of each listed part, without the other listed parts inside it. */
function boxes(THREE, made, names) {
  const own = new Set(names.map((n) => made.parts?.[n]).filter(Boolean));
  const out = {};
  made.group.updateWorldMatrix(true, true);
  for (const name of names) {
    const part = made.parts?.[name];
    if (!part) continue;
    part.updateWorldMatrix(true, true);
    const box = new THREE.Box3(), p = new THREE.Vector3();
    const walk = (o) => {
      if (!o.visible || (o !== part && own.has(o))) return;
      if (o.isInstancedMesh) {
        o.computeBoundingBox();
        box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
      } else if (o.isMesh) {
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 2000))) box.expandByPoint(o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld));
      }
      o.children.forEach(walk);
    };
    walk(part);
    if (!box.isEmpty()) out[name] = { min: box.min.toArray(), max: box.max.toArray() };
  }
  return out;
}

const BARE = { BoxGeometry: "box", CylinderGeometry: "cylinder", SphereGeometry: "sphere" };
/** The listed parts with a mesh painted the starter's teal. */
export function tealParts(made, names) {
  const has = (o) => (o.isMesh && [o.material].flat().some((mat) => mat.color?.getHexString() === "128577")) || o.children.some((c) => c.visible && has(c));
  return names.filter((n) => made.parts?.[n] && has(made.parts[n]));
}

/** The listed parts that are drawn with exactly one opaque box, cylinder or sphere and nothing else: { name: shape }. */
export function plainParts(made, names) {
  const own = new Set(names.map((n) => made.parts?.[n]).filter(Boolean));
  const out = {};
  for (const name of names) {
    const part = made.parts?.[name];
    if (!part) continue;
    const meshes = [];
    const walk = (o) => {
      if (!o.visible || (o !== part && own.has(o))) return;
      if (o.isMesh) meshes.push(o);
      o.children.forEach(walk);
    };
    walk(part);
    const only = meshes.length === 1 && !meshes[0].isInstancedMesh ? meshes[0] : null;
    const shape = only && BARE[only.geometry.type];
    if (shape && ![only.material].flat().some((mat) => mat.transparent)) out[name] = shape;
  }
  return out;
}

/** Everything about the object that a move can change, as text. */
function state(group) {
  group.updateWorldMatrix(true, true);
  const out = [];
  group.traverse((o) => {
    out.push(o.visible, ...o.matrixWorld.elements.map((v) => v.toFixed(4)));
    const at = o.geometry?.attributes.position;
    if (at) for (let i = 0; i < at.count; i += Math.max(1, Math.floor(at.count / 20))) out.push(at.getX(i).toFixed(4), at.getY(i).toFixed(4), at.getZ(i).toFixed(4));
    if (o.geometry) out.push(o.geometry.drawRange.count);
    for (const mat of [o.material].flat().filter(Boolean)) out.push(mat.opacity, mat.emissiveIntensity, mat.color?.getHex(), mat.emissive?.getHex());
    if (o.isInstancedMesh) out.push(o.count, ...o.instanceMatrix.array.slice(0, 320));
  });
  return out.join();
}

export function measureObject(THREE, made, spec) {
  const names = spec.parts.map((p) => p.name);
  // At rest as the object page's pictures draw it: every move set to 0, in the storyboard's order.
  const zero = () => { for (const move of spec.moves ?? []) made.set?.(move.name, 0); };
  zero();
  const rest = boxes(THREE, made, names), still = state(made.group);
  const moves = {};
  for (const move of spec.moves ?? []) {
    let changed = false;
    const at = [];
    for (const u of [0.5, 1]) {
      made.set?.(move.name, u);
      changed ||= state(made.group) !== still;
      at.push(boxes(THREE, made, names));
    }
    made.set?.(move.name, 0);
    moves[move.name] = { changed, at };
  }
  for (const move of spec.moves ?? []) made.set?.(move.name, 1);
  const full = boxes(THREE, made, names);
  zero();
  return { rest, full, moves, plain: plainParts(made, names), teal: tealParts(made, names), overlaps: sameFaces(THREE, made), free: !!made.group?.userData?.free };
}

/** The visible meshes under o. */
function shown(o, out = []) {
  if (!o.visible) return out;
  if (o.isMesh) out.push(o);
  for (const c of o.children) shown(c, out);
  return out;
}

/** How much of the given meshes a camera at eye sees: a sample of their points, each one seen when the first solid thing on
 *  the way to it is one of them (a cut made by machine.section is skipped). front: the mesh that most often stands in the way. */
function seenFrom(THREE, eye, own, all) {
  const set = new Set(own), ray = new THREE.Raycaster(), p = new THREE.Vector3(), points = [];
  for (const m of own) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 60))) points.push(m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).clone());
  }
  if (!points.length) return { share: 1, front: null };
  const before = new Map();
  const seen = points.filter((q) => {
    const to = q.clone().sub(eye), dist = to.length();
    if (!dist) return true;
    ray.set(eye, to.normalize());
    ray.far = dist * 1.001;
    const hit = firstSolid(ray.intersectObjects(all, false));
    if (!hit || set.has(hit.object)) return true;
    before.set(hit.object, (before.get(hit.object) ?? 0) + 1);
    return false;
  });
  const front = [...before].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { share: seen.length / points.length, front };
}

/** The name of the listed part a mesh belongs to (the nearest one, when parts sit inside parts). */
function partNamer(made) {
  const owner = new Map();
  for (const [name, part] of Object.entries(made.parts ?? {})) part?.traverse?.((o) => { if (!owner.has(o) || owner.get(o).depth < depthOf(o, part)) owner.set(o, { name, depth: depthOf(o, part) }); });
  return (mesh) => owner.get(mesh)?.name ?? (mesh.name || "a mesh");
}

/** The parts a shot names, looked at from that shot's place camera (views: object-draw.ts objectViews) with the object in the
 *  shot's end state. A part that none of the place's cameras can see is a fault now, before any still is drawn. */
export function viewFaults(THREE, made, spec, views = []) {
  const out = [];
  for (const v of views) {
    for (const [move, u] of Object.entries(v.state ?? {})) made.set?.(move, u);
    made.group.updateWorldMatrix(true, true);
    const all = shown(made.group), size = new THREE.Box3().setFromObject(made.group).getSize(new THREE.Vector3()).length();
    const hidden = [], nameOf = partNamer(made);
    for (const name of v.parts) {
      const part = made.parts?.[name], own = part ? shown(part) : [];
      if (!own.length) continue; // not built: judgeObject says so
      const mid = new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
      let best = { share: 0, front: null };
      for (const d of v.from) {
        const eye = mid.clone().addScaledVector(new THREE.Vector3(...d).normalize(), size * 2 + 0.1);
        made.group.traverse((o) => o.userData?.section?.aim(eye));
        made.group.updateWorldMatrix(true, true);
        const look = seenFrom(THREE, eye, own, all);
        if (look.share >= best.share) best = look;
      }
      if (best.share < 0.1) hidden.push(`${name} ${Math.round(best.share * 100)}%${best.front ? ` behind ${nameOf(best.front)}` : ""}`);
    }
    if (hidden.length) out.push(`${spec.name}: from ${v.id}'s camera (the ${v.place} view${v.from.length > 1 ? " from either side" : ""}) these parts it names are hidden (share in view, and what stands in front): ${hidden.join(", ")}. Open what stands in front: a closed body round them is cut with machine.section(f, thatBody), which turns the cut to each shot's camera; a part they sit behind (a disc, a cover) is moved or cut back so they show; never make anything see-through`);
    for (const move of Object.keys(v.state ?? {})) made.set?.(move, 0);
  }
  return out;
}

/** Pairs of parts with faces in the same place, facing the same way (they flicker in the film: a glow laid flat on a disc).
 *  Rays from the six sides over a grid on the object: two hits on different meshes at the same depth with the same facing.
 *  A housing's own cut faces (machine.section) share its shape on purpose and are left out. */
export function sameFaces(THREE, made) {
  made.group.updateWorldMatrix(true, true);
  const all = shown(made.group).filter((o) => o.name !== "cut-face");
  if (all.length < 2) return [];
  const box = new THREE.Box3().setFromObject(made.group), size = box.getSize(new THREE.Vector3()), eps = size.length() * 1e-4;
  const nameOf = partNamer(made);
  const ray = new THREE.Raycaster(), pairs = new Map(), N = 16;
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const dir = new THREE.Vector3().setComponent(axis, -sign), [i, j] = [0, 1, 2].filter((k) => k !== axis);
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      const from = new THREE.Vector3();
      from.setComponent(axis, sign > 0 ? box.max.getComponent(axis) + 1 : box.min.getComponent(axis) - 1);
      from.setComponent(i, box.min.getComponent(i) + ((a + 0.5) / N) * size.getComponent(i));
      from.setComponent(j, box.min.getComponent(j) + ((b + 0.5) / N) * size.getComponent(j));
      ray.set(from, dir);
      const hits = ray.intersectObjects(all, false).slice(0, 4);
      for (let k = 0; k + 1 < hits.length; k++) {
        const h = hits[k], g = hits[k + 1];
        if (h.object === g.object || h.object.geometry === g.object.geometry || g.distance - h.distance > eps || !h.face || !g.face) continue;
        const nh = h.face.normal.clone().transformDirection(h.object.matrixWorld), ng = g.face.normal.clone().transformDirection(g.object.matrixWorld);
        if (nh.dot(ng) < 0.995) continue; // back to back (a bolt head on a plate) does not flicker
        if (looksSame(h.object.material, g.object.material)) continue; // the same look either way: nothing flickers
        const pair = [nameOf(h.object), nameOf(g.object)].sort();
        pairs.set(pair.join("|"), pair);
      }
    }
  }
  return [...pairs.values()].slice(0, 3);
}

/** Two materials that draw a face the same: one material, or the same colour, glow and texture. */
function looksSame(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b) || a.type !== b.type || a.map || b.map) return false;
  const hex = (c) => c?.getHex?.() ?? null;
  return hex(a.color) === hex(b.color) && hex(a.emissive) === hex(b.emissive) && (a.emissiveIntensity ?? 0) === (b.emissiveIntensity ?? 0) && a.opacity === b.opacity;
}

/** How deep o sits under part (0: part itself), so the nearest listed part owns a mesh. */
function depthOf(o, part) {
  let d = 0;
  for (let x = o; x && x !== part; x = x.parent) d++;
  return d;
}
