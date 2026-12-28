// One shot made from what the storyboard says of it. The app writes film/shots/<id>.js with it before you start; change what a
// picture needs through these options, or write your own place() where a shot needs more.
//   import { shot } from "../app/shot.js";
//   export const place = (s) => shot(s, {
//     id: "s03", place: "yard",
//     objects: { gate: { make: gate.make, state: { lift: [0, 1] }, runs: ["spin"], at: [0, 0, 0], turn: 0 } },
//         state: each move's start and end; runs: the moves whose state is a speed; at: metres from the place's stand point, or the
//         name of one of its anchors ("hook"); turn: radians about up. Without at, the first object takes the stand point and
//         each next one an anchor that shares its name, or the space beside the one before.
//     flows: { supply: [0, 1] },            how much of each process passes, through the paths of the objects and the place
//     focus: ["gate/arm", "gate"],          what the shot is about: the camera frames it
//     framing: "close-up",                  wide, medium, close-up, macro or cutaway-close: how much of the frame it fills
//     camera: { pos: [...], look: [...] },  without it one is found: from the place's camera, or turned until nothing is hidden
//     side: "engine",                       the side of the wall to look from, for a place that has sides
//     headline: "", steps: [...],
//     labels: { "Arm": "gate/arm", "Here": { at: [x, y, z], dx: 150, dy: -120 } },   what each label points at
//     move: "push-in",                      the camera's own move: push-in, pull-out, orbit or none
//     extra(made, s) {},                    what else the shot needs: made = { place, objects: { gate: { group, parts, set, paths } } };
//                                           may return a function of u, called as the shot moves
//     still: true,                          for the stills: everything at its end, nothing moves. The app takes it out later
//   });
// Without still, every move goes from its start to its end around the storyboard's word, and holds from 0.85 on.
import { backdrop } from "./places.js";
import board from "./board.js";
import * as fx from "./effects.js";
import { worldPath } from "./paths.js";
import * as scale from "./scale.js";
import { judge, measure, repeatedCameras } from "./framing.js";
import { cast, cutAway, firstSolid, openCovers } from "./place-view.js";

const FILL = { wide: [0.62, 0.36], medium: [0.72, 0.42], "close-up": [0.8, 0.48], macro: [0.84, 0.52], "cutaway-close": [0.82, 0.5] };
const MIDDLE = 0.47; // of the frame's height: between the headline and the captions
const COLORS = ["#ffb03a", "#4fc3f7", "#ff6b5e", "#8be36b", "#d59bff", "#ffffff"];
const HOLD = 0.85;

const minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;

/** The camera, looking from the side `dir` (from the thing towards the camera), whose frame these points fill: w of its width
 *  or h of its height, whichever comes first, round MIDDLE. */
export function fitPose(points, dir, { fov = 30, aspect = 9 / 16, w = 0.8, h = 0.48 } = {}) {
  const z = unit(dir), x = unit(Math.abs(z[1]) > 0.999 ? [1, 0, 0] : cross([0, 1, 0], z)), y = cross(z, x);
  const mid = [0, 1, 2].map((i) => (Math.min(...points.map((p) => p[i])) + Math.max(...points.map((p) => p[i]))) / 2);
  const flat = points.map((p) => { const d = minus(p, mid); return [dot(d, x), dot(d, y), dot(d, z)]; });
  const size = Math.max(...flat.map((p) => Math.hypot(...p)), 1e-6), t = Math.tan((fov * Math.PI) / 360);
  /** The points' box in the frame at distance d, seen by a camera moved by (ox, oy): NDC, -1 to 1. */
  const boxAt = (d, ox = 0, oy = 0) => {
    const xs = flat.map((p) => (p[0] - ox) / ((d - p[2]) * t * aspect)), ys = flat.map((p) => (p[1] - oy) / ((d - p[2]) * t));
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const front = Math.max(...flat.map((p) => p[2]));
  let near = front + size * 0.05, far = front + (size * 40) / Math.min(w, h), ox = 0, oy = 0, d = far;
  for (let round = 0; round < 6; round++) {
    let a = near, b = far;
    for (let i = 0; i < 40; i++) {
      d = (a + b) / 2;
      const m = boxAt(d, ox, oy);
      if ((m.x1 - m.x0) / 2 > w || (m.y1 - m.y0) / 2 > h) a = d; else b = d;
    }
    const m = boxAt(d, ox, oy);
    ox += ((m.x0 + m.x1) / 2) * d * t * aspect;
    oy += ((m.y0 + m.y1) / 2 - (1 - 2 * MIDDLE)) * d * t;
  }
  const look = mid.map((v, i) => v + x[i] * ox + y[i] * oy);
  return { pos: look.map((v, i) => v + z[i] * d), look };
}

/** When a shot's action runs (start and end, 0 to 1), its middle on the word: a fifth of the shot each side where there is room. */
export function actionSpan(word = 0.45) {
  const mid = Math.max(0.08, Math.min(HOLD - 0.08, word)), half = Math.min(0.2, mid, HOLD - mid);
  return [mid - half, mid + half];
}

/** How many turns a running move of speed a to b makes at full speed, so that it ends the shot on a whole turn. */
export function spinTurns(a, b) {
  const mean = (a + b) / 2;
  return mean > 0 ? Math.max(1, Math.round(3 * mean)) / mean : 0;
}

/** The points a process runs along: each owner's own path ("object/part" and "place/part" are owners by their first word), in
 *  the order the process passes them, joined where they meet. */
export function flowPoints(through, pathOf) {
  const out = [];
  for (const owner of new Set(through.map((t) => t.split("/")[0]))) for (const p of pathOf(owner) ?? []) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(...minus(p, last)) > 1e-6) out.push(p);
  }
  return out;
}

