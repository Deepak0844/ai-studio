// One file per shot, one stage: only the current shot's things are on screen.
//   const render = stage(f, [{ id: "s01", line: "n01", place: s01.place }, ...], starts, DUR);
// place(s) builds the shot with s = { f, group, far, parts, look, moves, wordU, hookU } and returns
// { camera: { pos, look }, headline: "", focus: [the objects the shot is about], objects: [groups
// that must rest on something], animate(u) {} }. animate is optional; it may return { camera, headline }.
// A card shot also returns card: { layout, items }, a shot with steps returns steps: [...]: app/cards.js draws both.
// What a storyboard process carries is drawn with fx.along (app/effects.js); app/flow-check.js checks it at each shot's end
// pose and at each cut, against app/board.js.
import * as moves from "./moves.js";
import { shotAt, shotSpan, zoomPose } from "./layout.js";
import { addedBy, cutJumps, fastTurn, handDrawn, inView, judge, judgeHand, judgeMoving, measure, partOf, repeatedCameras, unseenChange } from "./framing.js";
import { createCards } from "./cards.js";
import { openCovers } from "./place-view.js";
import board from "./board.js";
import config from "./render-config.js";
import { cueFaults, measureScale, shownFaults, sizeStatus } from "./scale-check.js";
import { actionTime, cutFlows, flowDirection, flowEnds, flowInFrame, flowStatus, flowsIn, HOOK_BY, hookFaults, measureFlow, meshesNamed, wordChecks, wordTime } from "./flow-check.js";

// The place a shot stands in, as places.js backdrop() marked it; none for a shot that builds its own.
const placeOf = (b) => b.things.flatMap((o) => o.children ?? []).find((c) => c.userData?.place)?.userData.place;

/** How long the last frame of a shot fades out over the next (seconds), and how far the camera creeps in over a shot. */
const FADE = 0.3, DRIFT = 0.08;
/** Where the last shot of a looping film starts back to the first picture: past its still, whose time is rounded to hundredths. */
const LOOP_AT = 0.91;
const ease = (x) => x * x * (3 - 2 * x);
// A slow push that never stops and is exactly the given pose at the still (u = 0.9): the picture is never frozen before a cut.
const drift = (cam, u) => ({ pos: cam.pos.map((v, i) => cam.look[i] + (v - cam.look[i]) * (1 + DRIFT * (0.9 - u))), look: cam.look });

/** What a piece is built of, so a piece a shot added (arrows) is never compared with another shot's (a washer) in its place. */
const build = (o) => `${o.type}${o.geometry?.attributes?.position?.count ?? ""}(${o.children.map(build).join(",")})`;
/** Each mesh of an object, in the object's own frame, keyed by its place in the object's tree (framing.js cutJumps).
 * shortcut: a part whose geometry is rebuilt with another vertex count is not compared; key by part name if that misses jumps. */
export function snapshot(THREE, group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), all = new THREE.Box3(), parts = {};
  const walk = (o, key, on, label) => o.children.forEach((c, i) => {
    if (c.userData?.effect || c.userData?.away) return; // away: hidden here as another shot's (shot.js hide), which is no jump
    const k = key ? `${key}/${i}` : `/${i}:${build(c)}`, shown = on && c.visible, named = c.name || label;
    if (c.isMesh && c.geometry) {
      if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
      const b = c.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, c.matrixWorld));
      const s = b.isEmpty() ? [0, 0, 0] : b.getSize(new THREE.Vector3()).toArray();
      const live = shown && Math.max(...s) > 1e-4;
      parts[k] = { c: b.isEmpty() ? [0, 0, 0] : b.getCenter(new THREE.Vector3()).toArray(), s, on: live, label: named };
      if (live) all.union(b);
    }
    walk(c, k, shown, named);
  });
  walk(group, "", true, "");
  return { parts, size: all.isEmpty() ? 0 : Math.max(...all.getSize(new THREE.Vector3()).toArray()) };
}

