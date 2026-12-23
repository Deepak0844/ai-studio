// Ways into an object, so the inside shows from any shot. Every cut is clipping planes in plain Three.js; each cut part
// shows a solid face in its own cut colour (a darker shade of its paint, or material.userData.cut = "#hex").
//   import * as reveal from "../app/reveal.js";            // from film/objects/<name>.js
//   cutFaceColor(material)                       the cut colour a part's face gets
//   clipWith(f, target, planes, { intersect, color, meshes, aim })   the shared core the tools below use
// Each tool returns a handle with aim([x, y, z]); toward aims it once now. The flat cut is machine.section.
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
function uncut(mesh) {
  if (mesh.userData.uncut) mesh.material = mesh.userData.uncut;
  delete mesh.userData.uncut;
  for (const c of mesh.children.filter((c) => c.name === "cut-face")) mesh.remove(c);
}

/** Cuts the target's meshes with planes, adds a solid face where each one is cut, and returns a handle that aims the cut
 *  at a camera: aim(planes, mid, size, n) sets the planes, n the unit vector from the target's middle towards the camera.
 *  intersect: only what is behind every plane is cut away (a wedge, a hole); otherwise what is behind any one of them.
 *  A target cut again loses its first cut. Raycasts in the kit skip what was cut away (place-view.js firstSolid).
 *  @param {any} f the film (createFilm)
 *  @param {any} target the object to cut
 *  @param {any[]} planes THREE.Plane, set by aim
 *  @param {{ intersect?: boolean, color?: string | null, meshes?: any[] | null, aim: (planes: any[], mid: any, size: any, n: any) => void }} options
 *  @param {any} f
 *  @param {any} target
 *  @param {any} planes
 *  @param {{ intersect?: boolean, color?: string | null, meshes?: any[] | null, aim: Function }} [options] */
export function clipWith(f, target, planes, { intersect = false, color = null, meshes = null, aim }) {
  const { THREE } = f;
  if (f.renderer) f.renderer.localClippingEnabled = true;
  const faces = new Map();
  const face = (hex) => {
    if (!faces.has(hex)) faces.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.25, side: THREE.BackSide, clippingPlanes: planes, clipIntersection: intersect, clipShadows: true }));
    return faces.get(hex);
  };
  for (const m of meshes ?? meshesOf(target)) {
    uncut(m);
    m.userData.uncut = m.material;
    const clip = (mat) => Object.assign(mat.clone(), { clippingPlanes: planes, clipIntersection: intersect, clipShadows: true, side: THREE.FrontSide });
    m.material = Array.isArray(m.material) ? m.material.map(clip) : clip(m.material);
    const cut = new THREE.Mesh(m.geometry, face(color ?? cutFaceColor(m.userData.uncut)));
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
      return handle;
    },
  };
  target.userData.section = handle;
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
 *  @param {{ color?: string | null, toward?: any }} [options] */
export function quarterCut(f, target, { color = null, toward = null } = {}) {
  const { THREE } = f;
  const handle = clipWith(f, target, planes(THREE, 2), {
    intersect: true, color,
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
 *  @param {{ size?: number[], depth?: number, color?: string | null, toward?: any }} [options] */
export function windowCut(f, target, { size = [0.1, 0.1], depth = 0, color = null, toward = null } = {}) {
  const { THREE } = f;
  const [w, h] = size;
  const handle = clipWith(f, target, planes(THREE, 5), {
    intersect: true, color,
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
 *  @param {{ step?: number, color?: string | null, toward?: any }} [options] */
export function peel(f, layers, { step = 0.12, color = null, toward = null } = {}) {
  const { THREE } = f;
  const holder = layers[0]?.parent ?? layers[0];
  const later = (i) => new Set(layers.slice(i + 1).flatMap((l) => { const out = []; l.traverse((o) => out.push(o)); return out; }));
  const count = layers.length;
  const subs = layers.map((layer, i) => {
    const skip = later(i), mine = [];
    layer.traverse((o) => { if (o.isMesh && o.name !== "cut-face" && !skip.has(o)) mine.push(o); });
    return clipWith(f, holder, planes(THREE, 1), {
      color, meshes: mine,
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
 *  @param {{ thickness?: number, color?: string | null, toward?: any }} [options] */
export function slice(f, target, { thickness = 0.02, color = null, toward = null } = {}) {
  const { THREE } = f;
  const handle = clipWith(f, target, planes(THREE, 2), {
    color,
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
