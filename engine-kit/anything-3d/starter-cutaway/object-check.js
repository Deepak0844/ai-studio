// Measures one object on its own (the app's check page), so a loose, missing or wrongly sized part is found by numbers.
// The object module: make(f, parent) -> { group, parts: { name: Object3D }, set(move, u) }; u runs 0 to 1, 0 is rest.
import { statesOf } from "./algo.js";
import { cast, firstSolid } from "./place-view.js";
import { realLabel } from "./scale.js";

/** Words that say a part really is a sphere or a cylinder; a box is never let off. */
export const REAL_SHAPE = { sphere: /\b(ball|balls|sphere|spherical|globe|bead|pellet|drop)\b/i, cylinder: /\b(cylinder|cylindrical|rod|disc|disk|pin|shaft|peg|tube)\b/i };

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
  // Measured contact (m.contact, from the meshes) when there is one; boxes only when it was not measured.
  const touch = (a, b) => [0, 1, 2].every((i) => a.min[i] - near <= b.max[i] && b.min[i] - near <= a.max[i]);
  // "ground" is wherever the object is fixed (floor, ceiling, wall): the shot's own check sees whether it rests on something.
  const side = (b) => Math.max(...[0, 1, 2].map((i) => b.max[i] - b.min[i]));
  // A holder still growing (under half its full size) has nothing to hold yet: the part growing on it is not loose.
  const growing = (boxes, name) => !!m.full?.[name] && side(boxes[name]) < side(m.full[name]) * 0.5;
  // What is wrong with how a part is held, or null: measured contact (m.contact) by how it is held, else boxes touching.
  const wrong = (boxes, gaps, part) => {
    if (part.on === "ground" || !boxes[part.on] || growing(boxes, part.on)) return null;
    const g = gaps?.[part.name];
    if (!g) return touch(boxes[part.name], boxes[part.on]) ? null : "touch";
    const how = part.held ?? "fixed";
    if (how === "flexible") return Math.min(...(g.ends ?? [g.d])) < near ? null : "flexible";
    if (!(g.d < near)) return "touch";
    return how === "rests" && !g.above ? "rests" : null;
  };
  const said = {
    touch: (p) => `${p.name} does not touch ${p.on}: join them`,
    rests: (p) => `${p.name} rests on ${p.on} but does not sit on top of it: put it on ${p.on}'s upper face`,
    flexible: (p) => `${p.name} is flexible but neither of its ends touches ${p.on}: fix an end to it`,
  };
  for (const p of spec.parts) if (!at(p.name)) out.push(say(`the part ${p.name} was not built (make() returns parts: { "${p.name}": ... })`));
  const held = spec.free ? [] : spec.parts.filter((p) => m.rest[p.name]);
  const loose = held.filter((p) => wrong(m.rest, m.contact?.rest, p));
  for (const p of loose) out.push(say(said[wrong(m.rest, m.contact?.rest, p)](p)));
  for (const move of spec.moves ?? []) {
    const seen = m.moves[move.name];
    if (!seen?.changed) { out.push(say(`the move ${move.name} changes nothing: set("${move.name}", u) must move ${move.part}`)); continue; }
    const gaps = m.contact?.moves?.[move.name];
    for (const p of held) if (!loose.includes(p) && seen.at.some((boxes, k) => boxes[p.name] && wrong(boxes, gaps?.[k], p))) out.push(say(`${p.name} comes loose from ${p.on} during ${move.name}`));
  }
  // A main part that is one plain shape reads as a placeholder. A thin plate (screen, board), a rod or wire and glass are
  // what they are; a part under half the object's longest side is a detail.
  for (const [name, shape] of Object.entries(m.plain ?? {})) {
    const box = at(name);
    if (!box) continue;
    // A part that is that shape in life (a ball, a rod, a disc), as its storyboard says, or a grain of many, is not a placeholder.
    const part = spec.parts.find((p) => p.name === name);
    if (part?.build === "particles" || (REAL_SHAPE[shape] && REAL_SHAPE[shape].test(part?.shape ?? ""))) continue;
    const sides = [0, 1, 2].map((i) => box.max[i] - box.min[i]).sort((a, b) => a - b);
    if (sides[2] >= big * 0.5 && sides[0] >= sides[2] * 0.12) out.push(say(`${name} is only a bare ${shape}: give it the real thing's shape and detail (app/machine.js has ready parts)`));
  }
  for (const name of m.teal ?? []) {
    if (spec.parts.find((p) => p.name === name)?.color?.toLowerCase() !== "#128577") out.push(say(`${name} is the starter's teal (#128577): use the real thing's colour`));
  }
  for (const name of m.open ?? []) out.push(say(`${name} is cut open but its mesh is not closed, so the cut shows a hole instead of a solid face: close it or cap it`));
  for (const name of m.apart ?? []) {
    const { on } = spec.parts.find((p) => p.name === name);
    out.push(say(`${name} is grown from ${on} (one thing in life) but its skin was made on its own, so it looks stuck on: make both in one fitted() call from app/blob.js, or one blob`));
  }
  for (const [a, b] of m.overlaps ?? []) out.push(say(`${a === b ? `${a} has two faces` : `${a} and ${b} have faces`} in the same place, so they flicker: move one off the other by a millimetre, or light the part itself with fx.heat`));
  // The shots skip a marked object when they look for things that float, so the mark must match the storyboard's free.
  if (m.free === false && spec.free) out.push(say("it hangs in the air on purpose (free): set group.userData.free = true, so the shots do not report it floating"));
  if (m.free && !spec.free) out.push(say("it is not free in the storyboard: remove group.userData.free and fix it to what holds it"));
  // Sizes are real; an object built at spec.scale (a grain of dust at 100000×) is measured back in real metres.
  const want = Math.max(...spec.size), scale = spec.scale ?? 1, life = big / scale;
  if (life > want * 2 || life < want / 2) out.push(say(scale === 1 ? `its size is ${big.toFixed(2)} m, listed ${want} m: build it to size` : `its size is ${realLabel(life)} in life (built ${big.toFixed(2)} m at ${scale}×), listed ${want} m: build it to size`));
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

