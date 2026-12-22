// One file per shot, one stage: only the current shot's things are on screen.
//   const render = stage(f, [{ id: "s01", line: "n01", place: s01.place }, ...], starts, DUR);
// place(s) builds the shot with s = { f, group, far, parts, look, moves } and returns
// { camera: { pos, look }, headline: "", focus: [the objects the shot is about], objects: [groups
// that must rest on something], animate(u) {} }. animate is optional; it may return { camera, headline }.
// A card shot also returns card: { layout, items }, a shot with steps returns steps: [...]: app/cards.js draws both.
import * as moves from "./moves.js";
import { shotAt } from "./layout.js";
import { judge, measure, repeatedCameras } from "./framing.js";
import { createCards } from "./cards.js";

// The place a shot stands in, as places.js backdrop() marked it; none for a shot that builds its own.
const placeOf = (b) => b.things.flatMap((o) => o.children ?? []).find((c) => c.userData?.place)?.userData.place;

export function stage(f, shots, starts, dur, parts = {}, look = {}, makeCards = createCards) {
  const built = shots.map((shot) => {
    const group = new f.THREE.Group(), far = new f.THREE.Group();
    f.scene.add(group);
    f.far.add(far);
    // Whatever place() adds is this shot's, wherever it put it: most helpers add to the scene unless told otherwise.
    const before = [f.scene.children.length, f.far.children.length, f.words.length, f.labels.length];
    const said = shot.place({ f, group, far, parts, look, moves });
    return { ...said, things: [group, far, ...f.scene.children.slice(before[0]), ...f.far.children.slice(before[1])], words: f.words.slice(before[2]), labels: f.labels.slice(before[3]) };
  });
  const show = (el, on) => { el.style.display = on ? "" : "none"; };
  const cards = built.some((b) => b.card || b.steps) ? makeCards(f, look) : null;
  const checked = new Set();
  let compared = false;
  return (t) => {
    const { index, u } = shotAt(shots, starts, dur, t);
    built.forEach((b, i) => {
      for (const o of b.things) o.visible = i === index;
      for (const el of b.words) show(el, i === index);
      for (const l of b.labels) for (const el of [l.el, l.line, l.dot]) show(el, i === index);
    });
    const now = built[index];
    const moved = now.animate?.(u);
    const camera = moved?.camera ?? now.camera;
    f.camera.position.set(...camera.pos);
    f.camera.lookAt(...camera.look);
    f.headline(moved?.headline ?? now.headline ?? "");
    f.draw();
    cards?.show(now.card, now.steps, u);
    // Shots are compared with each other once, before the first still is judged.
    if (!compared) {
      compared = true;
      for (const fault of repeatedCameras(shots.flatMap((shot, i) => (built[i].card ? [] : [{ id: shot.id, camera: built[i].camera, place: placeOf(built[i]) }])))) console.error(`SHOT ${fault}`);
    }
    // Each shot's approved pose is measured once; what is wrong with it is said in the page's messages (the still tool passes them on).
    if (f.THREE.Raycaster && !now.card && !checked.has(index) && (!now.animate || u >= 0.85)) {
      checked.add(index);
      for (const fault of judge(shots[index].id, measure(f.THREE, f.camera, now.things, now.focus, now.labels, now.objects, f.far, now.words))) console.error(`SHOT ${fault}`);
    }
  };
}
