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
//     hide: ["gate/bucket"],                parts that belong to other shots only, not drawn here (the app lists them from the storyboard)
//     side: "engine",                       the side of the wall to look from, for a place that has sides
//     headline: "", steps: [...],
//     labels: { "Arm": "gate/arm", "Here": { at: [x, y, z], dx: 150, dy: -120 } },   what each label points at
//     move: "push-in",                      the camera's own move: push-in, pull-out, orbit or none
//     extra(made, s) {},                    what else the shot needs: made = { place, objects: { gate: { group, parts, set, paths } } };
//                                           may return a function of u, called as the shot moves
//     still: true,                          for the stills: everything at its end, nothing moves. The app takes it out later
//   });
// An algorithm film's shots also have these, which the app writes and holds to the storyboard:
//     run: { way: "fast", from: 0, to: 3 }, which steps of the code that ran this shot shows ("plain" is the simple way; "both"
//                                           races two copies, whose labels point at "gate/plain" and "gate/fast")
//     hero: { mood: "calm" },               the boy stands by the thing, points at what the steps look at and cheers at the end
// Without still, every move goes from its start to its end around the storyboard's word, and holds from 0.85 on.
import { backdrop } from "./places.js";
import { raceAt, racePlaces, statesOf, stepAt } from "./algo.js";
import board from "./board.js";
import * as fx from "./effects.js";
import { worldPath } from "./paths.js";
import * as scale from "./scale.js";
import { judge, measure, partOf, repeatedCameras } from "./framing.js";
import { cast, cutAway, firstSolid, openCovers } from "./place-view.js";

/** The boy: loaded only by an algorithm film that shows him, so no other film waits for him. */
const boy = board.algo?.hero ? await import("./coder.js").then(async (m) => ({ ...m, ...(await m.loadCoder()) })) : null;

const FILL = { wide: [0.62, 0.36], medium: [0.72, 0.42], "close-up": [0.8, 0.48], macro: [0.84, 0.52], "cutaway-close": [0.82, 0.5] };
const RACE = [0.93, 0.38]; // two copies, with room over them for their counters
const MIDDLE = 0.47; // of the frame's height: between the headline and the captions
const UNDER = { middle: 0.52, h: 0.4 }; // a thing whose steps are counted stays under its counter
const COLORS = ["#ffb03a", "#4fc3f7", "#ff6b5e", "#8be36b", "#d59bff", "#ffffff"];
const HOLD = 0.85;

const minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;

/** The camera, looking from the side `dir` (from the thing towards the camera), whose frame these points fill: w of its width
 *  or h of its height, whichever comes first, round `middle` of its height. */
export function fitPose(points, dir, { fov = 30, aspect = 9 / 16, w = 0.8, h = 0.48, middle = MIDDLE } = {}) {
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
    oy += ((m.y0 + m.y1) / 2 - (1 - 2 * middle)) * d * t;
  }
  const look = mid.map((v, i) => v + x[i] * ox + y[i] * oy);
  return { pos: look.map((v, i) => v + z[i] * d), look };
}

/** When a shot's action runs (start and end, 0 to 1), its middle on the word: a fifth of the shot each side where there is room. */
export function actionSpan(word = 0.45) {
  const mid = Math.max(0.08, Math.min(HOLD - 0.08, word)), half = Math.min(0.2, mid, HOLD - mid);
  return [mid - half, mid + half];
}

/** When a shot's steps run: from its start (at once in the film's first shot) until the word, where the last one lands. */
const runSpan = (id, word) => [Object.keys(board.shots ?? {})[0] === id ? 0 : 0.05, Math.max(0.3, Math.min(HOLD, word ?? 0.75))];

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
/** A storyboard's side, as a turn round and above the thing's front. */
// The reference reels never look flat on: every side is taken a little round the corner and from above.
const FROM = { front: [0.45, 0.35], left: [-1.1, 0.35], right: [1.1, 0.35], top: [0.45, 1.1] };
const NEAR = new Set(["close-up", "macro", "cutaway-close"]);
/** The camera of the shot before, for each film's kit: two shots in a row never look the same. */
const before = new WeakMap();

/** What the storyboard says of this shot, with what its own file hides. */
const planOf = (o) => { const plan = board.shots?.[o.id]; return plan && o.hide ? { ...plan, hide: o.hide } : (plan ?? null); };