/** A mesh with an edge that only one triangle uses, after points in the same place are joined: its cut would show a hole,
 *  because the solid cut face is drawn from the mesh's own inside. */
function isOpen(geometry) {
  const at = geometry?.attributes?.position;
  if (!at?.count) return false;
  if (!geometry.boundingBox) geometry.computeBoundingBox?.();
  const bb = geometry.boundingBox, span = bb ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) : 1;
  const eps = Math.max(span * 1e-5, 1e-9), ids = new Map(), weld = [];
  for (let i = 0; i < at.count; i++) {
    const key = `${Math.round(at.getX(i) / eps)},${Math.round(at.getY(i) / eps)},${Math.round(at.getZ(i) / eps)}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    weld.push(ids.get(key));
  }
  const index = geometry.index ? Array.from(geometry.index.array) : weld.map((_, i) => i);
  const edges = new Map();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const tri = [weld[index[t]], weld[index[t + 1]], weld[index[t + 2]]];
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue; // a point at a pole, not a face
    for (const [a, b] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]]) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (const n of edges.values()) if (n === 1) return true;
  return false;
}

/** The listed parts with a cut mesh (its material has clipping planes) that is open. */
export function openCuts(made, names) {
  const own = new Set(names.map((n) => made.parts?.[n]).filter(Boolean));
  const out = [];
  for (const name of names) {
    const part = made.parts?.[name];
    if (!part) continue;
    let open = false;
    const walk = (o) => {
      if (open || (o !== part && own.has(o)) || o.name === "cut-face") return;
      if (o.isMesh && !o.isInstancedMesh && [o.material].flat().some((m) => m?.clippingPlanes?.length) && isOpen(o.geometry)) open = true;
      o.children.forEach(walk);
    };
    walk(part);
    if (open) out.push(name);
  }
  return out;
}

/** Everything about the object that a move can change, as text: places, shapes (soft.js), colours (fx.gradient). seen: only of what shows. */
function state(group, seen = false) {
  group.updateWorldMatrix(true, true);
  const out = [];
  group[seen ? "traverseVisible" : "traverse"]((o) => {
    out.push(o.visible, ...o.matrixWorld.elements.map((v) => v.toFixed(4)));
    const at = o.geometry?.attributes.position;
    if (at) for (let i = 0; i < at.count; i += Math.max(1, Math.floor(at.count / 20))) out.push(at.getX(i).toFixed(4), at.getY(i).toFixed(4), at.getZ(i).toFixed(4));
    const tint = o.geometry?.attributes.color;
    if (tint) for (let i = 0; i < tint.count; i += Math.max(1, Math.floor(tint.count / 20))) out.push(tint.getX(i).toFixed(3), tint.getY(i).toFixed(3), tint.getZ(i).toFixed(3));
    if (o.geometry) out.push(o.geometry.drawRange.count, o.userData.deform ?? "");
    for (const mat of [o.material].flat().filter(Boolean)) out.push(mat.opacity, mat.emissiveIntensity, mat.color?.getHex(), mat.emissive?.getHex());
    if (o.isInstancedMesh) out.push(o.count, ...o.instanceMatrix.array.slice(0, 320));
  });
  return out.join();
}

/** An algorithm film's thing: every way its step(a, b, k) and spot(id) can fail the shots, seen at the first, middle and last step. */
export function actFaults(THREE, made, name, { start, steps }) {
  const say = (why) => `${name}: ${why}`, out = [];
  if (typeof made.step !== "function") return [say("it acts, but make() returns no step(a, b, k): the app draws the run with it")];
  if (typeof made.spot !== "function") out.push(say("it acts, but make() returns no spot(id): the boy points at what it gives"));
  const states = statesOf(start, steps), last = steps.length - 1;
  let paint = 0; // a value painted on a canvas shows only as a new picture
  const drawn = (i, k) => {
    made.step(states[i], states[i + 1], k);
    const all = [state(made.group, true)]; // what is hidden may stand anywhere
    paint = 0;
    made.group.traverseVisible((o) => {
      if (o.isInstancedMesh) all.push(...Array.from(o.instanceMatrix.array, (v) => v.toFixed(3)), ...Array.from(o.instanceColor?.array ?? [], (v) => v.toFixed(3)));
      for (const m of [o.material].flat().filter(Boolean)) paint += m.map?.version ?? 0;
    });
    return all.join();
  };
  const changes = (s) => ["look", "out", "done"].some((k) => s[k]?.length) || ["link", "value", "at"].some((k) => Object.keys(s[k] ?? {}).length);
  for (const i of new Set([0, Math.floor(last / 2), last])) {
    const before = drawn(i, 0), was = paint, after = drawn(i, 1), n = `step ${i + 1}`;
    if (changes(steps[i]) && before === after && was === paint) out.push(say(`${n} changes nothing that is seen: step(a, b, k) must show ${JSON.stringify(steps[i]).slice(0, 160)}`));
    if (i < last && drawn(i + 1, 0) !== after) out.push(say(`it jumps between ${n} and step ${i + 2}: step(b, c, 0) must draw what step(a, b, 1) drew`));
    drawn(i === last ? 0 : last, 1);
    if (drawn(i, 1) !== after) out.push(say(`${n} is drawn another way after other steps: step(a, b, k) must follow from a, b and k alone, and keep nothing between calls`));
  }
  if (typeof made.spot === "function") {
    made.step(states[0], states[0], 0);
    made.group.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(made.group), size = box.getSize(new THREE.Vector3()).length();
    const off = start.items.filter((id) => { const p = made.spot(id); return !p || ![p.x, p.y, p.z].every(Number.isFinite) || box.distanceToPoint(p) > size * 0.1; });
    if (off.length) out.push(say(`spot(id) gives no point on the thing for ${off.slice(0, 5).join(", ")}${off.length > 5 ? ` and ${off.length - 5} others` : ""}: it is the world position of the front of that item's piece`));
  }
  return out;
}

