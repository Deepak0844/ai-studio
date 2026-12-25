// Ways into an object, so the inside shows from any shot. Every cut is clipping planes in plain Three.js; each cut part
// shows a solid face in its own cut colour (a darker shade of its paint, or material.userData.cut = "#hex").
//   import * as reveal from "../app/reveal.js";            // from film/objects/<name>.js
//   cutFaceColor(material)                       the cut colour a part's face gets
//   clipWith(f, target, planes, { intersect, color, meshes, aim })   the shared core the tools below use
// Each tool returns a handle with aim([x, y, z]); toward aims it once now. The flat cut is machine.section.
// A closed part shows a flat face on the cut with a thin dark line round it; a closed part with a whole part inside it (a
// housing round a piston) shows its inside instead. fill: true forces the flat face, fill: false never draws one.
//   quarterCut(f, target, { color, toward })              takes out the quarter that faces the camera
//   windowCut(f, target, { size: [w, h], depth, color, toward })   a square hole in the near wall (depth -1 to 1 moves it back)
//   peel(f, layers, { step, color, toward })              layers (outer first) each cut back a step further, so each shows as a band
//   slice(f, target, { thickness, color, toward })        keeps a thin slab facing the camera, cut on both faces
//   slideOff(cover, { to: [x, y, z] })                    moves a cover by "to" along its real path: set(u), u 0 on, 1 off
// Pick the way in by the part's build in the storyboard:
//   shell: flat cut, quarter cut or window      layered: peel or slice
//   solid: flat cut or slice                    hollow: window or flat cut
// Glass is mats.ghost, only where the real thing is clear.
// The stage turns every cut to each shot's camera (target.userData.section); a solid part is never made see-through.

import { pattern } from "./paint.js";
import { grower, isClosed } from "./shape.js";

/** The cut colour of a part: material.userData.cut, else its paint (userData.paint, or its colour) a little darker and
 *  greyer. */
export function cutFaceColor(material) {
  const mat = Array.isArray(material) ? material[0] : material;
  if (typeof mat?.userData?.cut === "string") return mat.userData.cut;
  // A textured kit material keeps its colour in the texture and its base colour white: userData.paint is that colour.
  const base = typeof mat?.userData?.paint === "string" ? new mat.color.constructor(mat.userData.paint) : mat?.color;
  if (!base) return "#9aa1a9";
  const c = base.clone(), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s * 0.85, hsl.l * 0.8);
  return `#${c.getHexString()}`;
}

/** The meshes under a target, without the cut faces an earlier cut added. */
function meshesOf(target) {
  const out = [];
  target.traverse((o) => { if (o.isMesh && o.name !== "cut-face") out.push(o); });
  return out;
}

/** Puts a mesh back as it was before any cut. */
function uncut(f, mesh) {
  if (mesh.userData.uncut) mesh.material = mesh.userData.uncut;
  delete mesh.userData.uncut;
  for (const c of mesh.children.filter((c) => c.name === "cut-face")) mesh.remove(c);
  const layer = f.cutCaps, records = layer ? caps.get(layer) : null;
  if (!records) return;
  for (const r of records.filter((r) => r.mesh === mesh)) {
    for (const h of r.helpers) {
      layer.remove(h);
      h.material.dispose();
      if (h.name === "cut-face") h.geometry.dispose(); // the caps' own flat square; a counter's geometry is the part's
    }
    r.inside?.material.dispose();
    r.grown?.dispose();
    records.splice(records.indexOf(r), 1);
  }
}

// True cut faces for closed parts: each cut part's stencil counts how many of its skins lie behind each pixel, and a flat cap
// on the cut plane fills only where that count is not zero (inside the part). The helpers live in one scene-level group
// (f.cutCaps, userData.kitLayer) outside every object, so no object's box, framing or raycast ever sees them.
const caps = new WeakMap(); // cut-caps group -> records { mesh, frames, helpers, grown, line }
const noRay = () => {};
const helperOf = (mesh, name) => Object.assign(mesh, { name, matrixAutoUpdate: false, frustumCulled: false, castShadow: false, raycast: noRay });

