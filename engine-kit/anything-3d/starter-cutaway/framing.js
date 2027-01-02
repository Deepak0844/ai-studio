// Measures a shot's approved picture, so a small, cut off or covered subject is found by numbers and not by eye.
// A shot's place() returns focus: [the things a viewer has to read] (not the whole scene).
import { cast, firstSolid } from "./place-view.js";
const pct = (x) => `${Math.round(x * 100)}%`;

/** The least a shot's one planned part may be, in shares of the frame's width or height. A wide shot shows the whole. */
const MAIN = { medium: [0.18, 0.1], "close-up": [0.25, 0.15], macro: [0.25, 0.15], "cutaway-close": [0.25, 0.15] };
const SIDE = { front: 0, left: -90, right: 90 };
const SEEN_FROM = { front: "the front", left: "the left", right: "the right" };
/** The camera against the side the storyboard planned: az and up in degrees, round the thing's own front and above it. The app's
 *  own cameras (shot.js FROM) stand a little round the corner and a little above, so only another view is a fault. */
function wrongSide(id, { from, az, up }) {
  if (from === "top") return up < 45 ? [`${id}: the storyboard sees this from above, but the camera looks from the side: raise it over the subject`] : [];
  if (up > 60) return [`${id}: the storyboard sees this from ${SEEN_FROM[from]}, but the camera looks down from above: bring it down to that side, so what stands up is seen standing; where something covers the subject there, come closer or move that thing instead`];
  const off = Math.abs(((az - SIDE[from] + 540) % 360) - 180);
  return off > 80 ? [`${id}: the storyboard sees this from ${SEEN_FROM[from]}, but the camera stands ${Math.round(off)} degrees away from that side: turn it back`] : [];
}

/** m: the focus's box and the labels' state in shares of the frame (0,0 top left), or null when the shot names no focus. */
export function judge(id, m, framing) {
  if (!m) return [`${id}: place() returns no focus: list the things this shot is about, as focus: [object, ...]`];
  const out = [];
  const { x0, y0, x1, y1 } = m.box, w = x1 - x0, h = y1 - y0;
  // Asked to come close on one small part, the camera cannot also hold the whole of the big things round it: saying both made
  // the AI pull back until the part was lost (car wash film e82b4cb3). So a planned part has its own size, in place of the rule for a whole subject.
  const least = m.main && MAIN[m.main.framing ?? framing ?? "medium"], small = least && m.main.w < least[0] && m.main.h < least[1];
  if (!least && w < 0.45 && h < 0.3) out.push(`${id}: the focus is too small to read on a phone (${pct(w)} of the width, ${pct(h)} of the height): move the camera closer until it is at least 45% of the width or 30% of the height`);
  if ((framing === "close-up" || framing === "macro") && m.span > 0.6) out.push(`${id}: a ${framing} is about one part, but its focus takes in ${pct(m.span)} of the whole thing: give focus only the part the line speaks of and move the camera in on it`);
  if (x0 < -0.02 || y0 < -0.02 || x1 > 1.02 || y1 > 1.02) out.push(`${id}: the focus is cut off by the frame`);
  if (m.seen < 0.6) out.push(`${id}: only ${pct(m.seen)} of the focus can be seen, the rest is behind ${m.behindPerson ? "the person: stand them beside it, or turn the camera, so only the hand or foot that works it is in front" : "other things: turn the camera, or cut away or remove what covers it, never what holds the subject"}`);
  if (m.headCut) out.push(`${id}: the frame cuts the person's head: keep the whole head in the picture, or come close on the hand or foot with no head in it`);
  for (const name of m.floating ?? []) out.push(`${id}: ${name} floats: it touches nothing; stand it on the ground or fix it to what holds it`);
  out.push(...flatBackdrop(id, m.backdrop));
  if (m.sky > 0.25) out.push(`${id}: ${pct(m.sky)} of the picture is empty sky: the shot must stand in its place, not in front of nothing: turn or lower the camera so the place fills the picture behind the subject, or bring the camera in; at most a quarter may be sky`);
  for (const o of m.hiddenObjects ?? []) out.push(`${id}: ${o.name} is only ${pct(o.seen)} in view, the rest is behind other things: turn the camera, or move what covers it`);
  if (small) out.push(`${id}: this shot is about ${m.main.name}, which is only ${pct(m.main.w)} of the width and ${pct(m.main.h)} of the height: keep only it in focus and bring the camera in until it is at least ${pct(least[0])} of the width or ${pct(least[1])} of the height, no closer than that needs; keep what touches or works it in the picture beside it, whose far ends may run out of the frame`);
  if (m.view) out.push(...wrongSide(id, m.view));
  for (const name of m.strangers ?? []) out.push(`${id}: ${name} belongs to another shot: hide it here (hide: [...])`);
  for (const name of (least ? m.outObjects : m.cutObjects) ?? []) out.push(`${id}: ${name} is cut off by the frame: move the camera back, or move it inside the picture`);
  for (const text of m.hidden) out.push(`${id}: the label "${text}" points at something hidden behind another part`);
  for (const [a, b] of m.overlaps ?? []) out.push(`${id}: "${a}" overlaps "${b}": move the label or gauge so nothing covers it`);
  if (id === "s01" && (m.underHeadline ?? 0) > 0.15) out.push(`${id}: the headline lies over ${pct(m.underHeadline)} of the focus: aim the camera higher or move it back, so the headline sits above what the shot is about`);
  if ((m.labelCount ?? 0) > 3) out.push(`${id}: ${m.labelCount} labels shown (max 3): remove extra labels`);
  return out;
}