export function measureObject(THREE, made, spec) {
  const names = spec.parts.map((p) => p.name);
  // At rest as the object page's pictures draw it: every move set to 0, in the storyboard's order.
  const zero = () => { for (const move of spec.moves ?? []) made.set?.(move.name, 0); };
  zero();
  made.group.updateWorldMatrix(true, true);
  const whole = new THREE.Box3().setFromObject(made.group).getSize(new THREE.Vector3());
  const reach = Math.max(whole.x, whole.y, whole.z) * 0.04; // twice the 2% the judge allows, so every gap it needs is measured
  const contacts = () => contactsOf(THREE, made, spec, names, reach);
  const rest = boxes(THREE, made, names), still = state(made.group), contact = { rest: contacts(), moves: {} };
  const moves = {};
  for (const move of spec.moves ?? []) {
    let changed = false;
    const at = [], gaps = [];
    for (const u of [0.5, 1]) {
      made.set?.(move.name, u);
      changed ||= state(made.group) !== still;
      at.push(boxes(THREE, made, names));
      gaps.push(contacts());
    }
    made.set?.(move.name, 0);
    moves[move.name] = { changed, at };
    contact.moves[move.name] = gaps;
  }
  for (const move of spec.moves ?? []) made.set?.(move.name, 1);
  const full = boxes(THREE, made, names);
  zero();
  return { rest, full, moves, contact, plain: plainParts(made, names), teal: tealParts(made, names), open: openCuts(made, names), apart: apartSkins(made, spec), overlaps: sameFaces(THREE, made), free: !!made.group?.userData?.free };
}

