// One file per shot, one stage: only the current shot's things are on screen.
//   const render = stage(f, [{ id: "s01", line: "n01", place: s01.place }, ...], starts, DUR);
// place(s) builds the shot with s = { f, group, far, parts, look, moves } and returns
// { camera: { pos, look }, headline: "", focus: [the objects the shot is about], objects: [groups
// that must rest on something], animate(u) {} }. animate is optional; it may return { camera, headline }.
// A card shot also returns card: { layout, items }, a shot with steps returns steps: [...]: app/cards.js draws both.
import * as moves from "./moves.js";
import { shotAt } from "./layout.js";
import { cutJumps, judge, judgeMoving, measure, repeatedCameras } from "./framing.js";
import { createCards } from "./cards.js";
import { openCovers } from "./place-view.js";

// The place a shot stands in, as places.js backdrop() marked it; none for a shot that builds its own.
const placeOf = (b) => b.things.flatMap((o) => o.children ?? []).find((c) => c.userData?.place)?.userData.place;

/** How long the last frame of a shot fades out over the next (seconds), and how far the camera creeps in over a shot. */
const FADE = 0.3, DRIFT = 0.08;
const ease = (x) => x * x * (3 - 2 * x);
// A slow push that never stops and is exactly the given pose at the still (u = 0.9): the picture is never frozen before a cut.
const drift = (cam, u) => ({ pos: cam.pos.map((v, i) => cam.look[i] + (v - cam.look[i]) * (1 + DRIFT * (0.9 - u))), look: cam.look });

/** What a piece is built of, so a piece a shot added (arrows) is never compared with another shot's (a washer) in its place. */
const build = (o) => `${o.type}${o.geometry?.attributes?.position?.count ?? ""}(${o.children.map(build).join(",")})`;
/** Each mesh of an object, in the object's own frame, keyed by its place in the object's tree (framing.js cutJumps).
 * shortcut: a part whose geometry is rebuilt with another vertex count is not compared; key by part name if that misses jumps. */