// The kit's own folder (film/app/ in a film) and the film's root above it.
const KIT = new URL(".", import.meta.url).pathname, ROOT = new URL("..", import.meta.url).pathname;
const FRAME = /((?:https?:\/\/[^/\s)]+|file:\/\/)?\/[^\s():?]+\.(?:mjs|js|ts))(?:\?[^\s():]*)?(?::\d+)+/;

/** Which film file added a mesh, from the stack at the add: the first frame past the kit and three.js. "object" or "place"
 *  for an object or place file (they build what they should); any other film file is a shot's own code, named from the
 *  film's root ("shots/s03.js"); null when only kit frames are found. */
export function addedBy(stack) {
  for (const line of String(stack).split("\n").slice(1)) {
    const url = line.match(FRAME)?.[1];
    if (!url) continue;
    const p = url.includes("://") ? new URL(url).pathname : url;
    if (/\/places\//.test(p)) return "place";
    if (/\/objects\//.test(p)) return "object";
    if (p.startsWith(KIT) || /\/(three|node_modules)\//.test(p) || /three(\.module)?(\.min)?\.js$/.test(p)) continue;
    return p.includes("/@film/") ? p.split("/@film/")[1] : p.startsWith(ROOT) ? p.slice(ROOT.length) : p.split("/").slice(-2).join("/");
  }
  return null;
}

/** What a shot's own code drew (hand: Map mesh -> file, from addedBy), as the camera sees it: share of the picture whose first
 *  solid thing is one of them, count of them in plain view, and their files. null when the shot drew nothing itself. */
export function handDrawn(THREE, camera, things, hand, cols = 12, rows = 20) {
  // effects, cut faces, size cues and a backdrop place's clone (places.js marks it userData.place) are not the shot's own
  // shortcut: an object the shot clones counts as hand-drawn; key on the source's userData if shots clone objects often.
  const kits = (o) => { for (let p = o; p; p = p.parent) if (p.userData?.effect || p.userData?.kitLayer || p.userData?.sizeCue || p.userData?.place) return true; return false; };
  const solid = meshes(THREE, things).filter((o) => !seeThrough(o));
  const own = new Set(solid.filter((o) => hand.has(o) && !kits(o)));
  if (!own.size) return null;
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster(), seen = new Set();
  const first = () => firstSolid(cast(ray, solid))?.object;
  let hits = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    ray.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, 1 - ((j + 0.5) / rows) * 2), camera);
    const o = first();
    if (own.has(o)) { hits++; seen.add(o); }
  }
  const eye = camera.getWorldPosition(new THREE.Vector3());
  for (const o of own) {
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()), n = c.clone().project(camera);
    if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || n.z > 1) continue;
    ray.set(eye, c.clone().sub(eye).normalize());
    if (first() === o) seen.add(o);
  }
  return { share: hits / (cols * rows), count: seen.size, files: [...new Set([...seen].map((o) => hand.get(o)))] };
}

