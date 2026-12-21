// Measures one object on its own (the app's check page), so a loose, missing or wrongly sized part is found by numbers.
// The object module: make(f, parent) -> { group, parts: { name: Object3D }, set(move, u) }; u runs 0 to 1, 0 is rest.

/** spec: the storyboard's object. m: the boxes of its parts at rest and during each move (world, metres). */
export function judgeObject(spec, m) {
  const say = (why) => `${spec.name}: ${why}`;
  const built = Object.values(m.rest);
  if (!built.length) return [say("nothing was drawn: make() must add the object to parent and return parts")];
  const out = [];
  const low = [0, 1, 2].map((i) => Math.min(...built.map((b) => b.min[i])));
  const high = [0, 1, 2].map((i) => Math.max(...built.map((b) => b.max[i])));
  const big = Math.max(...high.map((v, i) => v - low[i]));
  const near = big * 0.02;
  // shortcut: boxes, so a gap inside two overlapping boxes is missed; the AI that looks at the pictures covers that.
  const touch = (a, b) => [0, 1, 2].every((i) => a.min[i] - near <= b.max[i] && b.min[i] - near <= a.max[i]);
  // "ground" is wherever the object is fixed (floor, ceiling, wall): the shot's own check sees whether it rests on something.
  const joined = (boxes, part) => part.on === "ground" || !boxes[part.on] || touch(boxes[part.name], boxes[part.on]);
  for (const p of spec.parts) if (!m.rest[p.name]) out.push(say(`the part ${p.name} was not built (make() returns parts: { "${p.name}": ... })`));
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
    const at = m.rest[name];
    if (!at) continue;
    const sides = [0, 1, 2].map((i) => at.max[i] - at.min[i]).sort((a, b) => a - b);
    if (sides[2] >= big * 0.5 && sides[0] >= sides[2] * 0.12) out.push(say(`${name} is only a bare ${shape}: give it the real thing's shape and detail (app/machine.js has ready parts)`));
  }
  for (const name of m.teal ?? []) {
    if (spec.parts.find((p) => p.name === name)?.color?.toLowerCase() !== "#128577") out.push(say(`${name} is the starter's teal (#128577): use the real thing's colour`));
  }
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
  return { rest, moves, plain: plainParts(made, names), teal: tealParts(made, names) };
}
