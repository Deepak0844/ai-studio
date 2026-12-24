// The app's free check of a new place a film asked for (film/places/<name>.js), drawn on its own page with a box the size of
// the subject at the stand point. Measured by numbers, never by eye: the place-page draws it, measurePlace measures it and
// judgePlace says what is wrong, one line per fault, each starting "PLACE <name>".
import { flatBackdrop, measure } from "./framing.js";
import { firstSolid, openCovers } from "./place-view.js";

const pct = (x) => `${Math.round(x * 100)}%`;
const ROLE_WORD = { mount: "a mount", context: "a context part", cover: "a cover" };
const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** The storyboard's roles of a new place, as its index entry should give them. */
const rolesOf = (spec) => Object.fromEntries([...(spec.context ?? []).map((n) => [n, "context"]), ...(spec.covers ?? []).map((n) => [n, "cover"]), ...spec.mounts.map((n) => [n, "mount"])]);

/** spec: the storyboard's place. entry: film/places/<name>.json. m: what measurePlace found. */
export function judgePlace(spec, entry, m) {
  const p = `PLACE ${spec.name}`, out = [];
  if (!m.stand.on) out.push(`${p}: the stand point [${entry.stand.join(", ")}] is in the air: put it on a mount or on the floor`);
  for (const part of m.unroled) out.push(`${p}: part ${part} has no role: name it in mounts, covers or context, or leave it out`);
  const roles = rolesOf(spec);
  for (const [part, role] of Object.entries(roles)) {
    if (!m.parts.includes(part)) out.push(`${p}: the role list names ${part} but the place has no part of that name`);
    const given = entry.layers?.[part];
    if (given && given !== role) out.push(`${p}: film/places/${spec.name}.json gives ${part} the role ${given}, but the storyboard says ${role}`);
  }
  for (const a of spec.anchors ?? []) {
    if (!entry.anchors?.[a]) out.push(`${p}: the point ${a} is missing from film/places/${spec.name}.json anchors`);
    else if (!m.anchors[a]) out.push(`${p}: the point ${a} is not on a mount: move it onto what holds the subject`);
  }
  for (const v of m.views) {
    const at = `${p} (view ${v.id})`;
    if (v.seen < 0.6) out.push(`${at}: only ${pct(v.seen)} of the subject's box can be seen: move the camera or what covers it`);
    for (const b of v.blockers) out.push(`${at}: ${b} (${ROLE_WORD[roles[b] ?? entry.layers?.[b]] ?? "a part"}) stands between the camera and the subject: move it or the camera`);
    if (v.bare > 0.25) out.push(`${at}: ${pct(v.bare)} of the picture is bare floor or sky: bring the camera in or fill the place round the subject`);
    for (const line of flatBackdrop("", v.backdrop)) out.push(`${at}${line}`);
  }
  return out;
}

/** The share of a 12 x 20 grid of the frame that sees nothing (sky) or the bare ground: an upward face at the place's lowest
 *  level, with nothing in front of it. */
function bareShare(THREE, camera, roots, ground, cols = 12, rows = 20) {
  const list = [];
  for (const r of roots) r?.traverse((o) => { if (o.isMesh && shown(o)) list.push(o); });
  const ray = new THREE.Raycaster(), normal = new THREE.Vector3();
  let bare = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    ray.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, 1 - ((j + 0.5) / rows) * 2), camera);
    const hit = firstSolid(ray.intersectObjects(list, false));
    if (!hit) { bare++; continue; }
    if (!hit.face) continue;
    normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    if (normal.y > 0.9 && hit.point.y <= ground + 0.02) bare++;
  }
  return bare / (cols * rows);
}

/** The part with a role that a mesh is in (front: the place's front part, userData.roles), or null. */
function roleOf(o, front) {
  const roles = front.userData.roles ?? {};
  for (let x = o; x && x !== front; x = x.parent) if (x.name && roles[x.name]) return x;
  return null;
}

/** Measures a new place in a page: front (backdrop's near group, with its roles), far, box (the stand-in for the subject),
 *  camera (moved to each view), stand and anchors (points in the page's world), views [{ id, pos, look }].
 *  @param {any} THREE
 *  @param {{ front: any, far: any, box: any, camera: any, stand: number[], anchors?: Record<string, number[]>, views?: Array<{ id: string, pos: number[], look: number[] }> }} page
 *  @param {{ name: string, mounts: string[], size: number[] }} spec */