/** The film's cut-caps group, made once and added to the scene, with one sync on the film's draw hook. */
function capLayer(f) {
  const { THREE } = f;
  if (!f.cutCaps) {
    const g = new THREE.Group();
    g.name = "cut-caps";
    g.userData.kitLayer = true;
    f.cutCaps = g;
  }
  if (!f.cutCaps.parent && f.scene) f.scene.add(f.cutCaps);
  if (!caps.has(f.cutCaps)) {
    caps.set(f.cutCaps, []);
    const layer = f.cutCaps;
    f.onDraw?.(() => syncCaps(f, layer, true));
  }
  return f.cutCaps;
}

const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** The middles of the visible parts that are not cut, under the given roots (kit helpers left out). */
function uncutMiddles(THREE, roots) {
  const out = [], seen = new Set();
  const walk = (o) => {
    if (!o.visible || o.userData?.kitLayer || seen.has(o)) return;
    seen.add(o);
    if (o.isMesh && o.name !== "cut-face" && !o.userData.uncut && o.geometry?.attributes?.position) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      o.updateWorldMatrix(true, false);
      out.push({ mesh: o, at: o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld) });
    }
    for (const c of o.children) walk(c);
  };
  for (const r of roots) if (r) walk(r);
  return out;
}
const rootOf = (o) => { let r = o; while (r.parent) r = r.parent; return r; };