// A place seen from both faces of a wall (index.json "sides"): when a part of the place that never opens is in the way, say which sides there are.
const sidesOf = (shot) => {
  const names = [...new Set(shot.nears.flatMap((n) => Object.keys(n.userData.sides ?? {})))];
  return names.length ? `; the place has sides (${names.join(", ")}): place.side(name) is the camera of the side your subject is on` : "";
};

// What of the place stands in the way of a shot's camera and does not open: a mount holds the subject, a context part sets the scene.
const blockedSay = (id, shot) => {
  const roleOf = (name) => shot.nears.map((n) => n.userData.roles?.[name]).find(Boolean);
  const mounts = shot.blocked.filter((n) => roleOf(n) === "mount"), rest = shot.blocked.filter((n) => roleOf(n) !== "mount");
  const out = [];
  if (mounts.length) out.push(`SHOT ${id}: ${mounts.join(", ")} of the place ${mounts.length > 1 ? "hold" : "holds"} the subject and ${mounts.length > 1 ? "stand" : "stands"} in front of it from this camera: turn the camera, never hide or cut what holds it${sidesOf(shot)}`);
  if (rest.length) out.push(`SHOT ${id}: ${rest.join(", ")} of the place ${rest.length > 1 ? "stand" : "stands"} in front of the subject from this camera and never ${rest.length > 1 ? "open" : "opens"}: turn the camera, never hide or cut ${rest.length > 1 ? "them" : "it"}${sidesOf(shot)}`);
  return out;
};

/** Runs build and notes in hand each mesh a shot's own code adds (framing.js addedBy): the first add of a mesh says who made it.
 *  three's own add is put back after, even when build throws. */
const handMade = (THREE, hand, build) => {
  const proto = THREE.Object3D?.prototype, add = proto?.add, limit = Error.stackTraceLimit;
  if (!add) return build();
  const seen = new WeakSet();
  proto.add = function (...objs) {
    const fresh = objs.filter((o) => o?.isMesh && !seen.has(o));
    if (fresh.length) {
      const by = addedBy(new Error().stack);
      for (const o of fresh) { seen.add(o); if (by && by !== "object" && by !== "place") hand.set(o, by); }
    }
    return add.apply(this, objs);
  };
  Error.stackTraceLimit = 40;
  try { return build(); } finally { proto.add = add; Error.stackTraceLimit = limit; }
};