const words = (name) => new Set(name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
const shares = (a, b) => { const other = words(b); return [...words(a)].some((w) => other.has(w)); };

/** Points on the outside of these things as they are drawn, in the world: nothing hidden, faded out or cut away. */
function pointsOf(THREE, things) {
  const out = [], turn = new THREE.Matrix4();
  const walk = (o) => {
    if (!o.visible || o.userData?.effect) return;
    const at = o.isMesh && o.name !== "cut-face" && ![o.material].flat().every((m) => m?.transparent && m.opacity < 0.05) ? o.geometry?.attributes?.position : null;
    // Many copies of one mesh: a few points of a spread of the copies, each where it stands.
    const copies = o.isInstancedMesh ? Array.from({ length: Math.min(o.count, 40) }, (_, k) => Math.floor((k * o.count) / Math.min(o.count, 40))) : [-1];
    if (at) for (const copy of copies) for (let i = 0; i < at.count; i += Math.max(1, Math.floor(at.count / (copy < 0 ? 150 : 6)))) {
      const p = new THREE.Vector3().fromBufferAttribute(at, i);
      if (copy >= 0) p.applyMatrix4(o.getMatrixAt(copy, turn) ?? turn);
      p.applyMatrix4(o.matrixWorld);
      if (!cutAway(o, p)) out.push(p.toArray());
    }
    o.children.forEach(walk);
  };
  for (const thing of things) { thing.updateWorldMatrix(true, true); walk(thing); }
  return out;
}

const turned = (dir, yaw, up) => {
  const flat = Math.hypot(dir[0], dir[2]) || 1e-6, a = Math.atan2(dir[0], dir[2]) + yaw, e = Math.max(-0.3, Math.min(1.2, Math.atan2(dir[1], flat) + up));
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
};
/** Round a first side, then further to each side and higher. */
const TURNS = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.35], [0.45, 0.35], [-0.45, 0.35], [0.95, 0.1], [-0.95, 0.1], [0, 0.8], [0.45, 0.8], [-0.45, 0.8]];
const NEAR = new Set(["close-up", "macro", "cutaway-close"]);
/** The camera of the shot before, for each film's kit: two shots in a row never look the same. */
const before = new WeakMap();

/** Tries the sides in turn and keeps the one whose picture the app's own framing check finds least wrong with, the least turned
 *  of equals. A near shot starts from the front of the first object (an object opens to its front), any other from the place's
 *  own camera. */