/** Where each part is as built, for whoever makes the shots: "name x,y,z WxHxD" (its middle and size in the object's own frame),
 *  then "> x,y,z" where its moves take it when all are done. Lines short enough for a console message to carry whole. */
export function cardLines(measured, most = 220) {
  const round = (v) => Math.round(v * 1e4) / 1e4 || 0;
  const key = (b) => b.min.map((v, i) => round((v + b.max[i]) / 2)).join(",");
  const parts = Object.entries(measured.rest).map(([name, b]) => {
    const end = measured.full[name], size = b.min.map((v, i) => round(b.max[i] - v)).join("x");
    return `${name} ${key(b)} ${size}${end && key(end) !== key(b) ? ` > ${key(end)}` : ""}`;
  });
  const lines = [];
  for (const p of parts) {
    if (lines.length && lines.at(-1).length + p.length + 2 <= most) lines[lines.length - 1] += `; ${p}`;
    else lines.push(p);
  }
  return lines;
}

/** The visible meshes of a listed part, without the other listed parts inside it. */
function ownMeshes(made, names, name) {
  const own = new Set(names.map((n) => made.parts?.[n]).filter(Boolean)), part = made.parts?.[name], out = [];
  const walk = (o) => {
    if (!o.visible || (o !== part && own.has(o)) || o.name === "cut-face") return;
    if (o.isMesh) out.push(o);
    o.children.forEach(walk);
  };
  if (part) walk(part);
  return out;
}

/** The parts grown from another part whose skins (blob.js) all came from other calls than their holder's. A part or a holder
 *  that is not a blob.js skin says nothing. */
export function apartSkins(made, spec) {
  const names = spec.parts.map((p) => p.name);
  const skins = (name) => new Set(ownMeshes(made, names, name).map((o) => o.geometry.userData?.skin).filter(Boolean));
  return spec.parts.filter((p) => p.held === "grown").filter((p) => {
    const mine = skins(p.name), theirs = skins(p.on);
    return mine.size && theirs.size && ![...mine].some((id) => theirs.has(id));
  }).map((p) => p.name);
}

/** Points over a part's meshes, in the world: up to 160 of its vertices; an instanced mesh gives each instance's box corners. */
function partPoints(THREE, meshes) {
  const out = [], p = new THREE.Vector3(), mat = new THREE.Matrix4();
  for (const mesh of meshes) {
    if (mesh.isInstancedMesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox, step = Math.max(1, Math.floor(mesh.count / 50));
      for (let k = 0; k < mesh.count; k += step) {
        mesh.getMatrixAt(k, mat);
        mat.premultiply(mesh.matrixWorld);
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) out.push(new THREE.Vector3(x, y, z).applyMatrix4(mat));
      }
      continue;
    }
    const n = mesh.geometry.attributes.position.count, step = Math.max(1, Math.floor((n * meshes.length) / 160));
    for (let i = 0; i < n; i += step) out.push(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).clone());
  }
  return out;
}