/** A shot builds nothing itself: a big part it drew, or many small ones (a row of beads for a flow), is said. */
export function judgeHand(id, m) {
  if (!m || (m.share < 0.1 && m.count < 6)) return [];
  return [`${id}: the shot draws ${m.count} part${m.count === 1 ? "" : "s"} itself (${m.files.join(", ")}), covering ${pct(m.share)} of the picture: a shot only places, poses, cuts and labels what film/objects/ and film/places/ give; build a missing part in its object or place file, and draw what moves along a path with fx.along`];
}

/** A backdrop that is mostly one surface reads as a plain wall, not the place the shot is set in (judge's rule, also the
 *  place page's). backdrop: measure()'s backdrop, or null. */
export function flatBackdrop(id, backdrop) {
  const m = { backdrop };
  return m.backdrop && m.backdrop.share >= 0.25 && m.backdrop.dominant > 0.6 ? [`${id}: the backdrop is one flat surface (${pct(m.backdrop.dominant)} of it is a single wall): it reads as a plain wall, not the place this shot is set in: move the camera, or put windows, a bench, a lamp or signs where the camera looks`] : [];
}

/** A moving shot at its start or in its middle (when: "start" | "middle"), held only to what a viewer cannot follow: the subject
 *  mostly outside the picture or behind other things, a label pointing outside the picture. Size, backdrop and the rest are
 *  judged at the shot's end only: movement may pull wide on the way. */
export function judgeMoving(id, when, m) {
  if (!m) return [];
  const at = when === "start" ? "at the start of the shot" : "in the middle of the shot", out = [];
  if ((m.inFrame ?? 1) < 0.5) out.push(`${id}: ${at} only ${pct(m.inFrame)} of the focus is in the picture: keep what the shot is about in the picture from its first frame to its last (start it in view, or move the camera with it)`);
  if (m.seen < 0.3) out.push(`${id}: ${at} only ${pct(m.seen)} of the focus can be seen, the rest is behind other things: turn the camera, or cut away or remove what covers it, never what holds the subject`);
  for (const text of m.offFrame ?? []) out.push(`${id}: ${at} the label "${text}" points outside the picture: show it only while its part is in view`);
  // A label must be on its part all through the shot, not only in the approved last picture.
  for (const text of m.hidden ?? []) out.push(`${id}: ${at} the label "${text}" points at something hidden behind another part: keep its part in view while the label shows`);
  for (const text of m.onHeadline ?? []) out.push(`${id}: ${at} "${text}" lies on the headline: move the label or gauge so nothing covers it`);
  return out;
}

const FAST = { turn: 30, within: 0.6 }; // degrees, seconds: the kit's own orbit (moves.js) turns 26 over a whole shot
/** A camera that goes round to another side in a moment: the viewer loses where they are, and what stands between crosses the
 *  picture (car wash film e82b4cb3: a post and a brush). dirs: where the camera looks at even steps through the shot. */
export function fastTurn(id, dirs, seconds) {
  const span = Math.max(1, Math.round((FAST.within / seconds) * (dirs.length - 1)));
  let most = 0;
  for (let k = 0; k + 1 < dirs.length; k++) {
    const a = dirs[k], b = dirs[Math.min(dirs.length - 1, k + span)];
    most = Math.max(most, Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * (180 / Math.PI));
  }
  return most > FAST.turn ? [`${id}: as it moves, the camera turns ${Math.round(most)} degrees in about half a second, too fast to follow: stay on one side that shows both the start and the end, or spread the turn over the whole shot, and let nothing large cross the picture`] : [];
}

