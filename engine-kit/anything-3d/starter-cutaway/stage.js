// One file per shot, one stage: only the current shot's things are on screen.
//   const render = stage(f, [{ id: "s01", line: "n01", place: s01.place }, ...], starts, DUR);
// place(s) builds the shot with s = { f, group, far, parts, look, moves } and returns
// { camera: { pos, look }, headline: "", animate(u) {} }. animate is optional; it may return { camera, headline }.
import * as moves from "./moves.js";
import { shotAt } from "./layout.js";

export function stage(f, shots, starts, dur, parts = {}, look = {}) {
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
  };
}