function findCamera(s, o, { focus, objects, start }) {
  const { f, group, far } = s, { THREE } = f;
  if (!pointsOf(THREE, focus).length) return start;
  const nears = [], cuts = [];
  for (const root of [group, far]) root.traverse((x) => { if (x.userData?.near) nears.push(x); if (x.userData?.section) cuts.push(x.userData.section); });
  const [w, h] = FILL[o.framing] ?? FILL.medium, last = before.get(f);
  const own = minus(start.pos, start.look);
  const front = objects.length ? new THREE.Vector3(0, 0, 1).transformDirection(objects[0].matrixWorld).toArray() : own;
  const first = NEAR.has(o.framing) && objects.length ? turned(front, 0.2, 0.15) : own;
  let best = null;
  for (const [yaw, up] of TURNS) {
    const dir = turned(first, yaw, up);
    f.fit?.((board.scales?.shots?.[o.id] ?? 1) === 1 ? null : focus);
    // A cut faces the camera, so what it leaves is known only once it is aimed.
    const mid = new THREE.Box3().setFromObject(focus[0]), size = mid.getSize(new THREE.Vector3()).length() || 1, c = mid.getCenter(new THREE.Vector3()).toArray();
    for (const cut of cuts) cut.aim(c.map((v, i) => v + unit(dir)[i] * size * 3));
    const points = pointsOf(THREE, focus);
    if (!points.length) continue;
    const pose = fitPose(points, dir, { fov: f.camera.fov, aspect: f.camera.aspect, w, h });
    aim(f, pose);
    for (const cut of cuts) cut.aim(pose.pos);
    const blocked = nears.length ? openCovers(THREE, f.camera, nears, focus).blocked.length : 0;
    const m = measure(THREE, f.camera, [group, far], focus, [], objects, far);
    const same = last ? repeatedCameras([last, { id: o.id, camera: pose, place: o.place }]).length : 0;
    // What a viewer cannot see counts most; then each thing the check would say; then how far the camera turned away.
    const cost = judge(o.id, m).length + blocked + 1.5 * same + 3 * (1 - (m?.seen ?? 0)) + 0.6 * (Math.abs(yaw) + Math.abs(up));
    if (!best || cost < best.cost) best = { cost, pose };
    if (cost < 0.6) break;
  }
  if (!best) return start;
  const round = (v) => Number(v.toPrecision(5));
  return { pos: best.pose.pos.map(round), look: best.pose.look.map(round) };
}

const aim = (f, { pos, look }) => { f.camera.position.set(...pos); f.camera.lookAt(...look); f.camera.updateMatrixWorld(true); };

/** A point of this thing that the camera sees: near the middle of what shows of it, and away from the points already taken. */
function seenPoint(THREE, camera, things, thing, taken = []) {
  const ray = new THREE.Raycaster(), eye = camera.getWorldPosition(new THREE.Vector3()), own = new Set(), solid = [];
  thing.traverse((o) => own.add(o));
  for (const t of things) t.traverseVisible((o) => { if (o.isMesh && !o.material?.transparent) solid.push(o); });
  const all = pointsOf(THREE, [thing]).map((p) => new THREE.Vector3(...p)), some = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 60)) === 0);
  const inView = some.filter((p) => {
    const n = p.clone().project(camera);
    if (Math.abs(n.x) > 0.95 || Math.abs(n.y) > 0.9) return false;
    ray.set(eye, p.clone().sub(eye).normalize());
    const hit = firstSolid(cast(ray, solid));
    return !hit || own.has(hit.object) || hit.distance >= p.distanceTo(eye) * 0.98;
  });
  const from = inView.length ? inView : some;
  if (!from.length) return new THREE.Box3().setFromObject(thing).getCenter(new THREE.Vector3());
  const onScreen = (p) => { const n = p.clone().project(camera); return [n.x * camera.aspect, n.y]; };
  const flat = from.map(onScreen), mid = [0, 1].map((k) => flat.reduce((sum, p) => sum + p[k], 0) / flat.length), others = taken.map(onScreen);
  const cost = (p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) + others.reduce((sum, q) => sum + 4 * Math.max(0, 0.3 - Math.hypot(p[0] - q[0], p[1] - q[1])), 0);
  return from[flat.reduce((best, p, i) => (cost(p) < cost(flat[best]) ? i : best), 0)];
}

/** How much of the camera's own move it can make with nothing solid between where it starts and where it ends: all, half or
 *  none of it. */
function clearShare(THREE, roots, camera, move) {
  const solid = [], end = new THREE.Vector3(...camera.pos), ray = new THREE.Raycaster();
  for (const root of roots) { root.updateMatrixWorld(true); root.traverseVisible((o) => { if (o.isMesh && ![o.material].flat().every((m) => m?.transparent)) solid.push(o); }); }
  const to = new THREE.Vector3(...move(camera, 0).pos).sub(end), way = to.length();
  if (way < 1e-6) return 1;
  // From the end back to the start, and the other way for a wall that shows only one of its sides; a little past the start, so
  // the picture does not open with its nose against a wall.
  const hits = (share) => [[end, to], [end.clone().addScaledVector(to, share * 1.1), to.clone().negate()]].some(([from, dir]) => {
    ray.set(from, dir.clone().normalize());
    ray.far = way * share * 1.1;
    return Boolean(firstSolid(cast(ray, solid)));
  });
  return [1, 0.5].find((share) => !hits(share)) ?? 0;
}