/** What the shot changes must be seen changing, not only changed. part: { name, at: share of the shot where it changes
 *  most, seen: the share of it in plain view over the whole change: a thing may pass behind another on its way }. */
export function unseenChange(id, { name, at, seen }) {
  return seen < 0.3 ? [`${id}: as it moves, ${name} changes ${pct(at)} of the way through, but only ${pct(seen)} of it can be seen while it does: keep it in plain view from just before it changes until after: look from the side where it shows, or bring the change to where nothing covers it`] : [];
}

/** The share of a thing that is in the picture with nothing solid before it; null when it is not drawn. */
export function inView(THREE, camera, things, thing, far = null) {
  const theirs = shownIn(thing) ? meshes(THREE, [thing]) : [], points = surfacePoints(THREE, theirs);
  if (!points.length) return null;
  camera.updateMatrixWorld();
  for (const o of things) o.updateWorldMatrix(true, true);
  const own = new Set(theirs), bg = descendants(far), solid = meshes(THREE, things).filter((o) => !seeThrough(o) && !bg.has(o));
  const ray = new THREE.Raycaster(), eye = camera.getWorldPosition(new THREE.Vector3());
  const some = points.filter((_, k) => k % Math.max(1, Math.floor(points.length / 60)) === 0);
  return some.filter((p) => {
    const n = p.clone().project(camera);
    if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || n.z >= 1) return false;
    const to = p.clone().sub(eye), dist = to.length();
    ray.set(eye, to.normalize());
    ray.far = dist * 0.98;
    const hit = firstSolid(cast(ray, solid))?.object;
    return !hit || own.has(hit);
  }).length / some.length;
}

/** Shots that cut to the same camera as the one before: the viewer sees no change, whatever the storyboard's framing says.
 * shots: [{ id, camera: { pos, look }, place? }] in film order. Near enough is within 3% of the distance to the target.
 * Two shots in one named place also repeat when the second looks the same way (under 20 degrees apart), from about the
 * same distance (within 25%) at about the same point (moved under a fifth of the distance): a "close-up" taken where the "wide" stood. */
export function repeatedCameras(shots) {
  const seen = [];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // Near enough the same view of one place: the same side (under 20 degrees), distance (within 25%) and point.
  const sameView = (s, t) => {
    const a = s.camera, b = t.camera, da = Math.max(dist(a.pos, a.look), 1e-6), db = Math.max(dist(b.pos, b.look), 1e-6);
    if (!t.place || t.place !== s.place) return false;
    const cos = [0, 1, 2].reduce((sum, k) => sum + (a.look[k] - a.pos[k]) * (b.look[k] - b.pos[k]), 0) / (da * db);
    return cos > Math.cos((20 * Math.PI) / 180) && db / da > 0.8 && db / da < 1.25 && dist(a.look, b.look) < da * 0.2;
  };
  const out = [];
  for (let i = 0; i < shots.length; i++) {
    const a = shots[i - 1]?.camera, b = shots[i].camera;
    if (!b) continue;
    // A view may come back (a fix is shown where it broke, the end returns to the start), but not again and again.
    const earlier = seen.filter((s) => sameView(s, shots[i]));
    seen.push(shots[i]);
    if (a && !shots[i].holds) {
      const near = Math.max(dist(a.pos, a.look), 1e-6) * 0.03;
      if (dist(a.pos, b.pos) <= near && dist(a.look, b.look) <= near) {
        out.push(`${shots[i].id}: has the same camera as ${shots[i - 1].id}: change where it stands or what it looks at, so a "close-up" or "wide" shot looks different from the one before`);
        continue;
      }
      if (sameView(shots[i - 1], shots[i])) {
        out.push(`${shots[i].id}: looks the same as ${shots[i - 1].id}: both look at ${shots[i].place} from the same side and distance. Come much closer (a close-up is under half the distance), or look from another side, so the cut shows something new`);
        continue;
      }
    }
    if (earlier.length >= 3) out.push(`${shots[i].id}: looks the same as ${earlier.map((s) => s.id).join(", ")}: this view has been shown ${earlier.length} times already. Come close on the one part the line speaks of, or look from another side`);
  }
  return out;
}