/** The holder's triangles near a box (world): an instanced mesh gives each instance's box as two triangles a face. */
function nearTriangles(THREE, meshes, near) {
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), tb = new THREE.Box3(), mat = new THREE.Matrix4();
  const keep = (x, y, z) => { tb.setFromPoints([x, y, z]); if (tb.intersectsBox(near)) out.push(new THREE.Triangle(x.clone(), y.clone(), z.clone())); };
  const boxTris = (bb, m) => {
    const v = [];
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) v.push(new THREE.Vector3(x, y, z).applyMatrix4(m));
    for (const [i, j, k, l] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { keep(v[i], v[j], v[k]); keep(v[i], v[k], v[l]); }
  };
  for (const mesh of meshes) {
    if (mesh.isInstancedMesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      for (let k = 0; k < mesh.count; k++) { mesh.getMatrixAt(k, mat); boxTris(mesh.geometry.boundingBox, mat.premultiply(mesh.matrixWorld)); }
      continue;
    }
    const at = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const count = index ? index.count : at.count;
    for (let t = 0; t + 2 < count; t += 3) {
      const [i, j, k] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
      mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld);
      mesh.getVertexPosition(j, b).applyMatrix4(mesh.matrixWorld);
      mesh.getVertexPosition(k, c).applyMatrix4(mesh.matrixWorld);
      keep(a, b, c);
    }
  }
  return out;
}

/** How close a part comes to its holder: d, the closest distance from the part's points to the holder's surface; above,
 *  whether the part's middle is higher than the place it comes closest to the holder; ends, the closest distance from each end tenth of the part
 *  along its longest side. Infinity when nothing of the holder is within reach. */
export function gap(THREE, partMeshes, holderMeshes, reach) {
  const points = partPoints(THREE, partMeshes);
  if (!points.length) return { d: Infinity, above: true, ends: [Infinity, Infinity] };
  const near = new THREE.Box3().setFromPoints(points).expandByScalar(reach);
  const tris = nearTriangles(THREE, holderMeshes, near);
  // a fine skin has a hundred thousand triangles: each run of 32 has a box, and a run farther than what is found is left out
  const runs = [];
  for (let i = 0; i < tris.length; i += 32) {
    const some = tris.slice(i, i + 32);
    runs.push({ tris: some, box: new THREE.Box3().setFromPoints(some.flatMap((t) => [t.a, t.b, t.c])) });
  }
  const q = new THREE.Vector3();
  const closest = (p) => {
    let best = Infinity, at = null, from = 0;
    const look = (i) => {
      for (const t of runs[i].tris) {
        t.closestPointToPoint(p, q);
        const d = q.distanceToSquared(p);
        if (d < best || (d === best && i < from)) { best = d; at = q.clone(); from = i; } // of equals, the first one listed
      }
    };
    // the nearest box first: its answer rules out nearly all the others
    const away = runs.map((run) => run.box.distanceToPoint(p) ** 2);
    const first = away.indexOf(Math.min(...away));
    if (first >= 0) look(first);
    runs.forEach((_, i) => { if (i !== first && away[i] <= best) look(i); });
    return { d: Math.sqrt(best), at };
  };
  // above: the part's middle is higher than where it touches the holder (at touching faces both points are level)
  const middle = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3()).y;
  let d = Infinity, above = true;
  const each = points.map((p) => {
    const c = closest(p);
    if (c.d < d) { d = c.d; above = middle >= c.at.y; }
    return c.d;
  });
  // the ends: the tenth of the points at each end of the part's longest side
  const size = new THREE.Box3().setFromPoints(points).getSize(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
  const order = points.map((p, i) => [p[axis], i]).sort((m, n) => m[0] - n[0]), tenth = Math.max(1, Math.round(points.length / 10));
  const end = (list) => Math.min(...list.map(([, i]) => each[i]));
  return { d, above, ends: [end(order.slice(0, tenth)), end(order.slice(-tenth))] };
}