/** Puts every cap and counter where its part and its plane are now, decides solid or hollow, and orders the passes. */
function syncCaps(f, layer, drawing = false) {
  const { THREE } = f;
  const records = caps.get(layer) ?? [];
  if (!records.length) return;
  const inv = new THREE.Matrix4(), box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
  const at = new THREE.Vector3(), look = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3();
  layer.updateWorldMatrix(true, false);
  inv.copy(layer.matrixWorld).invert();
  // A closed part with a whole (uncut) part inside it is a housing: it shows its inside, not a flat face (fill: null). A blob
  // with rooms is not: its hollows are carved in its own skin, so the flat face shows its walls and leaves its rooms open.
  const auto = records.filter((r) => r.fill === null);
  const middles = auto.length ? uncutMiddles(THREE, [layer.parent, ...new Set(auto.map((r) => rootOf(r.target)))]) : [];
  const top = rootOf(layer), inFar = (o) => { for (let p = o; p; p = p.parent) if (p === f.far) return true; return false; };
  const framed = new Map(); // one frame per plane per cut, so every cap on one plane has the very same depth
  for (const r of records) {
    // a part that is not in the scene when a frame is drawn shows no cap: the caps are not its children, so they would stay
    const on = shown(r.mesh) && (!drawing || rootOf(r.mesh) === top);
    r.mesh.updateWorldMatrix(true, false);
    let solid = r.fill !== false && !inFar(r.mesh); // the soft background is drawn first: a cap would lie sharp over it
    if (on && solid && r.fill === null) {
      const geo = r.mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      box.copy(geo.boundingBox).applyMatrix4(r.mesh.matrixWorld);
      solid = geo.userData.rooms || !middles.some((m) => m.mesh !== r.mesh && box.containsPoint(m.at));
    }
    if (on && !solid) {
      if (!r.inside) {
        r.inside = new THREE.Mesh(r.mesh.geometry, new THREE.MeshStandardMaterial({ color: r.color, roughness: 0.55, metalness: 0.25, side: THREE.BackSide, clippingPlanes: r.planes, clipIntersection: r.intersect, clipShadows: true }));
        r.inside.name = "cut-face";
        r.inside.castShadow = false;
        r.mesh.add(r.inside);
        // the inside of a hollow part faces away from the scene's lights: a soft light at its middle keeps it from going black
        r.glow = new THREE.PointLight(0xfff4e8, 0, 0, 2);
        r.glow.name = "cut-light";
        r.glow.castShadow = false;
        r.inside.add(r.glow);
      }
      r.inside.geometry = r.mesh.geometry;
      const geo = r.mesh.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const reach = geo.boundingSphere.radius * r.mesh.getWorldScale(s).x;
      r.glow.position.copy(geo.boundingSphere.center);
      r.glow.distance = 2 * reach; // fades out before it lights anything outside the part
      r.glow.intensity = 0.8 * reach * reach; // about a third of the sun on the inner wall (decay 2)
    }
    if (r.inside) r.inside.visible = on && !solid;
    // the dark line is grown from the part's shape: it follows a soft move, and hides on a mesh it cannot follow
    const shape = r.mesh.geometry, version = shape.attributes.position.version;
    if (r.line && on && solid && (shape !== r.geo || version !== r.version)) { r.lined = r.line.follow(shape); r.geo = shape; r.version = version; }
    for (const h of r.helpers) h.visible = on && solid && (!h.userData.line || r.lined);
    r.solid = on && solid;
    if (!r.solid) continue;
    r.frame.copy(r.mesh.matrixWorld).invert();
    for (const h of r.counters) {
      if (!h.userData.line) h.geometry = r.mesh.geometry;
      h.matrix.multiplyMatrices(inv, r.mesh.matrixWorld);
      h.matrixWorldNeedsUpdate = true;
    }
    for (const { plane, others, flip } of r.frames) {
      others.forEach((o, i) => { o.copy(flip[i]); if (r.intersect) o.negate(); });
      let m = framed.get(plane);
      if (!m) {
        r.target.updateWorldMatrix(true, true);
        box.setFromObject(r.target).getCenter(mid);
        box.getSize(size);
        plane.projectPoint(mid, at);
        const n = plane.normal.clone().negate(); // the cap faces away from what it keeps: towards the viewer
        up.set(0, 1, 0);
        if (Math.abs(up.dot(n)) > 0.99) up.set(1, 0, 0);
        look.lookAt(n, new THREE.Vector3(), up); // +z of the quad along n
        q.setFromRotationMatrix(look);
        const k = Math.max(1e-6, size.length() * 1.5);
        m = new THREE.Matrix4().compose(at, q, s.set(k, k, 1));
        framed.set(plane, m);
      }
      for (const h of r.capsOf.get(plane)) { h.matrix.multiplyMatrices(inv, m); h.matrixWorldNeedsUpdate = true; }
    }
  }
  // Every part has render orders of its own (one part's stencil clear must never wipe another's faces): bigger parts first,
  // so the faces of parts inside them win; parts of the same size in the order they were cut.
  const radius = (r) => {
    const geo = r.mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    return geo.boundingSphere.radius * r.mesh.matrixWorld.getMaxScaleOnAxis();
  };
  const sized = records.map((r) => ({ r, size: radius(r) })).sort((a, b) => b.size - a.size || a.r.seq - b.r.seq);
  sized.forEach(({ r }, i) => { for (const h of r.helpers) h.renderOrder = ORDER + 4 * i + h.userData.slot; });
}
const ORDER = 1000; // above every ordinary part (render order 0)
let cuts = 0; // the order parts were cut in

