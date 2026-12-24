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
  // A cut that keeps only what is behind every plane (a wedge, a window: clipIntersection) takes a point away only when
  // every plane is in front of it; any other cut takes it away when one plane is.
  const gone = (m, point) => {
    const behind = (m?.clippingPlanes ?? []).map((p) => p.distanceToPoint(point) < 0);
    return behind.length > 0 && (m.clipIntersection ? behind.every(Boolean) : behind.some(Boolean));
  };
  return hits.find((h) => ![h.object.material].flat().some((m) => gone(m, h.point)));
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
      const hit = firstSolid(ray.intersectObjects(live.map((x) => x.mesh), false));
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