/** The gap of each part held by another listed part, as the object stands now. */
function contactsOf(THREE, made, spec, names, reach) {
  made.group.updateWorldMatrix(true, true);
  const out = {};
  for (const p of spec.parts) {
    if (p.on === "ground" || !names.includes(p.on)) continue;
    const mine = ownMeshes(made, names, p.name), theirs = ownMeshes(made, names, p.on);
    if (mine.length && theirs.length) out[p.name] = gap(THREE, mine, theirs, reach);
  }
  return out;
}

/** The visible meshes under o. */
function shown(o, out = []) {
  if (!o.visible) return out;
  if (o.isMesh) out.push(o);
  for (const c of o.children) shown(c, out);
  return out;
}

/** Whether a mesh is cut by machine.section (its handle has the one plane). */
function flatCut(m) {
  for (let o = m; o; o = o.parent) if (o.userData?.section) return !!o.userData.section.plane;
  return false;
}

/** How much of the given meshes a camera at eye sees: a sample of their points, each one seen when the first solid thing on
 *  the way to it is one of them (a cut made by machine.section is skipped). front: the mesh that most often stands in the way.
 *  gone: the share of their points that a flat cut (machine.section) has taken away; a slice or a peel does so on purpose. */
function seenFrom(THREE, eye, own, all) {
  const set = new Set(own), ray = new THREE.Raycaster(), p = new THREE.Vector3(), points = [];
  let real = 0, cut = 0; // real: the points that are not on a cut's own face
  for (const m of own) {
    const n = m.geometry.attributes.position.count, face = m.name === "cut-face", flat = !face && flatCut(m);
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 60))) {
      const q = m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).clone();
      points.push(q);
      if (!face) real++;
      if (flat && !firstSolid([{ object: m, point: q }])) cut++;
    }
  }
  if (!points.length) return { share: 1, front: null, gone: 0 };
  const before = new Map();
  const seen = points.filter((q) => {
    const to = q.clone().sub(eye), dist = to.length();
    if (!dist) return true;
    ray.set(eye, to.normalize());
    ray.far = dist * 1.001;
    const hit = firstSolid(cast(ray, all));
    if (!hit || set.has(hit.object)) return true;
    before.set(hit.object, (before.get(hit.object) ?? 0) + 1);
    return false;
  });
  const front = [...before].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { share: seen.length / points.length, front, gone: cut / Math.max(1, real) };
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
    const hidden = [], lost = [], nameOf = partNamer(made);
    for (const name of v.parts) {
      const part = made.parts?.[name], own = part ? shown(part) : [];
      if (!own.length) continue; // not built: judgeObject says so
      const mid = new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
      let best = { share: 0, front: null }, gone = 1;
      for (const d of v.from) {
        const eye = mid.clone().addScaledVector(new THREE.Vector3(...d).normalize(), size * 2 + 0.1);
        made.group.traverse((o) => o.userData?.section?.aim(eye));
        made.group.updateWorldMatrix(true, true);
        const look = seenFrom(THREE, eye, own, all);
        if (look.share >= best.share) best = look;
        gone = Math.min(gone, look.gone);
      }
      if (gone >= 0.85) { lost.push(`${name} ${Math.round(gone * 100)}%`); continue; } // a part cut through its middle loses half; the most in a good film was 75%, a room squeezed small
      if (best.share < 0.1) hidden.push(`${name} ${Math.round(best.share * 100)}%${best.front ? ` behind ${nameOf(best.front)}` : ""}`);
    }
    if (hidden.length) out.push(`${spec.name}: from ${v.id}'s camera (the ${v.place} view${v.from.length > 1 ? " from either side" : ""}) these parts it names are hidden (share in view, and what stands in front): ${hidden.join(", ")}. Open what stands in front: a closed body round them is cut with machine.section(f, thatBody), which turns the cut to each shot's camera; a part they sit behind (a disc, a cover) is moved or cut back so they show; never make anything see-through`);
    if (lost.length) out.push(`${spec.name}: from ${v.id}'s camera (the ${v.place} view${v.from.length > 1 ? " from either side" : ""}) the cut takes these parts it names away (share gone): ${lost.join(", ")}. The cut runs through the middle of what it is given, facing the camera, and removes all that is in front of it: build these parts with their middle on that plane so they are cut in half, or leave them out of the group that is cut`);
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
      const hits = cast(ray, all).slice(0, 4);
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