/** Stencil counters and caps for one closed mesh, each pass at its own render order; the last cap clears the stencil. */
function addCaps(f, { mesh, target, planes, intersect, color, line, fill }) {
  const { THREE } = f;
  const layer = capLayer(f), records = caps.get(layer);
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  const quad = new THREE.PlaneGeometry(1, 1);
  const counterMat = (side, op) => new THREE.MeshBasicMaterial({
    side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: planes, clipIntersection: intersect,
  });
  const frames = planes.map((plane) => {
    const flip = planes.filter((p) => p !== plane);
    return { plane, flip, others: flip.map(() => new THREE.Plane()) };
  });
  const record = {
    mesh, target, intersect, planes, color, fill, frames, helpers: [], counters: [], capsOf: new Map(planes.map((p) => [p, []])), grown: null,
    frame: new THREE.Matrix4(), seq: cuts++, geo, version: geo.attributes.position.version, inside: null, solid: false, line: null, lined: true,
  };
  // A part painted with pattern(..., { cut }) shows that pattern on its cut face, read in the part's own space.
  const own = Array.isArray(mesh.userData.uncut) ? mesh.userData.uncut[0] : mesh.userData.uncut;
  const cutPattern = own?.userData?.cutPattern ?? null;
  const pass = (geometry, hex, order, patterned, isLine) => {
    for (const [side, op] of [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]]) {
      const c = helperOf(new THREE.Mesh(geometry, counterMat(side, op)), "cut-count");
      c.userData.slot = order;
      c.userData.of = mesh;
      if (isLine) c.userData.line = true;
      record.counters.push(c);
      record.helpers.push(c);
    }
    frames.forEach(({ plane, others }, i) => {
      const look = { clippingPlanes: others, clipShadows: true };
      const mat = patterned
        ? pattern(f, cutPattern, { color: `#${new THREE.Color(hex).getHexString()}`, feature: own.userData.feature ?? 0.02, bump: false, frame: record.frame, roughness: 0.6, ...look })
        : new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.1, ...look });
      Object.assign(mat, {
        stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp, depthFunc: THREE.LessEqualDepth,
      });
      const cap = helperOf(new THREE.Mesh(quad, mat), "cut-face");
      cap.receiveShadow = true;
      cap.userData.of = mesh;
      cap.userData.slot = order + 1 + i / (planes.length + 1); // in turn; the last one clears what is left of the stencil
      if (isLine) cap.userData.line = true;
      if (i === planes.length - 1) cap.onAfterRender = (renderer) => renderer.clearStencil();
      record.capsOf.get(plane).push(cap);
      record.helpers.push(cap);
    });
  };
  if (line) {
    // A thin dark border round the face: the same part grown a little, capped first in a darker shade.
    const tb = new THREE.Box3().setFromObject(target, true).getSize(new THREE.Vector3());
    const w = (0.006 * Math.max(tb.x, tb.y, tb.z)) / Math.max(1e-9, mesh.matrixWorld.getMaxScaleOnAxis());
    record.line = grower(geo, w);
    record.grown = record.line.geometry;
    const dark = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
    dark.getHSL(hsl);
    dark.setHSL(hsl.h, hsl.s, hsl.l * 0.55);
    pass(record.grown, dark, 0, false, true);
  }
  pass(geo, color, 2, Boolean(cutPattern), false);
  for (const h of record.helpers) layer.add(h);
  records.push(record);
  syncCaps(f, layer);
}

/** The mesh that shows a cut part's inside: the same shape, in the same copies or the same pose. */
function insideOf(THREE, m, mat) {
  if (m.isInstancedMesh) {
    const cut = new THREE.InstancedMesh(m.geometry, mat, m.count);
    cut.instanceMatrix = m.instanceMatrix;
    cut.onBeforeRender = () => { cut.count = m.count; };
    return cut;
  }
  if (!m.isSkinnedMesh) return new THREE.Mesh(m.geometry, mat);
  const cut = new THREE.SkinnedMesh(m.geometry, mat);
  if (m.skeleton) cut.bind(m.skeleton, m.bindMatrix);
  return cut;
}

/** Cuts the target's meshes with planes, adds a solid face where each one is cut, and returns a handle that aims the cut
 *  at a camera: aim(planes, mid, size, n) sets the planes, n the unit vector from the target's middle towards the camera.
 *  intersect: only what is behind every plane is cut away (a wedge, a hole); otherwise what is behind any one of them.
 *  A target cut again loses its first cut. Raycasts in the kit skip what was cut away (place-view.js firstSolid).
 *  @param {any} f the film (createFilm)
 *  @param {any} target the object to cut
 *  @param {any[]} planes THREE.Plane, set by aim
 *  @param {{ intersect?: boolean, color?: string | null, meshes?: any[] | null, line?: boolean, fill?: boolean | null, aim: (planes: any[], mid: any, size: any, n: any) => void }} options
 *  @param {any} f
 *  @param {any} target
 *  @param {any} planes
 *  @param {{ intersect?: boolean, color?: string | null, meshes?: any[] | null, line?: boolean, fill?: boolean | null, aim: Function }} [options] */