/** Where each label sits, in pixels of a 1080 by 1920 frame: near the point (x, y) it names, off the other labels and their
 *  points, and between the headline and the steps or the captions. */
export function placeTags(marks, { steps = false } = {}) {
  const top = 0.2 * 1920, bottom = (steps ? 0.655 : 0.77) * 1920, done = [];
  return marks.map((m) => {
    const w = Math.min(900, m.text.length * 23 + 56), h = 78;
    let best = null;
    for (const far of [170, 260, 360]) for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const x = Math.max(w / 2 + 20, Math.min(1060 - w / 2, m.x + Math.cos(a) * (far + w / 4))), y = Math.max(top + h / 2 + 4, Math.min(bottom - h / 2 - 4, m.y + Math.sin(a) * far));
      const over = (p, pw, ph) => Math.abs(p.x - x) < (w + pw) / 2 + 14 && Math.abs(p.y - y) < (h + ph) / 2 + 14;
      const cost = done.filter((t) => over(t, t.w, t.h)).length * 100 + marks.filter((p) => over(p, 24, 24)).length * 10
        + Math.hypot(x - m.x, y - m.y) / 200 + (Math.sign(x - m.x) === Math.sign(m.x - 540) ? 0 : 0.4);
      if (!best || cost < best.cost) best = { cost, x, y, w, h };
    }
    done.push(best);
    return best;
  });
}