const meshes = (THREE, roots) => {
  const out = [];
  const walk = (o) => {
    if (!o.visible || o.userData?.kitLayer) return;
    if (o.isMesh) out.push(o);
    o.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
};

/** Whether nothing above this thing hides it. */
const shownIn = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

const descendants = (root) => {
  const out = new Set();
  if (!root) return out;
  const walk = (o) => { out.add(o); o.children.forEach(walk); };
  walk(root);
  return out;
};

const isTransparent = (material) => (Array.isArray(material) ? material.every((m) => Boolean(m?.transparent)) : Boolean(material?.transparent));
/** Seen through on purpose: glass or a liquid marked so (material.userData.seeThrough, the kit's mats.ghost), anything inside an
 *  effects.js group, or a fully clear helper. A solid part made see-through on the fly is not: it still covers what is behind. */
const seeThrough = (mesh) => {
  if (!isTransparent(mesh.material)) return false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (mats.every((m) => m?.userData?.seeThrough || m?.opacity === 0)) return true;
  for (let o = mesh; o; o = o.parent) if (o.userData && ("effect" in o.userData || o.userData.seeThrough)) return true;
  return false;
};

/** The shot's objects that touch neither the ground (y = 0) nor anything else in the foreground (never `far`). An object
 * marked userData.free hangs in the air on purpose (a cloud, a falling flake): the object page checks that mark. */
function floating(THREE, things, objects, far = null) {
  const bg = descendants(far);
  const all = meshes(THREE, things).filter((o) => !bg.has(o));
  const boxes = all.map((o) => new THREE.Box3().setFromObject(o));
  return objects.flatMap((object, i) => {
    const own = new Set(meshes(THREE, [object]));
    if (!own.size || object.userData?.free) return [];
    const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3());
    box.expandByScalar(Math.max(size.x, size.y, size.z) * 0.02);
    if (box.min.y <= 0 && box.max.y >= 0) return [];
    return all.some((o, k) => !own.has(o) && box.intersectsBox(boxes[k])) ? [] : [object.name || `object ${i + 1}`];
  });
}

function textBounds(el) {
  if (el.dataset?.headline === "1" && typeof document !== "undefined" && typeof document.createRange === "function") {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return r;
  }
  return el.getBoundingClientRect?.();
}

function textOverlaps(words) {
  const boxes = words.flatMap((el) => {
    if (!el || el.style?.display === "none") return [];
    const text = (el.textContent ?? "").trim();
    if (!text) return [];
    const r = textBounds(el);
    if (!r || r.width <= 0 || r.height <= 0) return [];
    return [{ text, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }];
  });
  const out = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) out.push([a.text, b.text]);
    }
  }
  return out;
}

/** The words that lie on the headline. */
const onHeadline = (words) => {
  const head = words.find((w) => w?.dataset?.headline === "1"), text = (head?.textContent ?? "").trim();
  return text ? textOverlaps([head, ...words.filter((w) => w !== head)]).filter(([a]) => a === text).map(([, b]) => b) : [];
};

/** The share of these frame points (0,0 top left, 1,1 bottom right) that lie under the headline's words. */
export function underHeadline(words, points, width = globalThis.innerWidth, height = globalThis.innerHeight) {
  const el = words.find((w) => w?.dataset?.headline === "1" && w.style?.display !== "none" && (w.textContent ?? "").trim());
  const r = el && textBounds(el);
  if (!r || !(r.width > 0) || !(width > 0) || !(height > 0) || !points.length) return 0;
  return points.filter((p) => p.x * width >= r.left && p.x * width <= r.right && p.y * height >= r.top && p.y * height <= r.bottom).length / points.length;
}

