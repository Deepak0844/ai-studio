// The app's checks on what a storyboard process carries (fx.along): where its ends are, whether it is in the picture, which
// way it runs and whether its amount carries across a cut. stage.js measures (measureFlow) and prints each fault as a SHOT line.
// A flow drawn by hand, not with fx.along, is not checked: the page then says CHECKED flows: skipped.

const ends = (flow) => [flow.through?.[0] ?? "its first part", flow.through?.[flow.through.length - 1] ?? "its last part"];

/** @param {string} id @param {{ process: string, through?: string[] }} flow
 *  @param {{ ends: Array<{ onPart: boolean, inPicture: boolean, towardNext: boolean }> }} m */
export function flowEnds(id, flow, m) {
  const [first, last] = ends(flow);
  return m.ends.flatMap((e, i) => (e.onPart || (!e.inPicture && e.towardNext) ? [] : [
    `${id}: the flow ${flow.process} ${i === 0 ? "starts" : "ends"} in the air: start it on ${first} and end it on ${last}, or run it out of the picture toward the next shot's place`,
  ]));
}

/** @param {string} id @param {{ process: string }} flow @param {{ bothEndsIn: boolean, inPicture: number }} m */
export function flowInFrame(id, flow, m) {
  if (!m.bothEndsIn || m.inPicture >= 0.95) return [];
  return [`${id}: both ends of the flow ${flow.process} are in the picture but ${Math.round((1 - m.inPicture) * 100)}% of its path is outside it: frame the whole path, or show one end and let it leave the picture`];
}

/** @param {string} id @param {{ process: string, through?: string[] }} flow @param {{ advance: number, startNearFirst: boolean }} m */
export function flowDirection(id, flow, m) {
  if (m.advance > 0 && m.startNearFirst) return [];
  const [first, last] = ends(flow);
  return [`${id}: the flow ${flow.process} runs the wrong way: its points go from ${last} to ${first}; give them in the order the storyboard's process passes`];
}

const amount = (x) => String(Number(x.toFixed(2)));

/** @param {Array<{ from: string, to: string, process: string, end: number, start: number, jump?: boolean }>} cuts */
export function cutFlows(cuts) {
  return cuts.flatMap((c) => (Math.abs(c.end - c.start) <= 0.05 || c.jump ? [] : [
    `${c.to}: at the cut from ${c.from}, the flow ${c.process} jumps from ${amount(c.end)} to ${amount(c.start)}: start it where ${c.from} left it, as the storyboard's flows say, unless the storyboard's jump says time has passed`,
  ]));
}

/** @param {number} found @param {number} measured @returns {"clear" | "found" | "skipped"} */
export function flowStatus(found, measured) {
  return measured === 0 ? "skipped" : found > 0 ? "found" : "clear";
}

/** Every fx.along record among the shot's things that is shown. */
export function flowsIn(things) {
  const out = [];
  for (const t of things) t.traverse?.((o) => { if (o.userData?.flow && o.visible !== false) out.push(o.userData.flow); });
  return out;
}

/** The meshes of the things that a way's entry names ("heart" or "heart/left ventricle"): a mesh counts when it, or any of its
 *  holders, carries the entry's last name. */
export function meshesNamed(things, entry) {
  const name = entry.split("/").pop(), out = [];
  const named = (o) => { for (let p = o; p; p = p.parent) if (p.name === name) return true; return false; };
  for (const t of things) t.traverse?.((o) => { if (o.isMesh && o.visible !== false && named(o)) out.push(o); });
  return out;
}

/** Measures one recorded flow from the camera: m for flowEnds, flowInFrame and flowDirection.
 *  reach: how near a part an end must be (3% of the focus's size); nextElsewhere: the next shot stands in another place. */