export function shot(s, o) {
  const { f, group, far, look = {} } = s, { THREE } = f;
  const at = board.scales?.shots?.[o.id] ?? 1, inPlace = o.place ? at / (board.scales?.places?.[o.place] ?? 1) : 1;
  const place = o.place && o.place !== "plain" ? backdrop(o.place, far, { at: [0, 0, 0], size: inPlace, near: group }) : null;
  const start = (o.side && place?.side ? place.side(o.side) : place?.camera) ?? { pos: [1.6, 1.4, 4], look: [0, 0.5, 0] };
  if (o.card) return { card: o.card, camera: o.camera ?? start };

  // The objects, each at its shot's size, where its real place is.
  const made = {}, objects = [];
  for (const [name, spec] of Object.entries(o.objects ?? {})) {
    const w = (made[name] = spec.make(f, group));
    w.group.name = name;
    for (const [part, thing] of Object.entries(w.parts ?? {})) if (thing?.isObject3D && !thing.name) thing.name = part;
    const own = board.scales?.objects?.[name] ?? 1;
    if (own !== at) scale.toShot(w.group, own, at);
    if (spec.turn) w.group.rotation.y = spec.turn;
    for (const [move, [, end]] of Object.entries(spec.state ?? {})) if (!spec.runs?.includes(move)) w.set(move, end);
    const anchor = typeof spec.at === "string" ? spec.at : !spec.at && objects.length ? (place?.anchors ?? []).find((a) => shares(a, name)) : null;
    if (anchor) w.group.position.set(...place.anchor(anchor));
    else if (spec.at) w.group.position.set(...spec.at.map((v) => v * at));
    else if (objects.length) {
      const last = new THREE.Box3().setFromObject(objects[objects.length - 1]), mine = new THREE.Box3().setFromObject(w.group);
      w.group.position.x += last.max.x - mine.min.x + 0.15 * (mine.max.x - mine.min.x);
    }
    objects.push(w.group);
  }
  const thingOf = (name) => {
    const [owner, part] = name.split("/");
    if (made[owner]) return part ? made[owner].parts?.[part] : made[owner].group;
    return owner === o.place && part ? place?.near?.getObjectByName(part) : null;
  };
  const named = (o.focus ?? []).map(thingOf).filter((x) => x?.isObject3D);
  const focus = named.length ? named : objects.length ? objects : place?.near ? [place.near] : [];

  const real = o.objects && Math.max(...Object.keys(o.objects).map((n) => board.scales?.real?.[n] ?? 0));
  if (at !== 1 && real && (real < 1e-3 || real > 100)) {
    const b = new THREE.Box3().setFromObject(objects[0]);
    scale.sizeCue(f, group, { real, scale: at, at: [b.min.x, b.min.y, b.max.z], kind: "bar" });
  }
  const more = o.extra?.({ place, objects: made }, s);
  if (typeof more === "function") more(HOLD);

  // A shot of the place alone has the place's own camera.
  const camera = o.camera ?? (named.length || objects.length ? findCamera(s, o, { focus, objects, start }) : start);
  if (!o.camera) console.error(`SHOT ${o.id}: camera found ${JSON.stringify(camera)}`);
  before.set(f, { id: o.id, camera, place: o.place });

  // What passes through them, drawn as big as the picture needs: wide is how much the frame shows across.
  const wide = 2 * Math.hypot(...minus(camera.pos, camera.look)) * Math.tan((f.camera.fov * Math.PI) / 360) * f.camera.aspect;
  const flows = Object.entries(o.flows ?? {}).filter(([, [a, b]]) => a > 0 || b > 0).flatMap(([process, amount], i) => {
    const through = board.processes?.find((p) => p.name === process)?.through ?? Object.keys(made);
    const points = flowPoints(through, (owner) => {
      if (made[owner]) return made[owner].paths?.[process] ? worldPath(THREE, made[owner].group, made[owner].paths[process]) : null;
      try { return owner === o.place ? place.path(process) : null; } catch { return null; } // the place has no path of its own for it
    });
    if (points.length < 2) return [];
    const flow = fx.along(f, group, { process, points, r: wide * 0.013, color: look.flows?.[process] ?? COLORS[i % COLORS.length] });
    flow.set(0.5, amount[1]);
    return [{ flow, amount }];
  });

  // The labels, each on its own point that the camera sees.
  aim(f, camera);
  const taken = [], marks = Object.entries(o.labels ?? {}).map(([text, to], i) => {
    const own = typeof to === "string" ? { on: to } : (to ?? {}), thing = own.on ? thingOf(own.on) : null;
    const point = own.at ? new THREE.Vector3(...own.at) : seenPoint(THREE, f.camera, [group], thing?.isObject3D ? thing : (focus[i] ?? focus[0] ?? group), taken);
    taken.push(point);
    const p = point.clone().project(f.camera);
    return { text, point, own, x: ((p.x + 1) / 2) * 1080, y: ((1 - p.y) / 2) * 1920 };
  });
  placeTags(marks, { steps: !!o.steps }).forEach((tag, i) => {
    const { text, point, own, x, y } = marks[i];
    f.label(text, point, { dx: own.dx ?? Math.round(tag.x - x), dy: own.dy ?? Math.round(tag.y - y) });
  });

  const out = { camera, headline: o.headline ?? "", focus, objects, ...(o.steps && { steps: o.steps }) };
  if (o.still) return out;

  const [from, to] = actionSpan(s.wordU?.(o.id) ?? undefined);
  // The film's opening failure starts at once and has its worst on the word (stage.js hookU).
  const hook = s.hookU?.(o.id) ?? null;
  // A push-in starts 1.4 times further away: on the film's first shot that hides what must stop the swipe, so the camera goes round it.
  const cameraMove = { "push-in": s.moves?.pushIn, "pull-out": s.moves?.pullOut, orbit: s.moves?.orbit }[hook && o.move === "push-in" ? "orbit" : o.move];
  const share = cameraMove ? clearShare(THREE, [group, far], camera, cameraMove) : 0;
  const cameraAt = (u) => { const c = cameraMove(camera, u); return { ...c, pos: c.pos.map((v, i) => mix(camera.pos[i], v, share)) }; };
  out.animate = (u) => {
    const act = ease((u - from) / (to - from)), k = hook ? 0.3 * ease(u / hook) + 0.7 * act : act;
    for (const [name, spec] of Object.entries(o.objects ?? {})) for (const [move, [a, b]] of Object.entries(spec.state ?? {})) {
      made[name].set(move, spec.runs?.includes(move) ? spinTurns(a, b) * (a * u + ((b - a) * u * u) / 2) : mix(a, b, k));
    }
    for (const { flow, amount: [a, b] } of flows) flow.set(u * 1.5, mix(a, b, k));
    if (typeof more === "function") more(u);
    return share ? { camera: cameraAt(u) } : undefined;
  };
  return out;
}
