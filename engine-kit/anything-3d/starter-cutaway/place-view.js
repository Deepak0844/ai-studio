// What a ready place shows for one camera. Each named part of a place has a role (places/index.json "layers"):
//   mount    what holds the subject where it is in life (a wheel's knuckle, a firewall): never hidden
//   cover    what may be opened for a view (a tyre's quarter, a wing, a dash): hidden while it stands between the camera and the subject
//   context  what sets the scene (the road, the floor): never hidden
// A mount or context part in the way is reported, so the camera is turned instead. Nothing is ever made see-through.
export const ROLES = ["mount", "cover", "context"];

/** A point of a place (its own metres) where backdrop({ at, size, turn }) puts it in the shot: the stand point goes to `at`. */
export function placePoint({ at = [0, 0, 0], size = 1, turn = 0 } = {}, stand = [0, 0, 0], p = [0, 0, 0]) {
  const x = (p[0] - stand[0]) * size, y = (p[1] - stand[1]) * size, z = (p[2] - stand[2]) * size;
  const c = Math.cos(turn), s = Math.sin(turn);
  return [at[0] + c * x + s * z, at[1] + y, at[2] - s * x + c * z];
}

/** The part of `near` (a place's front part, as backdrop() put it in the shot) that a mesh belongs to, and that part's role. */
function partOf(mesh, near) {
  const roles = near.userData.roles ?? {};
  for (let o = mesh; o && o !== near; o = o.parent) if (o.name && roles[o.name]) return { part: o, role: roles[o.name] };
  return null;
}

const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
/** A kit helper (true cut faces): never a part of a place. */
const kitLayer = (o) => { for (let p = o; p; p = p.parent) if (p.userData?.kitLayer) return true; return false; };

/** Points over what the shot is about: the middle of its box and its corners drawn a third of the way in. */
function targets(THREE, focus) {
  const box = new THREE.Box3();
  for (const f of focus) if (f) box.expandByObject(f);
  if (box.isEmpty()) return [];
  const mid = box.getCenter(new THREE.Vector3()), out = [mid];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    out.push(new THREE.Vector3(x, y, z).lerp(mid, 0.33));
  }
  return out;
}

/** Opens (hides) the cover parts between the camera and the focus, after showing again those an earlier view opened.
 *  nears: the front parts of the shot's places (userData.near). Returns the parts opened and the parts in the way that are
 *  never hidden. */
/** The first hit a camera really sees: a hit on what machine.section cut away is skipped (three.js rays ignore clipping). */
export function firstSolid(hits) {
  return hits.find((h) => !cutAway(h.object, h.point));
}
/** Whether a cut takes this point of the mesh away. A cut that keeps only what is behind every plane (a wedge, a window:
 *  clipIntersection) takes a point away only when every plane is in front of it; any other cut when one plane is. */
export function cutAway(mesh, point) {
  return [mesh.material].flat().some((m) => {
    const behind = (m?.clippingPlanes ?? []).map((p) => p.distanceToPoint(point) < 0);
    return behind.length > 0 && (m.clipIntersection ? behind.every(Boolean) : behind.some(Boolean));
  });
}

const RUN = 16 * 3, GROUP = 16; // how many corners of triangles one box holds, and how many boxes one bigger box
const runs = new WeakMap(); // position attribute -> { version, index, turn, boxes, groups }

/** Makes b the box round corners from to to of a skin's triangles, with room for rounding: it must never lose a hit. */
function boxOf(p, index, from, to, share, b) {
  b[0] = b[1] = b[2] = Infinity; b[3] = b[4] = b[5] = -Infinity;
  const flat = !p.isInterleavedBufferAttribute && !p.normalized && p.itemSize === 3 ? p.array : null, at = index?.array;
  for (let i = from; i < to; i++) {
    const v = at ? at[i] : i, x = flat ? flat[v * 3] : p.getX(v), y = flat ? flat[v * 3 + 1] : p.getY(v), z = flat ? flat[v * 3 + 2] : p.getZ(v);
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z;
    if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
  }
  const room = share * (b[3] - b[0] + b[4] - b[1] + b[5] - b[2]);
  b[0] -= room; b[1] -= room; b[2] -= room; b[3] += room; b[4] += room; b[5] += room;
  return b;
}