export function measureFlow(THREE, camera, things, flow, { reach, nextElsewhere = false }) {
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3(), box = new THREE.Box3();
  const seen = (p) => { v.set(...p).project(camera); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1; };
  const gap = (p, meshes) => {
    let best = Infinity;
    for (const m of meshes) { box.setFromObject(m, true); best = Math.min(best, box.distanceToPoint(v.set(...p))); }
    return best;
  };
  const way = (flow.through ?? []).map((entry) => meshesNamed(things, entry));
  const all = way.flat(), pts = flow.points;
  const endsM = [pts[0], pts[pts.length - 1]].map((p) => {
    const inPicture = seen(p);
    return { onPart: all.length > 0 && gap(p, all) <= reach, inPicture, towardNext: nextElsewhere && !inPicture };
  });
  // Every 2% of the path; at(1) is at(0) again (a flow loops), so the last sample is the path's last point.
  const samples = [...Array.from({ length: 50 }, (_, i) => flow.at(i / 50)), pts[pts.length - 1]];
  const inPicture = samples.filter(seen).length / samples.length;
  // How far along the path the flow moves from u 0.3 to 0.35, as a share of it (the nearest sample to each).
  const near = (p) => { let k = 0, d = Infinity; samples.forEach((q, i) => { const e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (e < d) { d = e; k = i; } }); return k; };
  const advance = (near(flow.at(0.35)) - near(flow.at(0.3))) / 50;
  // The flow's first point is nearer the way's first part than its last part (when both are in the shot).
  const [firstM, lastM] = [way[0] ?? [], way[way.length - 1] ?? []];
  const startNearFirst = way.length < 2 || !firstM.length || !lastM.length || gap(pts[0], firstM) <= gap(pts[0], lastM);
  return { ends: { ends: endsM }, frame: { bothEndsIn: endsM.every((e) => e.inPicture), inPicture }, direction: { advance, startNearFirst } };
}

// Word timing: a shot's main action (its largest change) lands on the storyboard's word for it, as the voice says it.

/** The time of the largest change: changes[k] is how much the shot's parts move between steps k and k + 1.
 *  @param {number[]} changes @param {number} start @param {number} length */
export function actionTime(changes, start, length) {
  let k = 0;
  changes.forEach((c, i) => { if (c > changes[k]) k = i; });
  return start + (length * (k + 0.5)) / changes.length;
}

const plain = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** When the voice starts saying word in line (seconds into the film), or null when the line does not say it.
 *  @param {Record<string, Array<{ word: string, startS: number }>> | null} words @param {string} line @param {string} word @param {number} lineStart */
export function wordTime(words, line, word, lineStart) {
  const hit = (words?.[line] ?? []).find((w) => plain(w.word) === plain(word));
  return hit ? lineStart + hit.startS : null;
}

/** A ladder film opens on its failure (board hook). Its word often comes at the end of line 1, after most of those who leave
 *  have left, so the trouble starts by HOOK_BY seconds and only the worst of it waits for the word. */
export const HOOK_BY = 1.5, HOOK_SHARE = 0.2;

/** @param {string} id @param {Array<{ early: number, late: number }>} parts how far each part has changed from the first frame to
 *  HOOK_BY, and from there to the end @param {string} [word] Parts count by how much they change late: bolts that drop in
 *  first and then rest are the way to the failure, not the failure. Little left to change: it has happened already. */
export function hookFaults(id, parts, word) {
  const sum = (f) => parts.reduce((t, p) => t + f(p), 0);
  const late = sum((p) => p.late);
  if (!(late > 0.1 * sum((p) => p.early))) return [];
  const begun = sum((p) => (p.late > 0 ? (p.late * p.early) / (p.early + p.late) : 0)) / late;
  if (begun >= HOOK_SHARE) return [];
  return [`${id}: the opening is calm: only ${Math.round(100 * begun)}% of what goes on to change has begun by ${HOOK_BY} s, and many viewers leave by then. Start the trouble itself in the first frame, at least a fifth of it by ${HOOK_BY} s${word ? `, and let the worst of it land on "${word}"` : ""}`];
}

/** @param {string} id @param {{ word: string, at: number, said: number | null }} m */
export function wordFaults(id, { word, at, said }) {
  if (said === null) return [`${id}: the storyboard's word "${word}" is not spoken in its line: time the action to the word that names it in the voice`];
  return Math.abs(at - said) > 0.3 ? [`${id}: its main action happens at ${at.toFixed(1)} s but "${word}" is said at ${said.toFixed(1)} s: time animate(u) so the action happens on the word`] : [];
}

/** Every measured shot's action against its word. A test voice's even word times are not real: then nothing is checked.
 *  @param {{ shots: Record<string, { line: string, word?: string }>, words: Record<string, Array<{ word: string, startS: number }>> | null }} board
 *  @param {Array<{ id: string, at: number, lineStart: number }>} actions */
export function wordChecks(board, actions) {
  if (!board.words) return { faults: [], status: "skipped (test voice)" };
  if (!Object.values(board.shots ?? {}).some((s) => s.word)) return { faults: [], status: "skipped (no words in the storyboard)" };
  const measured = actions.filter((a) => board.shots[a.id]?.word);
  if (!measured.length) return { faults: [], status: "skipped (no moving shot has a word)" };
  const faults = measured.flatMap((a) => {
    const { line, word } = board.shots[a.id];
    return wordFaults(a.id, { word, at: a.at, said: wordTime(board.words, line, word, a.lineStart) });
  });
  return { faults, status: faults.length ? "found" : "clear" };
}
