import { describe, expect, it } from "vitest";
import { actionTime, cutFlows, flowDirection, flowEnds, flowInFrame, flowStatus, hookFaults, wordChecks, wordFaults, wordTime } from "../../engine-kit/anything-3d/starter-cutaway/flow-check.js";
import { shotSpan } from "../../engine-kit/anything-3d/starter-cutaway/layout.js";

// What a storyboard process carries, as stage.js hands it to the checks: the fx.along record plus the process's way.
const flow = { process: "blood", through: ["heart/left ventricle", "aorta", "body"] };
const end = (onPart: boolean, inPicture: boolean, towardNext: boolean) => ({ onPart, inPicture, towardNext });

describe("flow checks", () => {
  it("an end that is on no part it passes and in the picture is in the air", () => {
    expect(flowEnds("s03", flow, { ends: [end(false, true, false), end(true, true, false)] })).toEqual([
      "s03: the flow blood starts in the air: start it on heart/left ventricle and end it on body, or run it out of the picture toward the next shot's place",
    ]);
    expect(flowEnds("s03", flow, { ends: [end(true, true, false), end(false, false, false)] })).toEqual([
      "s03: the flow blood ends in the air: start it on heart/left ventricle and end it on body, or run it out of the picture toward the next shot's place",
    ]);
  });
  it("both ends on parts pass", () => {
    expect(flowEnds("s03", flow, { ends: [end(true, true, false), end(true, false, false)] })).toEqual([]);
  });
  it("an end outside the picture toward the next shot's place passes", () => {
    expect(flowEnds("s03", flow, { ends: [end(true, true, false), end(false, false, true)] })).toEqual([]);
  });
  it("a flow with both ends in the picture and part of it outside is faulted", () => {
    expect(flowInFrame("s04", flow, { bothEndsIn: true, inPicture: 0.9 })).toEqual([
      "s04: both ends of the flow blood are in the picture but 10% of its path is outside it: frame the whole path, or show one end and let it leave the picture",
    ]);
  });
  it("a flow almost all in the picture, or with one end out, passes", () => {
    expect(flowInFrame("s04", flow, { bothEndsIn: true, inPicture: 0.96 })).toEqual([]);
    expect(flowInFrame("s04", flow, { bothEndsIn: false, inPicture: 0.4 })).toEqual([]);
  });
  it("a flow that runs backward or starts at the far end is faulted", () => {
    const text = "s05: the flow blood runs the wrong way: its points go from body to heart/left ventricle; give them in the order the storyboard's process passes";
    expect(flowDirection("s05", flow, { advance: -0.05, startNearFirst: true })).toEqual([text]);
    expect(flowDirection("s05", flow, { advance: 0, startNearFirst: true })).toEqual([text]);
    expect(flowDirection("s05", flow, { advance: 0.05, startNearFirst: false })).toEqual([text]);
  });
  it("a flow that moves forward from its first part passes", () => {
    expect(flowDirection("s05", flow, { advance: 0.01, startNearFirst: true })).toEqual([]);
  });
  it("a flow amount that jumps at a cut is faulted", () => {
    expect(cutFlows([{ from: "s02", to: "s03", process: "blood", end: 0.6, start: 0, jump: false }])).toEqual([
      "s03: at the cut from s02, the flow blood jumps from 0.6 to 0: start it where s02 left it, as the storyboard's flows say, unless the storyboard's jump says time has passed",
    ]);
    expect(cutFlows([{ from: "s02", to: "s03", process: "blood", end: 0.6, start: 0.66, jump: false }])).toHaveLength(1);
  });
  it("a flow amount carried across a cut passes", () => {
    expect(cutFlows([{ from: "s02", to: "s03", process: "blood", end: 0.6, start: 0.62, jump: false }])).toEqual([]);
    expect(cutFlows([{ from: "s02", to: "s03", process: "blood", end: 0.6, start: 0, jump: true }])).toEqual([]);
  });
  it("a shot with no recorded flow is skipped", () => {
    expect(flowStatus(0, 0)).toBe("skipped");
    expect(flowStatus(0, 3)).toBe("clear");
    expect(flowStatus(2, 3)).toBe("found");
  });
});