export function stage(f, shots, starts, dur, parts = {}, look = {}, makeCards = createCards) {
  /** How far through its shot (0 to 1) the voice says the storyboard's word for it; null without a word or a real voice. */
  const wordU = (id) => {
    const i = shots.findIndex((x) => x.id === id), { line, word } = board.shots?.[id] ?? {};
    const said = i >= 0 && word ? wordTime(board.words, line, word, starts[line] ?? 0) : null;
    if (said === null) return null;
    const { from, each } = shotSpan(shots, starts, dur, i);
    return Math.max(0, Math.min(1, (said - from) / each));
  };
  /** How far through its shot the trouble must be seen, where the film opens on its failure; null for every other shot. */
  const hookU = (id) => {
    const i = shots.findIndex((x) => x.id === id);
    return i >= 0 && board.shots?.[id]?.hook ? Math.min(1, HOOK_BY / shotSpan(shots, starts, dur, i).each) : null;
  };
  /** How long a shot lasts. */
  const seconds = (id) => shotSpan(shots, starts, dur, shots.findIndex((x) => x.id === id)).each;
  const built = shots.map((shot) => {
    const group = new f.THREE.Group(), far = new f.THREE.Group();
    f.scene.add(group);
    f.far.add(far);
    // Whatever place() adds is this shot's, wherever it put it: most helpers add to the scene unless told otherwise.
    const before = [f.scene.children.length, f.far.children.length, f.words.length, f.labels.length];
    const hand = new Map(), said = handMade(f.THREE, hand, () => shot.place({ f, group, far, parts, look, moves, wordU, hookU, seconds }));
    const things = [group, far, ...f.scene.children.slice(before[0]), ...f.far.children.slice(before[1])];
    // The front parts of the ready places this shot stands in: their covers open for its camera (app/place-view.js).
    const nears = [];
    // Housings cut open with machine.section: each is aimed at this shot's camera.
    const sections = [];
    for (const t of things) t.traverse?.((o) => { if (o.userData?.near) nears.push(o); if (o.userData?.section) sections.push(o.userData.section); });
    return { ...said, things, nears, sections, hand, words: f.words.slice(before[2]), labels: f.labels.slice(before[3]) };
  });
  // k: how far the shot's words have faded in.
  const show = (el, on, k = 1) => { el.style.display = on ? "" : "none"; el.style.opacity = on && k < 1 ? String(k) : ""; };
  const only = (index, k = 1) => built.forEach((b, i) => {
    for (const o of b.things) o.visible = i === index;
    for (const el of b.words) show(el, i === index, k);
    for (const l of b.labels) for (const el of [l.el, l.line, l.dot]) show(el, i === index, k);
  });
  /** The centre of the part a shot pushes into (board into), or null when it is not drawn. */
  const intoOf = (i) => {
    const into = board.shots?.[shots[i].id]?.into, meshes = into && f.THREE.Box3 ? meshesNamed(built[i].things, into) : [];
    if (!meshes.length) return null;
    const box = new f.THREE.Box3();
    for (const m of meshes) box.expandByObject(m, true);
    return box.getCenter(new f.THREE.Vector3()).toArray();
  };
  /** A zoom between sizes: the shot pushes into its into part after its still, and the shot inside it starts wide. */
  const zoom = (i, u, cam) => built[i].card ? cam : zoomPose(cam, u, { into: u > 0.9 ? intoOf(i) : null, wide: i > 0 && !built[i - 1].card && !!board.shots?.[shots[i - 1].id]?.into });
  /** The shot's things as they are at u, and its camera (cards keep theirs: the scene behind a card is blurred). */
  const pose = (i, u) => {
    const moved = built[i].animate?.(u);
    const camera = built[i].card ? (moved?.camera ?? built[i].camera) : zoom(i, u, drift(moved?.camera ?? built[i].camera, u));
    // A shot built at another scale than life (a grain of dust at 100000×) gets lights and a camera fitted to its subject; a
    // life-size shot keeps the kit's own (f.fit(null)).
    if (f.fit) f.fit(built[i].card || (board.scales?.shots?.[shots[i].id] ?? 1) === 1 ? null : (built[i].focus?.length ? built[i].focus : built[i].objects ?? []));
    f.camera.position.set(...camera.pos);
    f.camera.lookAt(...camera.look);
    for (const cut of built[i].sections) cut.aim(camera.pos);
    // A place's cover in the way of this view opens; a part that holds the subject never does, and is reported.
    if (f.THREE.Raycaster && built[i].nears.length) built[i].blocked = openCovers(f.THREE, f.camera, built[i].nears, built[i].focus?.length ? built[i].focus : built[i].objects ?? []).blocked;
    return moved;
  };
  /** The middle and largest side of what a shot is about (or of its one part, as the storyboard names it), or null. */
  const aboutOf = (i, on) => {
    const box = new f.THREE.Box3(), part = on && partOf(built[i].objects ?? [], on);
    if (part) box.expandByObject(part, true);
    else for (const o of built[i].focus?.length ? built[i].focus : built[i].objects ?? []) if (o?.isObject3D) box.expandByObject(o, true);
    return box.isEmpty() ? null : { at: box.getCenter(new f.THREE.Vector3()), size: Math.max(...box.getSize(new f.THREE.Vector3()).toArray()) };
  };
  /** A film that loops (board loop, on its last shot): after the still the camera goes to where the first frame has it, so the
   *  replay reads on. Only where both shots have their subject on the same spot at the same scale; else the camera stays.
   *  True while it is on its way. */
  const loopBack = (i, u) => {
    if (!board.shots?.[shots[i].id]?.loop || u <= LOOP_AT || !f.THREE.Box3 || built[i].card || built[0].card) return false;
    if ((board.scales?.shots?.[shots[i].id] ?? 1) !== (board.scales?.shots?.[shots[0].id] ?? 1)) return false;
    const ons = [i, 0].map((n) => board.shots[shots[n].id]?.on), on = ons[0] === ons[1] ? ons[0] : undefined;
    const here = aboutOf(i, on);
    const moved = built[0].animate?.(0), there = aboutOf(0, on);
    if (!here || !there || here.at.distanceTo(there.at) > 0.5 * there.size) return false;
    const to = zoom(0, 0, drift(moved?.camera ?? built[0].camera, 0)), from = zoom(i, u, drift(built[i].animate?.(u)?.camera ?? built[i].camera, u));
    const k = ease(Math.min(1, (u - LOOP_AT) / 0.08)), mix = (a, b) => a.map((v, n) => v + (b[n] - v) * k);
    const pos = mix(from.pos, to.pos);
    f.camera.position.set(...pos);
    f.camera.lookAt(...mix(from.look, to.look));
    for (const cut of built[i].sections) cut.aim(pos);
    if (f.THREE.Raycaster && built[i].nears.length) openCovers(f.THREE, f.camera, built[i].nears, built[i].focus?.length ? built[i].focus : built[i].objects ?? []);
    return true;
  };
  const cards = built.some((b) => b.card || b.steps) ? makeCards(f, look) : null;
  const checked = new Set();
  let compared = false, cutsChecked = false;
  // The flow checks (app/flow-check.js): how many flows and cuts were measured and how many faults, said after each measure
  // as one CHECKED line (the app keeps the last).
  const flows = { found: 0, measured: 0 };
  const way = (process) => board.processes?.find((p) => p.name === process)?.through ?? [];
  const sayFlows = (faults, measured) => {
    for (const fault of faults) console.error(`SHOT ${fault}`);
    flows.found += faults.length;
    flows.measured += measured;
    const status = flowStatus(flows.found, flows.measured);
    console.error(`CHECKED flows: ${status}${status === "skipped" ? " (no shot draws a process with fx.along)" : ""}`);
  };
  /** The flows of shot i as they are now, each with its process's way, measured from the camera. */
  const checkFlows = (i) => {
    const now = built[i], id = shots[i].id, list = flowsIn(now.things);
    if (!f.THREE.Box3 || !list.length) return sayFlows([], 0);
    const focus = new f.THREE.Box3();
    for (const o of now.focus?.length ? now.focus : now.objects ?? []) if (o?.isObject3D) focus.expandByObject(o, true);
    const reach = 0.03 * (focus.isEmpty() ? 1 : Math.max(...focus.getSize(new f.THREE.Vector3()).toArray()));
    const next = shots[i + 1] && board.shots?.[shots[i + 1].id], here = board.shots?.[id];
    const nextElsewhere = !!next && (next.place ?? "") !== (here?.place ?? "");
    const faults = list.flatMap((record) => {
      const flow = { ...record, through: way(record.process) };
      const m = measureFlow(f.THREE, f.camera, now.things, flow, { reach, nextElsewhere });
      // A process the storyboard does not name has no way to check its ends or direction against: only its framing is.
      return [...(flow.through.length ? [...flowEnds(id, flow, m.ends), ...flowDirection(id, flow, m.direction)] : []), ...flowInFrame(id, flow, m.frame)];
    });
    sayFlows(faults, list.length);
  };
  // The size checks (app/scale-check.js), only where a shot or its objects are built at another scale than life: each
  // storyboard object at its real size, and a cue beside a subject under 1 mm or over 100 m.
  const sizes = { found: 0, measured: 0 };
  const checkSizes = (i) => {
    const id = shots[i].id, m = f.THREE.Box3 ? measureScale(f.THREE, built[i].things, board.scales, id) : null;
    const faults = [];
    if (m?.scaled && m.objects.length) {
      const here = board.scales?.shots?.[id] ?? 1;
      const subject = m.objects.find((o) => (board.scales?.objects?.[o.name] ?? 1) === here) ?? m.objects[0];
      faults.push(...shownFaults(id, m.objects), ...cueFaults(id, { real: subject.real, cue: m.cue, person: m.person }));
      sizes.measured += m.objects.length;
    }
    for (const fault of faults) console.error(`SHOT ${fault}`);
    sizes.found += faults.length;
    const status = sizeStatus(sizes.found, sizes.measured);
    console.error(`CHECKED size: ${status}${status === "skipped" ? " (every shot is life size)" : ""}`);
  };
  // A shot that pushes into a part (board into): the part is in the picture at its still, so the push has somewhere to go.
  const checkInto = (i) => {
    const into = board.shots?.[shots[i].id]?.into;
    if (!into || !f.THREE.Box3) return;
    const at = intoOf(i), v = new f.THREE.Vector3();
    f.camera.updateMatrixWorld(true);
    const seen = at && (v.set(...at).project(f.camera), Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1);
    if (!seen) console.error(`SHOT ${shots[i].id}: the shot pushes into ${into} at its end, but ${into} cannot be seen there: frame it`);
  };
  // The headline is the kit's own, not one of the shot's words: a label over it was never found (car wash film e82b4cb3).
  const wordsOf = (b) => [...f.words.filter((w) => w?.dataset?.headline === "1"), ...b.words];
  // A moving shot all the way through, at 48 steps: how fast its camera turns, and whether the parts it changes (board changes)
  // are seen as they change. It leaves the shot posed elsewhere: the caller poses it again.
  const checkMove = (i, seconds) => {
    const { id } = shots[i], b = built[i], STEPS = 48, dirs = [], v = () => new f.THREE.Vector3();
    const parts = (board.shots?.[id]?.changes ?? []).map(({ part, on }) => ({ name: part, thing: partOf(b.objects ?? [], part), owner: (on && partOf(b.objects ?? [], on)) || partOf(b.objects ?? [], part.split("/")[0]), at: [] })).filter((p) => p.thing);
    /** Where a part's pieces stand on what holds it: a mirror on a car that only drives changes nothing. */
    const stands = ({ thing, owner }) => {
      for (const o of [owner, thing]) o.updateWorldMatrix(true, true);
      const inv = owner.matrixWorld.clone().invert(), out = [];
      thing.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const { min, max } = o.geometry.boundingBox, m = inv.clone().multiply(o.matrixWorld);
        for (const p of [min, max]) out.push(p.clone().applyMatrix4(m));
      });
      return out;
    };
    const gap = (a, c) => a.reduce((sum, p, n) => sum + (c[n] ? p.distanceTo(c[n]) : 0), 0);
    for (let k = 0; k <= STEPS; k++) {
      pose(i, k / STEPS);
      f.camera.updateMatrixWorld(true);
      dirs.push(f.camera.getWorldDirection(v()).toArray());
      for (const p of parts) p.at.push(stands(p));
    }
    const faults = board.shots?.[id]?.loop ? [] : fastTurn(id, dirs, seconds); // a loop goes back to the first picture on purpose
    for (const p of parts) {
      const steps = p.at.slice(1).map((now, k) => gap(p.at[k], now)), most = Math.max(...steps);
      if (!(most > 1e-4)) continue; // it changes by colour or not at all: nothing to measure
      const views = new Map(), view = (n) => { if (!views.has(n)) { pose(i, n / STEPS); views.set(n, inView(f.THREE, f.camera, b.things, p.thing, f.far)); } return views.get(n); };
      // Each step counts by how much of the change it holds; one where the part is not drawn yet, or no more, says nothing.
      const shares = steps.flatMap((much, k) => { if (much < 0.02 * most) return []; const two = [view(k), view(k + 1)]; return two.includes(null) ? [] : [{ much, seen: (two[0] + two[1]) / 2 }]; }); // a fast thing may be behind a floor at one end
      const all = shares.reduce((sum, x) => sum + x.much, 0);
      if (all) faults.push(...unseenChange(id, { name: p.name, at: (steps.indexOf(most) + 0.5) / STEPS, seen: shares.reduce((sum, x) => sum + x.much * x.seen, 0) / all }));
    }
    for (const fault of faults) console.error(`SHOT ${fault}`);
  };
  // The same object at the end of one moving shot and the start of the next: measured once, before anything is drawn.
  const checkCuts = () => {
    if (cutsChecked || !f.THREE.Box3) return;
    cutsChecked = true;
    const at = (i, u) => { built[i].animate?.(u); return Object.fromEntries((built[i].objects ?? []).filter((o) => o?.name && o.isObject3D).map((o) => [o.name, snapshot(f.THREE, o)])); };
    const cuts = [], amounts = [];
    // How much of each process a shot's fx.along flows carry right now.
    const carried = (i) => Object.fromEntries(flowsIn(built[i].things).map((r) => [r.process, r.amount]));
    for (let i = 1; i < built.length; i++) {
      if (built[i - 1].card || built[i].card || !built[i - 1].animate || !built[i].animate) continue; // stills only: nothing moves yet
      try {
        const end = at(i - 1, 1), ended = carried(i - 1), start = at(i, 0), started = carried(i);
        for (const name of Object.keys(end)) if (start[name]) cuts.push({ from: shots[i - 1].id, to: shots[i].id, name, end: end[name], start: start[name] });
        for (const process of Object.keys(ended)) if (process in started) amounts.push({ from: shots[i - 1].id, to: shots[i].id, process, end: ended[process], start: started[process], jump: !!board.shots?.[shots[i].id]?.jump });
      } catch { /* a shot that cannot be posed at its very start or end is not measured: the frames it does draw still are */ }
    }
    for (const fault of cutJumps(cuts)) console.error(`SHOT ${fault}`);
    sayFlows(cutFlows(amounts), amounts.length);
  };
  // Each moving shot's main action against the word the storyboard names for it, as the voice says it: measured once, at 24
  // steps, before anything is drawn. The action is the step where the shot's objects (and their parts) change most.
  let wordsChecked = false;
  const checkWords = () => {
    if (wordsChecked || !f.THREE.Box3) return;
    wordsChecked = true;
    const actions = [], v = new f.THREE.Vector3();
    const named = board.words && Object.values(board.shots ?? {}).some((s) => s.word);
    const stateAt = (b, u) => {
      b.animate(u);
      return (b.objects ?? []).filter((o) => o?.isObject3D).map((o) => ({ at: o.getWorldPosition(v).toArray(), ...snapshot(f.THREE, o) }));
    };
    const gap = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
    const change = (a, b) => a.reduce((sum, o, n) => sum + gap(o.at, b[n].at) + Object.entries(o.parts).reduce((t, [k, p]) => {
      const q = b[n].parts[k];
      return q ? t + gap(p.c, q.c) + gap(p.s, q.s) : t;
    }, 0), 0);
    if (named) for (let i = 0; i < built.length; i++) {
      const b = built[i];
      // Steps that ran land on the word by themselves (shot.js runSpan), and the biggest of them need not be the last.
      if (b.card || b.run || !b.animate || !board.shots?.[shots[i].id]?.word) continue;
      try {
        const steps = Array.from({ length: 25 }, (_, k) => stateAt(b, k / 24));
        const { from, each } = shotSpan(shots, starts, dur, i);
        actions.push({ id: shots[i].id, at: actionTime(steps.slice(1).map((st, k) => change(steps[k], st)), from, each), lineStart: starts[shots[i].line] ?? 0 });
      } catch { /* a shot that cannot be posed through its whole move is not measured */ }
    }
    for (let i = 0; i < built.length; i++) {
      const b = built[i], { id } = shots[i], by = hookU(id);
      if (by === null || b.card || !b.animate) continue;
      try {
        const [first, then, end] = [0, by, 1].map((u) => stateAt(b, u));
        const parts = first.flatMap((o, n) => Object.keys(o.parts).map((k) => {
          const [p, q, r] = [o, then[n], end[n]].map((x) => x.parts[k]);
          return p && q && r ? { early: gap(p.c, q.c) + gap(p.s, q.s), late: gap(q.c, r.c) + gap(q.s, r.s) } : { early: 0, late: 0 };
        }));
        for (const fault of hookFaults(id, parts, board.shots[id].word)) console.error(`SHOT ${fault}`);
      } catch { /* a shot that cannot be posed through its whole move is not measured */ }
    }
    const { faults, status } = wordChecks(board, actions);
    for (const fault of faults) console.error(`SHOT ${fault}`);
    console.error(`CHECKED word timing: ${status}`);
  };
  return (t) => {
    // The checks are off where nobody reads what they say (anything-renderer.ts): they take seconds in every opening.
    if (config.checks !== false) { checkCuts(); checkWords(); }
    const { index, u, since = 1, each = 1 } = shotAt(shots, starts, dur, t);
    // A short dissolve at each cut between 3D shots: the shot before, as it ended, fades out over this one.
    const fade = Math.min(FADE, each * 0.1);
    const mixing = !!f.snap && index > 0 && since < fade && !built[index].card && !built[index - 1].card;
    if (mixing) {
      only(index - 1);
      pose(index - 1, 1);
      f.draw();
      f.snap();
    }
    const k = mixing ? ease(since / fade) : 1;
    only(index, k);
    const now = built[index];
    const moved = pose(index, u);
    f.headline(moved?.headline ?? now.headline ?? "", k);
    const looping = loopBack(index, u);
    f.draw();
    f.fade?.(mixing ? 1 - k : 0);
    cards?.show(now.card, now.steps, u);
    if (config.checks === false) return; // the rest only measures
    // Shots are compared with each other once, before the first still is judged.
    if (!compared) {
      compared = true;
      for (const fault of repeatedCameras(shots.flatMap((shot, i) => (built[i].card ? [] : [{ id: shot.id, camera: built[i].camera, place: placeOf(built[i]), holds: built[i].holds }])))) console.error(`SHOT ${fault}`);
    }
    // A moving shot is also measured once near its start and once in its middle: a subject outside the picture or behind things
    // there is said too (framing.js judgeMoving), though the stills only ever show its end.
    // A shot that starts wide (a zoom from the shot before) is measured once it has come in.
    const startsAt = index > 0 && !built[index - 1].card && board.shots?.[shots[index - 1].id]?.into ? 0.15 : 0.1;
    const moment = now.animate && !now.card && f.THREE.Raycaster ? (u >= startsAt && u < 0.4 ? "start" : u >= 0.4 && u < 0.85 ? "middle" : null) : null;
    if (moment && !checked.has(`${index}:${moment}`)) {
      checked.add(`${index}:${moment}`);
      for (const fault of judgeMoving(shots[index].id, moment, measure(f.THREE, f.camera, now.things, now.focus, now.labels, now.objects, f.far, wordsOf(now)))) console.error(`SHOT ${fault}`);
    }
    // Each shot's approved pose is measured once; what is wrong with it is said in the page's messages (the still tool passes them on).
    if (f.THREE.Raycaster && !now.card && !looping && !checked.has(index) && (!now.animate || u >= 0.85)) {
      checked.add(index);
      for (const fault of judge(shots[index].id, measure(f.THREE, f.camera, now.things, now.focus, now.labels, now.objects, f.far, wordsOf(now), { ...board.shots?.[shots[index].id], ...(now.hide && { hide: now.hide }) }), now.framing)) console.error(`SHOT ${fault}`);
      for (const fault of judgeHand(shots[index].id, handDrawn(f.THREE, f.camera, now.things, now.hand))) console.error(`SHOT ${fault}`);
      // A kit person pressing a part (P.press) whose limb stops short of it.
      for (const t of now.things) t.traverse?.((o) => { const p = o.userData?.press; if (p && p.miss > 0.03) console.error(`SHOT ${shots[index].id}: the person's ${p.limb} misses ${p.part} by ${Math.round(p.miss * 100)} cm: sit them at the place's seat point (place.anchor) or bring the part to them; never stretch a limb or leave it in the air`); });
      if (now.blocked?.length) for (const said of blockedSay(shots[index].id, now)) console.error(said);
      checkFlows(index);
      checkSizes(index);
      checkInto(index);
      if (now.animate && !now.run) { checkMove(index, each); pose(index, u); }
    }
  };
}