export function clipWith(f, target, planes, { intersect = false, color = null, meshes = null, line = true, fill = null, aim }) {
  const { THREE } = f;
  if (f.renderer) f.renderer.localClippingEnabled = true;
  const faces = new Map();
  const face = (hex) => {
    if (!faces.has(hex)) faces.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.25, side: THREE.BackSide, clippingPlanes: planes, clipIntersection: intersect, clipShadows: true }));
    return faces.get(hex);
  };
  const solids = [];
  for (const m of meshes ?? meshesOf(target)) {
    uncut(f, m);
    m.userData.uncut = m.material;
    const clip = (mat) => Object.assign(mat.clone(), { clippingPlanes: planes, clipIntersection: intersect, clipShadows: true, side: THREE.FrontSide });
    m.material = Array.isArray(m.material) ? m.material.map(clip) : clip(m.material);
    // A closed part gets a true flat face on the cut (unless a whole part sits inside it, or fill: false); an open one (a sheet,
    // a half-shell) and a see-through one show their inside in the cut colour.
    const own = Array.isArray(m.userData.uncut) ? m.userData.uncut : [m.userData.uncut];
    const clear = own.some((mat) => mat?.transparent || mat?.userData?.seeThrough);
    // Many copies of one shape, or a posed body: a cap would be made from the bare shape, at its own middle.
    const placed = m.isInstancedMesh || m.isSkinnedMesh;
    if (fill !== false && !clear && !placed && isClosed(m.geometry)) { solids.push(m); continue; }
    const cut = insideOf(THREE, m, face(color ?? cutFaceColor(m.userData.uncut)));
    cut.name = "cut-face";
    cut.castShadow = false;
    m.add(cut);
  }
  const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3(), from = new THREE.Vector3();
  const handle = {
    planes,
    aim(point) {
      target.updateWorldMatrix(true, true);
      box.setFromObject(target, true).getCenter(mid);
      box.getSize(size);
      const n = (point.isVector3 ? point.clone() : from.set(...point).clone()).sub(mid);
      if (n.lengthSq() === 0) return handle;
      aim(planes, mid, size, n.normalize());
      if (solids.length) syncCaps(f, f.cutCaps);
      return handle;
    },
  };
  target.userData.section = handle;
  for (const m of solids) addCaps(f, { mesh: m, target, planes, intersect, color: color ?? cutFaceColor(m.userData.uncut), line, fill: fill === true ? true : null });
  return handle;
}

/** Two directions square to n: across (level, unless n is straight up or down) and up. */
function across(THREE, n) {
  const side = new THREE.Vector3(0, 1, 0).cross(n);
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  side.normalize();
  return { side, up: n.clone().cross(side).normalize() };
}
const planes = (THREE, k) => Array.from({ length: k }, () => new THREE.Plane());
/** A plane whose cut-away side is where dir points, from point on. */
const away = (plane, dir, point) => plane.setFromNormalAndCoplanarPoint(dir.clone().negate(), point);

/** Takes out the quarter of the target that faces the camera: two planes through its middle, 90 degrees apart.
 *  @param {any} f
 *  @param {any} target
 *  @param {{ color?: string | null, toward?: any, fill?: boolean | null }} [options] */
export function quarterCut(f, target, { color = null, toward = null, fill = null } = {}) {
  const { THREE } = f;
  const handle = clipWith(f, target, planes(THREE, 2), {
    intersect: true, color, fill,
    aim([a, b], mid, _size, n) {
      const level = new THREE.Vector3(n.x, 0, n.z);
      const h = level.lengthSq() < 1e-8 ? new THREE.Vector3(0, 0, 1) : level.normalize();
      const turn = (deg) => h.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
      away(a, turn(45), mid);
      away(b, turn(-45), mid);
    },
  });
  if (toward) handle.aim(toward);
  return handle;
}