export function measurePlace(THREE, { front, far, box, camera, stand, anchors = {}, views = [] }, spec) {
  front.updateWorldMatrix(true, true);
  const roles = front.userData.roles ?? {};
  const named = [];
  front.traverse((o) => { if (o !== front && o.name) named.push(o); });
  const hasRoleInside = (o) => { let found = false; o.traverse((x) => { if (x !== o && roles[x.name]) found = true; }); return found; };
  const unroled = named.filter((o) => !roles[o.name] && !roleOf(o.parent, front) && !hasRoleInside(o)).map((o) => o.name);

  const mounts = spec.mounts.map((n) => front.getObjectByName(n)).filter(Boolean);
  // "On" a mount is at the subject's scale: a disc's hub stands 6 cm before the knuckle that holds it.
  const margin = Math.max(0.03, 0.25 * Math.max(...spec.size));
  /** The mount whose whole box (with the margin round it) holds the point, or null: a point between a mount's pieces (between
   *  two rails, in a firewall's cut-open window) is on it, as a subject held there is. */
  const mountAt = (p) => { const point = new THREE.Vector3(...p); return mounts.find((m) => new THREE.Box3().setFromObject(m).expandByScalar(margin).containsPoint(point))?.name ?? null; };
  const onMount = Object.fromEntries(Object.entries(anchors).map(([a, p]) => [a, mountAt(p)]));

  // The stand point is on a mount (a disc on its hub), or on a solid surface just under it (a counter, a floor).
  const meshes = [];
  front.traverse((o) => { if (o.isMesh && shown(o)) meshes.push(o); });
  const down = new THREE.Raycaster(new THREE.Vector3(stand[0], stand[1] + 0.01, stand[2]), new THREE.Vector3(0, -1, 0), 0, 0.06);
  const under = firstSolid(down.intersectObjects(meshes, false));
  const holder = under ? roleOf(under.object, front) : null;
  const mount = mountAt(stand);
  const standOn = under ? { on: holder?.name ?? (under.object.name || "a surface"), role: holder ? roles[holder.name] : null } : mount ? { on: mount, role: "mount" } : { on: null, role: null };

  const ground = new THREE.Box3().setFromObject(front).min.y;
  const seenViews = views.map((v) => {
    camera.position.set(...v.pos);
    camera.lookAt(new THREE.Vector3(...v.look));
    camera.updateMatrixWorld(true);
    const { blocked } = openCovers(THREE, camera, [front], [box]);
    const got = measure(THREE, camera, [front], [box], [], [], far, []);
    return { id: v.id, seen: got?.seen ?? 0, blockers: blocked, bare: bareShare(THREE, camera, [front, far], ground), backdrop: got?.backdrop ?? null };
  });
  return { stand: standOn, parts: [...new Set(named.map((o) => o.name))], unroled: [...new Set(unroled)], anchors: onMount, views: seenViews };
}

/** The place's spec in build units: a place built at scale (a vein at 100×) is checked with its subject's box at that size.
 *  @template {{ size: number[] }} T @param {T} spec @param {number} scale @returns {T} */
export function builtSpec(spec, scale) {
  return scale === 1 ? spec : { ...spec, size: spec.size.map((v) => v * scale) };
}

/** The teal stand-in for the subject a new place is checked with: its size, its bottom on the stand point (0, 0, 0).
 *  Its faces are cut into a grid: what is seen is measured at its points, and a plain box has only its 8 corners, the very
 *  places a floor or a ceiling touches (the lift film's 12 m box was "50% seen" while most of it was in view).
 *  @param {any} THREE  @param {number[]} size  [w, h, d] in metres */
export function standIn(THREE, [w, h, d]) {
  const cuts = (n) => Math.max(2, Math.min(12, Math.round(n / 0.5)));
  // No bottom face: it stands on the floor, and no camera ever sees under it.
  const all = new THREE.BoxGeometry(w, h, d, cuts(w), cuts(h), cuts(d)).toNonIndexed(), at = all.attributes.position, keep = [];
  for (let i = 0; i < at.count; i += 3) if (![0, 1, 2].every((k) => at.getY(i + k) <= -h / 2 + 1e-6)) for (let k = 0; k < 3; k++) keep.push(at.getX(i + k), at.getY(i + k), at.getZ(i + k));
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3));
  shape.computeVertexNormals();
  const box = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: "#128577", roughness: 0.6 }));
  box.position.set(0, h / 2, 0);
  return box;
}