const three = (await import("node:path")).resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = (await import("node:fs")).existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("a flow measured on the page", async () => {
  const { measureFlow } = await import("../../engine-kit/anything-3d/starter-cutaway/flow-check.js");
  const fx = await import("../../engine-kit/anything-3d/starter-cutaway/effects.js");
  const f = { THREE };
  const scene = () => {
    const root = new THREE.Group(), pipe = new THREE.Group();
    pipe.name = "aorta";
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.1), new THREE.MeshStandardMaterial());
    m.position.x = 0.5;
    pipe.add(m);
    root.add(pipe);
    const camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.01, 100);
    camera.position.set(0.5, 0, 3);
    camera.lookAt(0.5, 0, 0);
    camera.updateProjectionMatrix();
    root.updateMatrixWorld(true);
    return { root, camera };
  };
  const measured = (points: number[][], through = ["heart", "aorta"]) => {
    const { root, camera } = scene(), a = fx.along(f, root, { process: "blood", points });
    a.set(0.3, 1);
    return measureFlow(THREE, camera, [root], { ...a.group.userData.flow, through }, { reach: 0.03 });
  };
  it("a flow on its pipe has both ends on a part and is all in the picture", () => {
    const m = measured([[0, 0, 0], [0.5, 0, 0], [1, 0, 0]]);
    expect(m.ends.ends.map((e: { onPart: boolean }) => e.onPart)).toEqual([true, true]);
    expect(m.frame.inPicture).toBe(1);
    expect(m.direction.advance).toBeGreaterThan(0);
  });
  it("a flow that ends past its pipe ends in the air", () => {
    const m = measured([[0, 0, 0], [0.5, 0, 0], [1.4, 0, 0]]);
    expect(m.ends.ends.map((e: { onPart: boolean }) => e.onPart)).toEqual([true, false]);
  });
});

describe("word timing", () => {
  it("the main action is the largest change", () => {
    expect(actionTime([0, 0.1, 0.9, 0.2], 4, 2)).toBe(5.25);
    expect(actionTime([0.5, 0.5], 0, 2)).toBe(0.5); // a tie goes to the first
  });
  it("a word is found without case or punctuation", () => {
    expect(wordTime({ n03: [{ word: "Acid,", startS: 0.74 }] }, "n03", "acid", 4.5)).toBeCloseTo(5.24, 9);
    expect(wordTime({ n03: [{ word: "Acid,", startS: 0.74 }] }, "n03", "enamel", 4.5)).toBeNull();
  });
  it("an action 0.25 s from its word passes and 0.4 s fails", () => {
    expect(wordFaults("s03", { word: "acid", at: 5.49, said: 5.24 })).toEqual([]);
    expect(wordFaults("s03", { word: "acid", at: 5.64, said: 5.24 })).toEqual([
      's03: its main action happens at 5.6 s but "acid" is said at 5.2 s: time animate(u) so the action happens on the word',
    ]);
  });
  it("an opening whose breaking parts have not begun by 1.5 s is calm, however much the setup moved before", () => {
    const bolts = { early: 6.6, late: 0 };
    expect(hookFaults("s01", [bolts, { early: 0, late: 2 }], "cracks")[0]).toMatch(/^s01: the opening is calm: only 0% .* land on "cracks"$/);
    expect(hookFaults("s01", [bolts, { early: 0.6, late: 1.4 }], "cracks")).toEqual([]);
    expect(hookFaults("s01", [{ early: 2, late: 0.1 }])).toEqual([]); // it has already happened
    expect(hookFaults("s01", [])).toEqual([]);
  });
  it("a word not in the voice is named", () => {
    expect(wordFaults("s03", { word: "acid", at: 5.6, said: null })).toEqual([
      's03: the storyboard\'s word "acid" is not spoken in its line: time the action to the word that names it in the voice',
    ]);
  });
  it("word timing is skipped on a test voice", () => {
    const board = { processes: [], shots: { s03: { line: "n03", word: "acid" } }, words: null };
    expect(wordChecks(board, [{ id: "s03", at: 9, lineStart: 4.5 }])).toEqual({ faults: [], status: "skipped (test voice)" });
  });
  it("word timing is skipped when the storyboard names no words", () => {
    const board = { processes: [], shots: { s03: { line: "n03" } }, words: { n03: [{ word: "acid", startS: 0.7 }] } };
    expect(wordChecks(board, [{ id: "s03", at: 9, lineStart: 4.5 }])).toEqual({ faults: [], status: "skipped (no words in the storyboard)" });
  });
  it("word timing is clear or found against the voice", () => {
    const board = { processes: [], shots: { s03: { line: "n03", word: "acid" } }, words: { n03: [{ word: "acid", startS: 0.7 }] } };
    expect(wordChecks(board, [{ id: "s03", at: 5.3, lineStart: 4.5 }]).status).toBe("clear");
    const late = wordChecks(board, [{ id: "s03", at: 6.5, lineStart: 4.5 }]);
    expect(late.status).toBe("found");
    expect(late.faults).toHaveLength(1);
  });
  it("a shot's span splits its line with the other shots on it", () => {
    const shots = [{ id: "s01", line: "n01" }, { id: "s02", line: "n01" }, { id: "s03", line: "n02" }];
    expect(shotSpan(shots, { n01: 0, n02: 4 }, 10, 1)).toEqual({ from: 2, each: 2 });
    expect(shotSpan(shots, { n01: 0, n02: 4 }, 10, 2)).toEqual({ from: 4, each: 6 });
  });
});