/** A w x h hole in the near wall: only what is inside the opening and in front of the depth plane is cut away.
 *  @param {any} f
 *  @param {any} target
 *  @param {{ size?: number[], depth?: number, color?: string | null, toward?: any, fill?: boolean | null }} [options] */
export function windowCut(f, target, { size = [0.1, 0.1], depth = 0, color = null, toward = null, fill = null } = {}) {
  const { THREE } = f;
  const [w, h] = size;
  const handle = clipWith(f, target, planes(THREE, 5), {
    intersect: true, color, fill,
    aim([r1, r2, u1, u2, back], mid, box, n) {
      const { side, up } = across(THREE, n);
      // inside the opening is behind each side plane, seen from outside it
      r1.setFromNormalAndCoplanarPoint(side, mid.clone().addScaledVector(side, w / 2));
      r2.setFromNormalAndCoplanarPoint(side.clone().negate(), mid.clone().addScaledVector(side, -w / 2));
      u1.setFromNormalAndCoplanarPoint(up, mid.clone().addScaledVector(up, h / 2));
      u2.setFromNormalAndCoplanarPoint(up.clone().negate(), mid.clone().addScaledVector(up, -h / 2));
      away(back, n, mid.clone().addScaledVector(n, (depth * box.length()) / 2));
    },
  });
  if (toward) handle.aim(toward);
  return handle;
}

/** Layers, outer first, each cut by its own plane: outer ones further back, so each shows as a band round the next. Each
 *  layer cuts only its own meshes, never a layer nested inside it.
 *  @param {any} f
 *  @param {any} layers
 *  @param {{ step?: number, color?: string | null, toward?: any, fill?: boolean | null }} [options] */
export function peel(f, layers, { step = 0.12, color = null, toward = null, fill = null } = {}) {
  const { THREE } = f;
  const holder = layers[0]?.parent ?? layers[0];
  const later = (i) => new Set(layers.slice(i + 1).flatMap((l) => { const out = []; l.traverse((o) => out.push(o)); return out; }));
  const count = layers.length;
  const subs = layers.map((layer, i) => {
    const skip = later(i), mine = [];
    layer.traverse((o) => { if (o.isMesh && o.name !== "cut-face" && !skip.has(o)) mine.push(o); });
    return clipWith(f, holder, planes(THREE, 1), {
      color, fill, meshes: mine,
      aim([p], mid, box, n) { away(p, n, mid.clone().addScaledVector(n, -step * Math.max(box.x, box.y, box.z) * (count - 1 - i))); },
    });
  });
  const handle = { planes: subs.flatMap((s) => s.planes), aim(point) { for (const s of subs) s.aim(point); return handle; } };
  holder.userData.section = handle;
  if (toward) handle.aim(toward);
  return handle;
}

/** Keeps a slab of the given thickness through the target's middle, facing the camera, cut on both faces.
 *  @param {any} f
 *  @param {any} target
 *  @param {{ thickness?: number, color?: string | null, toward?: any, fill?: boolean | null }} [options] */
export function slice(f, target, { thickness = 0.02, color = null, toward = null, fill = null } = {}) {
  const { THREE } = f;
  const handle = clipWith(f, target, planes(THREE, 2), {
    color, fill,
    aim([front, back], mid, _size, n) {
      away(front, n, mid.clone().addScaledVector(n, thickness / 2));
      away(back, n.clone().negate(), mid.clone().addScaledVector(n, -thickness / 2));
    },
  });
  if (toward) handle.aim(toward);
  return handle;
}

/** A cover that comes off along its real path: set(u) moves it by to * u from where it was (u 0 to 1). It cuts nothing. */
export function slideOff(cover, { to = [0, 0.1, 0] } = {}) {
  const rest = cover.position.clone();
  const handle = {
    set(u) {
      const k = Math.min(1, Math.max(0, u));
      cover.position.set(rest.x + to[0] * k, rest.y + to[1] * k, rest.z + to[2] * k);
      return handle;
    },
  };
  cover.userData.reveal = handle;
  return handle;
}