/** Points on the surface of these meshes, in the world: a spread of their vertices, whatever kind of mesh each is. */
function surfacePoints(THREE, list) {
  const out = [];
  for (const mesh of list) {
    if (mesh.isInstancedMesh) {
      mesh.geometry.computeBoundingBox(); // of one copy: the mesh's own box is round them all
      const bb = mesh.geometry.boundingBox;
      if (!bb) continue;
      const mat = new THREE.Matrix4();
      const step = Math.max(1, Math.floor(mesh.count / 25));
      for (let k = 0; k < mesh.count; k += step) {
        mesh.getMatrixAt(k, mat);
        mat.premultiply(mesh.matrixWorld);
        for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) out.push(new THREE.Vector3(cx, cy, cz).applyMatrix4(mat));
      }
      continue;
    }
    const at = mesh.geometry?.attributes?.position;
    if (!at?.count) continue;
    for (let i = 0; i < at.count; i += Math.max(1, Math.floor(at.count / 200))) {
      const p = new THREE.Vector3().fromBufferAttribute(at, i);
      if (mesh.isSkinnedMesh) { mesh.applyBoneTransform(i, p); mesh.boundingSphere = null; } // a person is where the pose puts them
      p.applyMatrix4(mesh.matrixWorld);
      out.push(p);
    }
  }
  return out;
}

/** How much of the backdrop is one surface, over a grid of the frame. The ground does not count: a pavement is not a wall.
 * share: how much of the frame shows backdrop; dominant: the biggest single surface's share of that. null: no backdrop. */
function backdropOf(THREE, camera, far, cols = 12, rows = 20) {
  const pieces = far ? meshes(THREE, [far]).filter((o) => !isTransparent(o.material)) : [];
  if (!pieces.length) return null;
  const upright = pieces.filter((o) => new THREE.Box3().setFromObject(o).max.y > 0.1);
  const ray = new THREE.Raycaster(), count = new Map();
  let hits = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    ray.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, 1 - ((j + 0.5) / rows) * 2), camera);
    const first = cast(ray, pieces)[0]?.object;
    if (!first || !upright.includes(first)) continue;
    hits++;
    count.set(first, (count.get(first) ?? 0) + 1);
  }
  return { share: hits / (cols * rows), dominant: hits ? Math.max(...count.values()) / hits : 0 };
}

/** The share of a grid of the frame where nothing solid is drawn: the film's plain sky. 0 when a thing of the shot hangs in the
 *  air on purpose (userData.free): the sky is where it is. */
function skyShare(THREE, camera, things, far, objects, cols = 12, rows = 20) {
  if (objects.some((o) => o?.userData?.free)) return 0;
  const solid = meshes(THREE, far ? [...things, far] : things).filter((o) => !seeThrough(o));
  const ray = new THREE.Raycaster();
  let sky = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    ray.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, 1 - ((j + 0.5) / rows) * 2), camera);
    if (!firstSolid(cast(ray, solid))) sky++;
  }
  return sky / (cols * rows);
}

const personOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData?.person) return p; return null; };

/** Whether the frame's edge runs through a person's head: some of a head-sized ball round the head bone is in the picture and
 *  some is not. A person whose head is wholly outside (a close view of their hand) is no fault. */
function headCut(THREE, camera, things) {
  const people = new Set();
  for (const t of things) t.traverse?.((o) => { if (o.userData?.person && o.visible) people.add(o); });
  return [...people].some((person) => {
    const head = person.getObjectByName?.("head");
    if (!head) return false;
    // Measured on the kit people: the head's middle is 0.19 m above its bone and it is 0.38 m high and wide; a little hair may go.
    const size = person.getWorldScale(new THREE.Vector3()).y, r = 0.16 * size;
    const mid = head.getWorldPosition(new THREE.Vector3()).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion())), 0.19 * size);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const ends = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([x, y]) => mid.clone().addScaledVector(right, x).addScaledVector(up, y).project(camera));
    const inside = ends.filter((n) => Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z < 1).length;
    return inside > 0 && inside < 4;
  });
}

/** The object, or the part of one, that the storyboard calls "object/part"; null for a thing these objects do not have. */
export function partOf(objects, name) {
  const [owner, part] = name.split("/"), o = objects.find((x) => x?.name === owner);
  if (!o || !part) return o ?? null;
  let found = null;
  o.traverse?.((x) => { if (x.userData?.part === part) found ??= x; }); // as shot.js marks them: a part may carry another name
  return found ?? o.getObjectByName?.(part) ?? null;
}