/** The boxes round each run of a skin's triangles, and round each group of runs, made again when the skin has moved. */
function boxesOf(geometry) {
  const p = geometry.attributes.position, index = geometry.index, kept = runs.get(p);
  if (kept && kept.version === p.version && kept.index === index && kept.turn === index?.version) return kept;
  const n = index ? index.count : p.count, boxes = [], groups = [];
  for (let from = 0; from < n; from += RUN) boxes.push(boxOf(p, index, from, Math.min(n, from + RUN), 1e-5, []));
  for (let i = 0; i < boxes.length; i += GROUP) {
    const some = boxes.slice(i, i + GROUP);
    groups.push([0, 1, 2, 3, 4, 5].map((k) => (k < 3 ? Math.min : Math.max)(...some.map((b) => b[k]))));
  }
  const made = { version: p.version, index, turn: index?.version, boxes, groups };
  runs.set(p, made);
  return made;
}

const meets = (o, d, b, far = Infinity) => {
  let near = 0;
  for (let i = 0; i < 3; i++) {
    if (d[i] === 0) { if (o[i] < b[i] || o[i] > b[i + 3]) return false; continue; }
    const p = (b[i] - o[i]) / d[i], q = (b[i + 3] - o[i]) / d[i];
    near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
    if (near > far) return false;
  }
  return true;
};

/** The same answer as ray.intersectObjects(list, false), without testing every triangle of a very detailed skin: only the
 *  triangles whose own box the ray meets before its end are tested, found through the runs whose box it meets. */
export function cast(ray, list) {
  const hits = [];
  for (const m of list) {
    const g = m.geometry, all = g?.index ? g.index.count : g?.attributes?.position?.count ?? 0, range = g?.drawRange;
    const plain = all < 300 || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || g.morphAttributes.position || range.start % 3 !== 0;
    if (plain) { ray.intersectObject(m, false, hits); continue; }
    // the ray in the mesh's own space, its direction not made one long again: a step along it is still a metre of the world
    const back = m.matrixWorld.clone().invert(), o = ray.ray.origin.clone().applyMatrix4(back).toArray();
    const d = ray.ray.origin.clone().add(ray.ray.direction).applyMatrix4(back).toArray().map((v, k) => v - o[k]);
    const { start, count } = range, end = Math.min(all, start + count), { boxes, groups } = boxesOf(g), far = ray.far * 1.0001, box = [0, 0, 0, 0, 0, 0];
    const ask = (from, to) => { range.start = from; range.count = to - from; ray.intersectObject(m, false, hits); };
    for (let i = 0; i < boxes.length; i++) {
      if (i % GROUP === 0 && !meets(o, d, groups[i / GROUP], far)) { i += GROUP - 1; continue; }
      if (!meets(o, d, boxes[i], far)) continue;
      let from = -1; // where the triangles in a row that the ray meets began
      const to = Math.min(end, (i + 1) * RUN);
      for (let t = Math.max(start, i * RUN); t < to; t += 3) {
        const met = meets(o, d, boxOf(g.attributes.position, g.index, t, t + 3, 1e-3, box), far);
        if (met && from < 0) from = t;
        if (!met && from >= 0) { ask(from, t); from = -1; }
      }
      if (from >= 0) ask(from, to);
    }
    range.start = start; range.count = count;
  }
  return hits;
}

export function openCovers(THREE, camera, nears, focus) {
  const places = nears.filter((n) => n?.userData?.near && Object.keys(n.userData.roles ?? {}).length);
  const opened = [], blocked = [];
  for (const near of places) {
    for (const [name, role] of Object.entries(near.userData.roles)) {
      if (role !== "cover") continue;
      const part = near.getObjectByName(name);
      if (part?.userData.opened) { part.visible = true; delete part.userData.opened; }
    }
  }
  if (!places.length) return { opened, blocked };
  camera.updateMatrixWorld();
  for (const n of places) n.updateWorldMatrix(true, true);
  for (const f of focus) f?.updateWorldMatrix?.(true, true);
  const all = [];
  for (const near of places) near.traverse((o) => { if (o.isMesh && !kitLayer(o)) all.push({ mesh: o, near }); });
  const eye = camera.getWorldPosition(new THREE.Vector3()), ray = new THREE.Raycaster();
  for (const point of targets(THREE, focus)) {
    const to = point.clone().sub(eye), dist = to.length();
    if (!dist) continue;
    ray.set(eye, to.normalize());
    ray.far = dist * 0.98;
    for (;;) {
      const live = all.filter((x) => shown(x.mesh));
      const hit = firstSolid(cast(ray, live.map((x) => x.mesh)));
      if (!hit) break;
      const who = partOf(hit.object, live.find((x) => x.mesh === hit.object).near);
      if (!who) break; // a part with no role: left as it is; the frame check says if it hides the subject
      if (who.role === "cover") {
        who.part.visible = false;
        who.part.userData.opened = true;
        if (!opened.includes(who.part.name)) opened.push(who.part.name);
        continue;
      }
      if (!blocked.includes(who.part.name)) blocked.push(who.part.name);
      break;
    }
  }
  return { opened, blocked };
}