/** Tries the sides in turn and keeps the one whose picture the app's own framing check finds least wrong with, the least turned
 *  of equals. A near shot starts from the front of the first object (an object opens to its front), any other from the place's
 *  own camera. */
function findCamera(s, o, { focus, objects, start }) {
  const { f, group, far } = s, { THREE } = f;
  if (!pointsOf(THREE, focus).length) return start;
  const nears = [], cuts = [];
  for (const root of [group, far]) root.traverse((x) => { if (x.userData?.near) nears.push(x); if (x.userData?.section) cuts.push(x.userData.section); });
  const [w, h] = o.run?.way === "both" ? RACE : (FILL[o.framing] ?? FILL.medium), last = o.holds ? undefined : before.get(f);
  const counted = o.run && o.run.way !== "both";
  const own = minus(start.pos, start.look);
  // The side is that of the thing the shot is about (framing.js measures it the same way).
  const plan = planOf(o), about = (plan?.on && objects.find((x) => x.name === plan.on.split("/")[0])) ?? objects[0];
  const front = objects.length ? new THREE.Vector3(0, 0, 1).transformDirection((FROM[o.from] ? about : objects[0]).matrixWorld).toArray() : own;
  // A race is seen from the front and a little above, so neither copy hides the other.
  const first = o.run?.way === "both" ? turned(front, 0, 0.12) : FROM[o.from] ? turned(front, ...FROM[o.from]) : NEAR.has(o.framing) && objects.length ? turned(front, 0.2, 0.15) : own;
  let best = null;
  for (const [yaw, up] of TURNS) {
    const dir = turned(first, yaw, up);
    f.fit?.((board.scales?.shots?.[o.id] ?? 1) === 1 ? null : focus);
    // A cut faces the camera, so what it leaves is known only once it is aimed.
    const mid = new THREE.Box3().setFromObject(focus[0]), size = mid.getSize(new THREE.Vector3()).length() || 1, c = mid.getCenter(new THREE.Vector3()).toArray();
    for (const cut of cuts) cut.aim(c.map((v, i) => v + unit(dir)[i] * size * 3));
    const points = pointsOf(THREE, focus);
    if (!points.length) continue;
    const pose = fitPose(points, dir, { fov: f.camera.fov, aspect: f.camera.aspect, w, h: counted ? Math.min(h, UNDER.h) : h, ...(counted && { middle: UNDER.middle }) });
    aim(f, pose);
    for (const cut of cuts) cut.aim(pose.pos);
    const blocked = nears.length ? openCovers(THREE, f.camera, nears, focus).blocked.length : 0;
    const m = measure(THREE, f.camera, [group, far], focus, [], objects, far, [], plan);
    const same = last ? repeatedCameras([last, { id: o.id, camera: pose, place: o.place }]).length : 0;
    // What a viewer cannot see counts most; then each thing the check would say; then how far the camera turned away.
    // Steps are followed from the front: there, going to one side comes long before looking down.
    const cost = judge(o.id, m, o.framing).length + blocked + 1.5 * same + 3 * (1 - (m?.seen ?? 0)) + 0.6 * Math.abs(yaw) + (o.run ? 2 : 0.6) * Math.abs(up);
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
export function placeTags(marks, { steps = false, keep = [] } = {}) {
  const top = 0.2 * 1920, bottom = (steps ? 0.655 : 0.77) * 1920, done = [...keep];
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

/** The counter's place (its middle and size), in pixels of a 1080 by 1920 frame: right, under the headline. */
const COUNTER = { x: 885, y: 486, w: 310, h: 190 };

/** The steps this shot runs: the thing that acts as it is after each one, and what was counted by then. A race has a second copy. */
function running(s, o, made, objects, at) {
  const { f, group } = s, { THREE } = f, { algo } = board, both = o.run.way === "both";
  if (!algo) throw new Error(`Shot ${o.id} runs steps, but this film has no run.`);
  const [name, thing] = Object.entries(made).find(([, w]) => typeof w.step === "function") ?? [];
  if (!thing) throw new Error(`Shot ${o.id} runs steps, but none of its objects has step(a, b, k): the object that acts returns it.`);
  const span = runSpan(o.id, s.wordU?.(o.id));
  /** The world point of what step i looks at, as the thing stands just before it. */
  const spotIn = (t, i) => {
    const id = t.states[i]?.look.values().next().value;
    if (id === undefined || typeof t.w.spot !== "function") return null;
    t.w.step(t.states[i - 1], t.states[i], 0);
    t.w.group.updateMatrixWorld(true);
    const p = t.w.spot(id);
    return p ? [p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]] : null;
  };
  const raceEnd = ([plain, fast]) => span[0] + ((span[1] - span[0]) * fast.n) / Math.max(fast.n, plain.n);
  const track = (way, w) => ({ w, states: statesOf(algo.start, algo[way]), n: algo[way].length, counter: null });
  const draw = (t, { i, k }) => {
    const a = t.states[Math.min(i, t.n)], b = t.states[Math.min(i + 1, t.n)];
    t.w.step(a, b, k);
    t.counter?.set(k >= 0.5 ? b.count : a.count);
  };
  if (!both) {
    const t = track(o.run.way, thing), to = Math.min(o.run.to, t.n), from = Math.min(o.run.from, to);
    draw(t, { i: from, k: 0 });
    return { name, states: t.states, from, to, span, spot: (i) => spotIn(t, i), count: () => { if (t.states[to].count) t.counter = f.counter(algo.unit, {}); }, show: (u) => draw(t, stepAt(u, { from, to, span })) };
  }
  const spec = o.objects[name], twin = spec.make(f, group, algo.start), g = twin.group;
  g.name = `${name}-plain`;
  g.position.copy(thing.group.position);
  g.quaternion.copy(thing.group.quaternion);
  g.scale.copy(thing.group.scale);
  const tracks = [track("plain", twin), track("fast", thing)];
  for (const t of tracks) draw(t, { i: 0, k: 0 });
  const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).toArray();
  racePlaces(size).forEach((by, i) => { const p = tracks[i].w.group.position; p.set(p.x + by[0], p.y + by[1], p.z + by[2]); });
  objects.splice(objects.indexOf(thing.group), 1, g, thing.group);
  const copies = { plain: g, fast: thing.group };
  return {
    name, copies, states: tracks[1].states, from: 0, to: tracks[1].n, span: [span[0], raceEnd(tracks)], spot: (i) => spotIn(tracks[1], i),
    // The boy follows the fast one, and is glad when it is there, while the other goes on.
    hero: [span[0], span[0] + (raceEnd(tracks) - span[0]) * Math.min(1, tracks[1].n / Math.max(1, tracks[0].n))],
    others: () => tracks[0].states.map((_, i) => spotIn(tracks[0], i)),
    // Each counter stands over its own copy, with the name the storyboard gives that way.
    count: (_f, labels = {}) => {
      const spots = tracks.map((t) => {
        const p = pointsOf(THREE, [t.w.group]).map((q) => new THREE.Vector3(...q).project(f.camera));
        const xs = p.map((q) => ((q.x + 1) / 2) * 1080), top = Math.min(...p.map((q) => ((1 - q.y) / 2) * 1920));
        return [(Math.min(...xs) + Math.max(...xs)) / 2, top - COUNTER.h / 2 - 16];
      });
      // One behind the other: their middles are the same, so the counters stand on the two sides.
      if (Math.abs(spots[0][0] - spots[1][0]) < COUNTER.w + 20) { spots[0][0] = 195; spots[1][0] = 885; }
      tracks.forEach((t, i) => {
        const way = i ? "fast" : "plain", said = Object.entries(labels).find(([, to]) => to === `${name}/${way}`)?.[0];
        const [x, y] = spots[i];
        t.counter = f.counter(algo.unit, { name: said, at: [Math.max(195, Math.min(885, x)), Math.max(COUNTER.y, Math.min(1300, y))].map(Math.round) });
      });
    },
    show: (u) => { const r = raceAt(u, { fast: tracks[1].n, plain: tracks[0].n, span }); draw(tracks[0], r.plain); draw(tracks[1], r.fast); },
  };
}

/** The boy of an algorithm film, by the thing: he points at what each step looks at, and cheers only when the trick has worked. */
function standing(s, o, { steps, objects, floor }) {
  const { f, group } = s, { THREE } = f, seconds = s.seconds?.(o.id) ?? 4;
  const states = steps?.states ?? statesOf(board.algo.start, board.algo.fast), last = states.length - 1;
  const run = steps ?? { from: last, to: last, span: [0, 1], spot: () => null };
  const spots = new Map(Array.from({ length: run.to - run.from }, (_, i) => [run.from + i + 1, run.spot(run.from + i + 1)]).filter(([, p]) => p));
  // Never before what is found either, nor before what the other copy of a race looks at.
  const clear = [...spots.values(), ...(steps?.others?.() ?? []), ...(spots.size || !steps ? [] : [run.spot(run.to)])].filter(Boolean), happy = o.hero.mood === "happy";
  steps?.show(0);
  const b = new THREE.Box3();
  for (const x of objects) b.expandByObject(x);
  if (b.isEmpty()) b.set(new THREE.Vector3(0, floor, 0), new THREE.Vector3(0, floor + 1, 0));
  const box = { min: [b.min.x, floor, b.min.z], max: b.max.toArray() };
  const me = boy.makeCoder(group);
  me.root.userData.kitLayer = true;
  let keys = [];
  return {
    root: me.root,
    stand(camera) {
      const { at, turn, side } = boy.heroSpot(box, clear, camera, { fov: f.camera.fov, aspect: f.camera.aspect, race: Boolean(steps?.copies), ...(happy && { height: 1.85, tall: 0.85 }) });
      me.place({ at, turn, arm: side > 0 ? "L" : "R" });
      const eye = camera.pos;
      keys = boy.heroKeys(states, { ...run, span: run.hero ?? run.span, dur: seconds, mood: o.hero.mood ?? "calm", turn, side, eye }, (i) => spots.get(i) ?? null);
      me.play(keys, 0);
    },
    inView(camera) {
      aim(f, camera);
      const h = new THREE.Vector3(), [x, y, z] = me.root.position.toArray();
      const arms = o.hero.mood === "happy" ? 0.55 : 0.3, top = o.hero.mood === "happy" ? 1.85 : 1.62; // he cheers with both arms up
      return [[-0.3, 0], [0.3, 0], [-arms, top], [arms, top]].every(([dx, dy]) => { h.set(x + dx, y + dy, z).project(f.camera); return Math.abs(h.x) < 0.97 && h.y > -0.8 && h.y < 0.75; });
    },
    show: (u) => me.play(keys, u * seconds),
  };
}

export function shot(s, given) {
  const run = board.algo?.runs?.[given.id], o = run && !given.card ? { ...given, run } : given;
  const { f, group, far, look = {} } = s, { THREE } = f;
  const at = board.scales?.shots?.[o.id] ?? 1, inPlace = o.place ? at / (board.scales?.places?.[o.place] ?? 1) : 1;
  const place = o.place && o.place !== "plain" ? backdrop(o.place, far, { at: [0, 0, 0], size: inPlace, near: group }) : null;
  const start = (o.side && place?.side ? place.side(o.side) : place?.camera) ?? { pos: [1.6, 1.4, 4], look: [0, 0.5, 0] };
  if (o.card) return { card: o.card.layout === "code" ? { ...o.card, ...board.algo?.code } : o.card, camera: o.camera ?? start };

  // The objects, each at its shot's size, where its real place is.
  const made = {}, objects = [];
  for (const [name, spec] of Object.entries(o.objects ?? {})) {
    const w = (made[name] = board.algo ? spec.make(f, group, board.algo.start) : spec.make(f, group));
    w.group.name = name;
    for (const [part, thing] of Object.entries(w.parts ?? {})) if (thing?.isObject3D) { thing.userData.part = part; if (!thing.name) thing.name = part; }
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
  // Again after each move: an object's own set() may show its parts.
  const stranger = (o.hide ?? board.shots?.[o.id]?.hide ?? []).map((name) => partOf(objects, name)).filter(Boolean);
  const conceal = () => { for (const thing of stranger) { thing.visible = false; thing.userData.away = true; } };
  conceal();
  const steps = o.run ? running(s, o, made, objects, at) : null;
  const thingOf = (name) => {
    const [owner, part] = name.split("/");
    if (steps?.copies?.[part] && owner === steps.name) return steps.copies[part];
    if (made[owner]) return part ? made[owner].parts?.[part] : made[owner].group;
    return owner === o.place && part ? place?.near?.getObjectByName(part) : null;
  };
  // A race is about both copies, whichever part of the thing the storyboard names.
  const named = (o.focus ?? []).flatMap((n) => (steps?.copies && n.split("/")[0] === steps.name ? Object.values(steps.copies) : [thingOf(n)])).filter((x) => x?.isObject3D);
  const focus = named.length ? named : objects.length ? objects : place?.near ? [place.near] : [];

  const real = o.objects && Math.max(...Object.keys(o.objects).map((n) => board.scales?.real?.[n] ?? 0));
  if (at !== 1 && real && (real < 1e-3 || real > 100)) {
    const b = new THREE.Box3().setFromObject(objects[0]);
    scale.sizeCue(f, group, { real, scale: at, at: [b.min.x, b.min.y, b.max.z], kind: "bar" });
  }
  const gauge = f.gauge;
  if (steps) f.gauge = () => { throw new Error(`Shot ${o.id} has a counter (run), so it has no gauge.`); };
  let more;
  try { more = o.extra?.({ place, objects: made }, s); } finally { if (steps) f.gauge = gauge; }
  if (typeof more === "function") more(HOLD);

  // A shot of the place alone has the place's own camera.
  const find = (on) => (named.length || objects.length ? findCamera(s, o, { focus: on, objects, start }) : start);
  let camera = o.camera ?? find(focus);
  const hero = boy && o.hero && at === 1 ? standing(s, o, { steps, objects, floor: place?.floor ?? 0 }) : null;
  if (hero) {
    hero.stand(camera);
    // He is part of the picture: where he is not whole in it, the camera takes him in too, and he takes his place in that view.
    if (!o.camera && !hero.inView(camera)) { camera = find([...focus, hero.root]); hero.stand(camera); }
  }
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
  const taken = [], marks = Object.entries(o.labels ?? {}).filter(([, to]) => !steps?.copies?.[String(to).split("/")[1]]).map(([text, to], i) => {
    const own = typeof to === "string" ? { on: to } : (to ?? {}), thing = own.on ? thingOf(own.on) : null;
    const point = own.at ? new THREE.Vector3(...own.at) : seenPoint(THREE, f.camera, [group], thing?.isObject3D ? thing : (focus[i] ?? focus[0] ?? group), taken);
    taken.push(point);
    const p = point.clone().project(f.camera);
    return { text, point, own, x: ((p.x + 1) / 2) * 1080, y: ((1 - p.y) / 2) * 1920 };
  });
  placeTags(marks, { steps: !!o.steps, keep: steps && !steps.copies ? [COUNTER] : [] }).forEach((tag, i) => {
    const { text, point, own, x, y } = marks[i];
    f.label(text, point, { dx: own.dx ?? Math.round(tag.x - x), dy: own.dy ?? Math.round(tag.y - y) });
  });
  steps?.count(f, o.labels);

  const out = { camera, headline: o.headline ?? "", framing: o.framing, ...(o.hide && { hide: o.hide }), ...(o.holds && { holds: true }), focus, objects, ...(o.steps && { steps: o.steps }), ...(steps && { run: true }) };
  steps?.show(o.still ? 1 : 0);
  hero?.show(o.still ? 0.9 : 0);
  if (o.still) return out;

  const [from, to] = actionSpan(s.wordU?.(o.id) ?? undefined);
  // The film's opening failure starts at once and has its worst on the word (stage.js hookU).
  const hook = s.hookU?.(o.id) ?? null;
  // A push-in starts 1.4 times further away: on the film's first shot that hides what must stop the swipe, so the camera goes round it.
  const cameraMove = steps?.copies ? undefined : { "push-in": s.moves?.pushIn, "pull-out": s.moves?.pullOut, orbit: s.moves?.orbit }[hook && o.move === "push-in" ? "orbit" : o.move];
  const share = cameraMove ? clearShare(THREE, [group, far], camera, cameraMove) : 0;
  const cameraAt = (u) => { const c = cameraMove(camera, u); return { ...c, pos: c.pos.map((v, i) => mix(camera.pos[i], v, share)) }; };
  out.animate = (u) => {
    const act = ease((u - from) / (to - from)), k = hook ? 0.3 * ease(u / hook) + 0.7 * act : act;
    for (const [name, spec] of Object.entries(o.objects ?? {})) for (const [move, [a, b]] of Object.entries(spec.state ?? {})) {
      made[name].set(move, spec.runs?.includes(move) ? spinTurns(a, b) * (a * u + ((b - a) * u * u) / 2) : mix(a, b, k));
    }
    conceal();
    for (const { flow, amount: [a, b] } of flows) flow.set(u * 1.5, mix(a, b, k));
    steps?.show(u);
    hero?.show(u);
    if (typeof more === "function") more(u);
    return share ? { camera: cameraAt(u) } : undefined;
  };
  return out;
}