/** plan: what the storyboard says of this shot (board.js): on, from and hide. Without one, only the picture itself is measured. */
export function measure(THREE, camera, things, focus, labels, objects = [], far = null, words = [], plan = /** @type {any} */ (null)) {
  const mine = focus?.length ? meshes(THREE, focus) : [];
  if (!mine.length) return null;
  camera.updateMatrixWorld();
  for (const o of [...things, ...focus]) o.updateWorldMatrix(true, true);
  const own = new Set(mine);
  // The far layer is drawn first, soft, and the subject sharp over it (kit.js draw): nothing in it covers the subject.
  const bg = descendants(far);
  const solid = meshes(THREE, things).filter((o) => !seeThrough(o) && !bg.has(o));
  const ray = new THREE.Raycaster();
  const eye = camera.getWorldPosition(new THREE.Vector3());
  /** The first solid thing before this point, if any. */
  const before = (point) => {
    const to = point.clone().sub(eye), dist = to.length();
    if (dist === 0) return undefined;
    ray.set(eye, to.normalize());
    ray.far = dist * 0.98;
    return firstSolid(cast(ray, solid))?.object;
  };
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const points = [];
  const pushPoint = (p) => {
    points.push(p);
    const n = p.clone().project(camera), x = (n.x + 1) / 2, y = (1 - n.y) / 2;
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
  };
  for (const p of surfacePoints(THREE, mine)) pushPoint(p);
  if (!points.length) return null;
  const sample = points.filter((_, i) => i % Math.max(1, Math.floor(points.length / 120)) === 0);
  const covers = sample.map(before).filter((hit) => hit && !own.has(hit));
  const seen = 1 - covers.length / sample.length;
  const behindPerson = covers.filter((o) => personOf(o)).length > covers.length / 2;
  const inPicture = (p) => { const n = p.clone().project(camera); return Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z < 1; };
  const inFrame = sample.filter(inPicture).length / sample.length;
  const shownLabels = labels.filter((l) => l.el.style.display !== "none");
  const offFrame = shownLabels.filter((l) => !inPicture(l.point)).map((l) => l.el.textContent);
  const hidden = shownLabels.filter((l) => { const hit = before(l.point); return hit && !own.has(hit); }).map((l) => l.el.textContent);
  // The shot's other things, each held to the same rule: a thing the shot is about must be mostly in view.
  const hiddenObjects = objects.flatMap((object, i) => {
    const theirs = meshes(THREE, [object]), own2 = new Set(theirs);
    const pts = surfacePoints(THREE, theirs);
    if (!pts.length) return [];
    const some = pts.filter((_, k) => k % Math.max(1, Math.floor(pts.length / 60)) === 0);
    const inView = some.filter((p) => { const hit = before(p); return !hit || own2.has(hit); }).length / some.length;
    return inView < 0.6 ? [{ name: object.name || `object ${i + 1}`, seen: inView }] : [];
  });
  // A background thing may be cropped (the focus has its own rule), but not be mostly out of the picture: asking for every
  // whole object in frame and a large focus at once made the AI shrink and grow things out of their real size.
  const inside = objects.map((object) => {
    const pts = surfacePoints(THREE, meshes(THREE, [object]));
    return pts.length ? pts.filter((p) => { const n = p.clone().project(camera); return Math.abs(n.x) <= 1.04 && Math.abs(n.y) <= 1.04; }).length / pts.length : 1;
  });
  const under = (share) => objects.flatMap((object, i) => (inside[i] < share ? [object.name || `object ${i + 1}`] : []));
  const cutObjects = under(0.4), outObjects = under(0.05);
  // The one part the shot was planned round, alone: a big thing beside it must not pass for it.
  const mainThing = plan?.on ? partOf(objects, plan.on) : null, mainPoints = mainThing ? surfacePoints(THREE, meshes(THREE, [mainThing])) : [];
  let main = null, view = null;
  if (mainPoints.length) {
    const at = mainPoints.map((p) => p.clone().project(camera)).filter((n) => n.z < 1), clip = (v) => Math.max(-1, Math.min(1, v));
    const side = (k) => (at.length ? (clip(Math.max(...at.map((n) => n[k]))) - clip(Math.min(...at.map((n) => n[k])))) / 2 : 0);
    main = { name: plan.on, w: side("x"), h: side("y"), ...(plan.framing && { framing: plan.framing }) };
  }
  const owner = plan?.from && (objects.find((o) => o.name === plan.on?.split("/")[0]) ?? objects[0]);
  if (owner) {
    const to = eye.clone().sub(new THREE.Box3().setFromObject(mainPoints.length ? mainThing : focus[0]).getCenter(new THREE.Vector3()));
    const front = new THREE.Vector3(0, 0, 1).transformDirection(owner.matrixWorld), deg = 180 / Math.PI;
    view = { from: plan.from, az: (Math.atan2(to.x, to.z) - Math.atan2(front.x, front.z)) * deg, up: Math.atan2(to.y, Math.hypot(to.x, to.z)) * deg };
  }
  const strangers = (plan?.hide ?? []).filter((name) => { const thing = partOf(objects, name); return thing && shownIn(thing) && surfacePoints(THREE, meshes(THREE, [thing])).some(inPicture); });
  // How much of the built things the focus takes in, corner to corner: what a close-up is held to.
  const across = (list) => { const b = new THREE.Box3(); for (const o of list) b.expandByObject(o); return b.isEmpty() ? 0 : b.getSize(new THREE.Vector3()).length(); };
  const whole = objects.length ? across(objects) : 0;
  return { box, seen, ...(whole && { span: across(focus) / whole }), behindPerson, headCut: headCut(THREE, camera, things), inFrame, offFrame, hidden, hiddenObjects, cutObjects, outObjects, ...(main && { main }), ...(view && { view }), strangers, backdrop: backdropOf(THREE, camera, far), sky: skyShare(THREE, camera, things, far, objects), floating: floating(THREE, things, objects, far), overlaps: textOverlaps(words), onHeadline: onHeadline(words), labelCount: shownLabels.length,
    underHeadline: underHeadline(words, sample.map((p) => { const n = p.clone().project(camera); return { x: (n.x + 1) / 2, y: (1 - n.y) / 2 }; })) };
}