function snapshot(THREE, group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), all = new THREE.Box3(), parts = {};
  const walk = (o, key, on, label) => o.children.forEach((c, i) => {
    if (c.userData?.effect) return;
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

export function stage(f, shots, starts, dur, parts = {}, look = {}, makeCards = createCards) {
  const built = shots.map((shot) => {
    const group = new f.THREE.Group(), far = new f.THREE.Group();
    f.scene.add(group);
    f.far.add(far);
    // Whatever place() adds is this shot's, wherever it put it: most helpers add to the scene unless told otherwise.
    const before = [f.scene.children.length, f.far.children.length, f.words.length, f.labels.length];
    const said = shot.place({ f, group, far, parts, look, moves });
    const things = [group, far, ...f.scene.children.slice(before[0]), ...f.far.children.slice(before[1])];
    // The front parts of the ready places this shot stands in: their covers open for its camera (app/place-view.js).
    const nears = [];
    // Housings cut open with machine.section: each is aimed at this shot's camera.
    const sections = [];
    for (const t of things) t.traverse?.((o) => { if (o.userData?.near) nears.push(o); if (o.userData?.section) sections.push(o.userData.section); });
    return { ...said, things, nears, sections, words: f.words.slice(before[2]), labels: f.labels.slice(before[3]) };
  });
  // k: how far the shot's words have faded in.
  const show = (el, on, k = 1) => { el.style.display = on ? "" : "none"; el.style.opacity = on && k < 1 ? String(k) : ""; };
  const only = (index, k = 1) => built.forEach((b, i) => {
    for (const o of b.things) o.visible = i === index;
    for (const el of b.words) show(el, i === index, k);
    for (const l of b.labels) for (const el of [l.el, l.line, l.dot]) show(el, i === index, k);
  });
  /** The shot's things as they are at u, and its camera (cards keep theirs: the scene behind a card is blurred). */
  const pose = (i, u) => {
    const moved = built[i].animate?.(u);
    const camera = built[i].card ? (moved?.camera ?? built[i].camera) : drift(moved?.camera ?? built[i].camera, u);
    f.camera.position.set(...camera.pos);
    f.camera.lookAt(...camera.look);
    for (const cut of built[i].sections) cut.aim(camera.pos);
    // A place's cover in the way of this view opens; a part that holds the subject never does, and is reported.
    if (f.THREE.Raycaster && built[i].nears.length) built[i].blocked = openCovers(f.THREE, f.camera, built[i].nears, built[i].focus?.length ? built[i].focus : built[i].objects ?? []).blocked;
    return moved;
  };
  const cards = built.some((b) => b.card || b.steps) ? makeCards(f, look) : null;
  const checked = new Set();
  let compared = false, cutsChecked = false;
  // The same object at the end of one moving shot and the start of the next: measured once, before anything is drawn.
  const checkCuts = () => {
    if (cutsChecked || !f.THREE.Box3) return;
    cutsChecked = true;
    const at = (i, u) => { built[i].animate?.(u); return Object.fromEntries((built[i].objects ?? []).filter((o) => o?.name && o.isObject3D).map((o) => [o.name, snapshot(f.THREE, o)])); };
    const cuts = [];
    for (let i = 1; i < built.length; i++) {
      if (built[i - 1].card || built[i].card || !built[i - 1].animate || !built[i].animate) continue; // stills only: nothing moves yet
      try {
        const end = at(i - 1, 1), start = at(i, 0);
        for (const name of Object.keys(end)) if (start[name]) cuts.push({ from: shots[i - 1].id, to: shots[i].id, name, end: end[name], start: start[name] });
      } catch { /* a shot that cannot be posed at its very start or end is not measured: the frames it does draw still are */ }
    }
    for (const fault of cutJumps(cuts)) console.error(`SHOT ${fault}`);
  };
  return (t) => {
    checkCuts();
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
    f.draw();
    f.fade?.(mixing ? 1 - k : 0);
    cards?.show(now.card, now.steps, u);
    // Shots are compared with each other once, before the first still is judged.
    if (!compared) {
      compared = true;
      for (const fault of repeatedCameras(shots.flatMap((shot, i) => (built[i].card ? [] : [{ id: shot.id, camera: built[i].camera, place: placeOf(built[i]) }])))) console.error(`SHOT ${fault}`);
    }
    // A moving shot is also measured once near its start and once in its middle: a subject outside the picture or behind things
    // there is said too (framing.js judgeMoving), though the stills only ever show its end.
    const moment = now.animate && !now.card && f.THREE.Raycaster ? (u >= 0.1 && u < 0.4 ? "start" : u >= 0.4 && u < 0.85 ? "middle" : null) : null;
    if (moment && !checked.has(`${index}:${moment}`)) {
      checked.add(`${index}:${moment}`);
      for (const fault of judgeMoving(shots[index].id, moment, measure(f.THREE, f.camera, now.things, now.focus, now.labels, now.objects, f.far, now.words))) console.error(`SHOT ${fault}`);
    }
    // Each shot's approved pose is measured once; what is wrong with it is said in the page's messages (the still tool passes them on).
    if (f.THREE.Raycaster && !now.card && !checked.has(index) && (!now.animate || u >= 0.85)) {
      checked.add(index);
      for (const fault of judge(shots[index].id, measure(f.THREE, f.camera, now.things, now.focus, now.labels, now.objects, f.far, now.words))) console.error(`SHOT ${fault}`);
      // A kit person pressing a part (P.press) whose limb stops short of it.
      for (const t of now.things) t.traverse?.((o) => { const p = o.userData?.press; if (p && p.miss > 0.03) console.error(`SHOT ${shots[index].id}: the person's ${p.limb} misses ${p.part} by ${Math.round(p.miss * 100)} cm: sit them at the place's seat point (place.anchor) or bring the part to them; never stretch a limb or leave it in the air`); });
      if (now.blocked?.length) for (const said of blockedSay(shots[index].id, now)) console.error(said);
    }
  };
}
