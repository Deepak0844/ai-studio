// The app's checks on size (app/board.js scales): each storyboard object a shot shows is at its real size at the shot's scale,
// and a subject under 1 mm or over 100 m in life has a size cue (scale.sizeCue) or a person beside it. stage.js measures
// (measureScale) at each shot's end pose and prints each fault as a SHOT line. A life-size shot of life-size objects is not
// checked: the page then says CHECKED size: skipped.
import { realLabel } from "./scale.js";

/** @param {string} id @param {Array<{ name: string, shown: number, real: number, scale: number }>} list */
export function shownFaults(id, list) {
  return list.filter((o) => o.shown / o.scale > o.real * 2 || o.shown / o.scale < o.real / 2).map((o) =>
    `${id}: ${o.name} is shown ${realLabel(o.shown / o.scale)} across at this shot's scale (${o.scale}×), but it is ${realLabel(o.real)} in life: show it with scale.toShot(group, its scale, the shot's scale)`);
}

/** @param {string} id @param {{ real: number, cue: boolean, person: boolean }} m */
export function cueFaults(id, { real, cue, person }) {
  if ((real >= 1e-3 && real <= 100) || cue || person) return [];
  return [`${id}: the subject is ${realLabel(real)} across in life, too small or too big to judge by eye: add a size cue (scale.sizeCue) beside it`];
}

export function sizeStatus(found, measured) {
  return measured === 0 ? "skipped" : found > 0 ? "found" : "clear";
}

const shown = (o) => { for (let x = o; x; x = x.parent) if (x.visible === false) return false; return true; };

/** The storyboard objects among a shot's things (outermost group of each name, shown), its size cues and people, and
 *  whether the shot or any of its objects is built at a scale other than life.
 *  @param {any} THREE @param {any[]} things @param {{ objects?: Record<string, number>, shots?: Record<string, number>, real?: Record<string, number> }} scales @param {string} id */
export function measureScale(THREE, things, scales, id) {
  const real = scales?.real ?? {}, here = scales?.shots?.[id] ?? 1, objects = [];
  let cue = false, person = false;
  const walk = (o) => {
    if (!shown(o)) return;
    if (o.userData?.sizeCue) cue = true;
    if (o.userData?.person) person = true;
    if (o.name && Object.hasOwn(real, o.name)) {
      const size = new THREE.Box3().setFromObject(o, true).getSize(new THREE.Vector3());
      objects.push({ name: o.name, shown: Math.max(size.x, size.y, size.z), real: real[o.name], scale: here });
      return; // its parts are not objects of their own
    }
    for (const c of o.children ?? []) walk(c);
  };
  for (const t of things) walk(t);
  const scaled = here !== 1 || objects.some((o) => (scales?.objects?.[o.name] ?? 1) !== 1);
  return { objects, cue, person, scaled };
}