/** Where each part of an object is at a cut, as stage.js measures it: { size, parts: { key: { c, s, on, label } } } with each
 * mesh's box centre c and size s in the object's own frame, keyed by its place in the object's tree.
 * cuts: [{ from, to, name, end, start }]: the object at the end of shot `from` and the start of shot `to`. A part that moves or
 * changes size by more than 5% of the object, or appears or vanishes, is a jump the viewer sees at the cut. Parts under 8% of
 * the object's size are left out: flow dots and drops move through every shot on their own. */
export function cutJumps(cuts) {
  const out = [];
  for (const k of cuts) {
    const size = Math.max(k.end.size, k.start.size, 1e-6);
    let worst = null;
    for (const [key, a] of Object.entries(k.end.parts)) {
      const b = k.start.parts[key];
      if (!b || (!a.on && !b.on) || Math.max(...a.s, ...b.s) < 0.08 * size) continue;
      const d = a.on !== b.on ? Math.max(...(a.on ? a.s : b.s)) / size : Math.max(...[0, 1, 2].flatMap((i) => [Math.abs(a.c[i] - b.c[i]), Math.abs(a.s[i] - b.s[i])])) / size;
      if (d > 0.05 && (!worst || d > worst.d)) worst = { d, label: a.label || b.label, how: a.on === b.on ? `moves ${Math.round(d * 100)}% of its size` : a.on ? "vanishes" : "appears" };
    }
    if (worst) out.push(`${k.to}: at the cut from ${k.from}, ${k.name} jumps (${worst.label ? `its ${worst.label}` : "a part"} ${worst.how}): start each of its moves where ${k.from} left it, as the storyboard's state says, unless the storyboard's jump says time has passed`);
  }
  return out;
}
