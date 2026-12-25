import { describe, expect, it } from "vitest";
import { checkResult, dropMotionOnly, findingsNotes, settle, kitBypass, lineTimes, LOOK_FAULTS, lookTimes, noProgress, parseFindings, redrawPrompt, reviewPrompt, ladderReviewPrompt, scriptReviewPrompt, SEEN_FAULTS, storyboardReviewPrompt } from "@/server/mango/review";
import { PROMPTS } from "@/server/mango/prompts";

describe("director check helpers", () => {
  const L = lineTimes({ n02: 5, n01: 0 }, { n01: 4, n02: 3 });
  it("takes each line at its middle and near its end, in time order", () => {
    expect(L).toEqual([{ id: "n01", t: 2 }, { id: "n01", t: 3.6 }, { id: "n02", t: 6.5 }, { id: "n02", t: 7.7 }]);
  });
  it("reads a findings list, and anything else is not checked", () => {
    expect(parseFindings("[]")).toEqual([]);
    expect(parseFindings('```json\n[{"line":"n01","wrong":"a","show":"b"}]\n```')).toEqual([{ line: "n01", wrong: "a", show: "b" }]);
    for (const bad of ["looks fine", "[{}]", "", null, undefined]) expect(parseFindings(bad)).toBeNull();
  });
  it("writes the fault and what to show", () => {
    expect(findingsNotes([{ line: "n03", wrong: "no ferry", show: "a ferry" }])).toContain("n03: no ferry. Show: a ferry");
  });
  it("shows the opening, the ending and the picked moments in story order", () => {
    expect(lookTimes([6, 3, 3], L)).toEqual([2, 3, 6, 7.7]);
    expect(lookTimes([27.5, 12.4, 3.5], [])).toEqual([3.5, 12.4, 27.5]);
    expect(lookTimes([1, 2.5, 3, 4, 5, 6], L)).toHaveLength(6);
  });
  it("asks whether the problem could already be solved", () => {
    expect(reviewPrompt("a tunnel")).toMatch(/Topic: a tunnel[\s\S]*already solve the problem[\s\S]*JSON only/);
  });
  it("adds the realism checklist for Anything in 3D only", () => {
    const open = reviewPrompt("a kettle", "anything-3d");
    expect(open).toMatch(/one second/);
    expect(open).toMatch(/close cartoon face/);
    expect(open).toMatch(/spheres/);
    expect(open).toMatch(/JSON only/);
    expect(reviewPrompt("a kettle")).toBe(reviewPrompt("a kettle", "cartoon-world"));
    expect(reviewPrompt("a kettle")).not.toMatch(/spheres/);
  });
});

describe("kitBypass", () => {
  const raw = (n: number) => Array.from({ length: n }, (_, i) => `const m${i} = new THREE.MeshStandardMaterial({ color: "#fff" });`).join("\n");
  const kit = (n: number) => Array.from({ length: n }, (_, i) => `const k${i} = mat.steel("#ccc");`).join("\n");
  it("flags a page that builds most materials by hand", () => {
    const f = kitBypass([raw(14) + kit(1)]);
    expect(f).toMatchObject({ line: "kit" });
    expect(f!.wrong).toMatch(/14/);
    expect(f!.show).toMatch(/mat\./);
  });
  it("lets a page that mostly uses the kit through, and counts across files", () => {
    expect(kitBypass([kit(10) + raw(3)])).toBeNull();
    expect(kitBypass([raw(4), raw(4) + kit(1)])).toMatchObject({ line: "kit" });
  });
  it("ignores a page with only a few hand-made materials", () => {
    expect(kitBypass([raw(5)])).toBeNull();
    expect(kitBypass([])).toBeNull();
  });
  it("flags a studio backdrop colour with no floor, even when every material is from the kit", () => {
    const page = kit(8) + '\nconst { scene } = await stage({ bg: "#c9cdd3", cam: [3, 0.3, 12], look: [0, 0, 0], fov: 40 });';
    const f = kitBypass([page]);
    expect(f).toMatchObject({ line: "kit" });
    expect(f!.wrong).toMatch(/flat colour/);
    expect(f!.show).toMatch(/sky|room|cabin|ground/);
  });
  it("lets a coloured backdrop through when there is a floor, and the sky always", () => {
    expect(kitBypass([kit(8) + '\nawait stage({ bg: "#d9dde2", floor: mat.wood([8, 8]), cam: [0, 3, 20] });'])).toBeNull();
    expect(kitBypass([kit(8) + '\nawait stage({ bg: "sky", cam: [0, 3, 20] });'])).toBeNull();
    expect(kitBypass([kit(8) + '\nawait stage({ cam: [0, 3, 20] });'])).toBeNull();
  });
  it("lets a coloured backdrop through when a ready-made set is called", () => {
    const page = kit(8) + '\nawait stage({ bg: "#cfe2f3", cam: [0, 3, 20] });\nroom(scene, { palette: palettes.warm });';
    expect(kitBypass([page])).toBeNull();
    expect(kitBypass([kit(8) + '\nawait stage({ bg: "#cfe2f3", cam: [0, 3, 20] });\nstudio(scene);'])).toBeNull();
  });
  it("says both reasons in one finding", () => {
    const f = kitBypass([raw(14) + '\nawait stage({ bg: "#c9cdd3", cam: [3, 0, 12] });']);
    expect(f!.wrong).toMatch(/14 materials by hand/);
    expect(f!.wrong).toMatch(/flat colour/);
  });
  it("realism checklist names the flat backdrop", () => {
    expect(reviewPrompt("x", "anything-3d")).toMatch(/flat plain colour backdrop/);
  });
  it("does not count the kit's own file or comments", () => {
    expect(kitBypass(["// new THREE.MeshStandardMaterial( is not allowed\n" + kit(3)])).toBeNull();
  });
  it("parses stage options with nested braces and recognises aliased room/studio/outdoor scenes", () => {
    expect(kitBypass([kit(8) + '\nawait stage({ fog: { near: 5 }, bg: "#c9cdd3", cam: [0, 2, 10] });'])!.wrong).toMatch(/flat colour/);
    expect(kitBypass([kit(8) + '\nawait stage({ bg: "#cfe2f3", cam: [0, 3, 20] });\nroom(world.scene, { palette: palettes.warm });'])).toBeNull();
  });
});

describe("kit 2 materials and logos", () => {
  const raw = (n: number) => Array.from({ length: n }, (_, i) => `const m${i} = new THREE.MeshStandardMaterial({ color: "#fff" });`).join("\n");
  it("kitBypass counts paint and chrome as kit materials", () => {
    const paint = Array.from({ length: 3 }, (_, i) => `const p${i} = mat.paint("#f39c12");`).join("\n") + `\nconst c = mat.chrome();`;
    expect(kitBypass([raw(7) + paint])).toBeNull();
  });
  it("the anything-3d review flags a visible brand logo or name", () => {
    expect(reviewPrompt("a truck", "anything-3d")).toContain("brand logo or name");
    expect(reviewPrompt("a truck")).not.toContain("brand logo or name");
  });
});


describe("redraw cost rules", () => {
  const f = (line: string, wrong = "no ferry") => ({ line, wrong, show: "a ferry" });
  it("asks for one batched edit and one still of the flagged lines", () => {
    expect(redrawPrompt([f("n01")])).toMatch(/one edit per file/);
    expect(redrawPrompt([f("n01")])).toMatch(/single still of only the flagged lines/);
  });
  it("sees no progress only when no flagged line cleared", () => {
    expect(noProgress([f("n01"), f("n02")], [f("n01"), f("n02")])).toBe(true);
    expect(noProgress([f("n01"), f("n02")], [f("n01")])).toBe(false);
    expect(noProgress([f("n01")], [f("n03")])).toBe(false);
    expect(noProgress([f("kit")], [f("kit")])).toBe(false);
  });
  it("drops faults that only say two stills look alike", () => {
    expect(dropMotionOnly([f("n05", "The barrel looks the same in both pictures"), f("n06")])).toEqual([f("n06")]);
  });
});

describe("the script editor", () => {
  it("the script editor checks the hook is answered late and never pads", () => {
    for (const re of [/answered/, /which question/, /But.*So/, /Series.*tease|tease/, /ceiling/]) expect(scriptReviewPrompt).toMatch(re);
    expect(scriptReviewPrompt).not.toMatch(/aim at the middle|closing question|worse or closer/);
    expect(scriptReviewPrompt).not.toContain("60 seconds or more");
  });
});

describe("what the USB-C script got wrong", () => {
  it("the editor judges where the answer is first given, not where it is repeated", () => {
    expect(scriptReviewPrompt).toContain("the FIRST line after which a viewer knows the answer");
  });
  it("the editor wants the moment before the question, and cuts a claim with no source", () => {
    expect(scriptReviewPrompt).toContain("A bare question with no moment before it");
    expect(scriptReviewPrompt).toContain("lists under Gaps");
    for (const s of ["holds for only some", "a later line contradicts", "says whose", "what goes wrong for the person", "never built up to"]) expect(scriptReviewPrompt).toContain(s);
  });
  it("the explainer's writer is told both", () => {
    const p = PROMPTS.treatment();
    expect(p).toContain("A bare question is not a hook");
    expect(p).toContain("A later line that only repeats the answer does not count");
  });
});

describe("one question, one answer", () => {
  it("the editor wants one hook question and no repeated answer", () => {
    expect(scriptReviewPrompt).toContain("asks one question only");
    expect(scriptReviewPrompt).toContain("says the answer again is cut");
  });
  it("the explainer's writer is told both", () => {
    const p = PROMPTS.treatment();
    expect(p).toContain("The hook asks one question only");
    expect(p).toContain("Say the answer once");
  });
});

// The owner's reference reels (2026-12-25): a ladder is held by a thing that visibly fails, so its editor judges the chain.
describe("the ladder's editor", () => {
  it("reads the turns, wants failures a viewer sees and links between them, and keeps the truth checks", () => {
    for (const s of ["input/turns.json", "Does line 1 already say the first failure", "tank air is too slow", "what the last fix left weak", "more than 3 lines in a row", "holds for only some", "lists under Gaps"]) expect(ladderReviewPrompt).toContain(s);
    for (const s of ["A bare question with no moment before it", "about a third of lines", "the FIRST line after which a viewer knows"]) expect(ladderReviewPrompt).not.toContain(s);
    expect(scriptReviewPrompt).not.toContain("turns.json");
  });
  it("numbers its checks 1 to 11 like the explainer's", () => {
    for (const p of [ladderReviewPrompt, scriptReviewPrompt]) expect([...p.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});

// Found on a Wi-Fi script: "each router takes its own channel", though neighbours often share one; the fact sheet had already
// narrowed it, so the editor passed it.
describe("a fix told as if it always works", () => {
  it("the editor judges against the real world, not only the fact sheet", () => {
    expect(scriptReviewPrompt).toContain("facts.md can be too narrow itself");
    expect(scriptReviewPrompt).toContain("what happens when it does not");
  });
  it.each([undefined, "ladder"] as const)("the writer is told too, shape %s", (shape) => {
    const p = PROMPTS.treatment(undefined, shape ? { shape, niche: "tech" } : undefined);
    expect(p).toContain("what happens when it does not");
    expect(p).toContain("never narrow a fact to fit the picture");
  });
});

describe("faults the owner kept finding", () => {
  it("are named to the checker and to the one who draws", () => {
    for (const p of [reviewPrompt("x", "realistic-3d"), PROMPTS.look("realistic-3d", "ladder", 3)]) expect(p).toContain(SEEN_FAULTS);
    expect(reviewPrompt("x", "realistic-3d")).toContain("input/notes.md");
  });
});

describe("the look checklist", () => {
  it("holds Cutaway 3D and Realistic 3D to the look checklist", () => {
    for (const s of ["cutaway-3d", "realistic-3d"] as const) {
      expect(reviewPrompt("fans", s)).toContain(LOOK_FAULTS);
      expect(PROMPTS.build(false, s, undefined, 3)).toContain(LOOK_FAULTS);
    }
    expect(reviewPrompt("fans", "cartoon-3d")).not.toContain(LOOK_FAULTS);
    expect(PROMPTS.build(false, "cartoon-3d", undefined, 3)).not.toContain(LOOK_FAULTS);
    expect(reviewPrompt("fans", "cutaway-3d")).not.toMatch(/flat-colour box|close cartoon face/);
  });
});

describe("a check's answer is read whole, as the prompts ask for it (bug C)", () => {
  const item = { line: "s01", wrong: "a phone under water", show: "put it on land" };
  const list = JSON.stringify([item]);
  const ok = (text?: string) => ({ ok: true as const, ...(text !== undefined && { text }) });
  it("reads a plain list and a list in one json block, the two forms 202 real answers came in", () => {
    expect(checkResult(ok("[]"))).toEqual({ status: "passed", findings: [] });
    expect(checkResult(ok(list))).toEqual({ status: "found", findings: [item] });
    expect(checkResult(ok(`  \n${list}\n `))).toEqual({ status: "found", findings: [item] });
    expect(checkResult(ok("```json\n[]\n```"))).toEqual({ status: "passed", findings: [] });
    expect(checkResult(ok(`\`\`\`\n${list}\n\`\`\``))).toEqual({ status: "found", findings: [item] });
  });
  it("never takes a list out of an object it was wrapped in", () => {
    for (const text of ['{"faults":[]}', `{"faults":${list}}`, `{"result":{"items":${list}}}`, "{}"]) expect(checkResult(ok(text)).status).toBe("malformed");
  });
  it("never takes one of several lists, or a list with words before or after it", () => {
    for (const text of [`[] ${list}`, `${list}\n[]`, `Here is my answer: ${list}`, "[]\nAll the shots read clearly.", "Shot [s01] is fine. Answer: []", "```json\n[]\n```\nDone.", "```json\n[]\n```\n```json\n[]\n```"]) expect(checkResult(ok(text)).status).toBe("malformed");
  });
  it("calls broken, empty, wrongly shaped and refusing answers malformed, never passed", () => {
    for (const text of ['[{"line":"s01",', "", "   ", undefined, '[{"shot":"s01","problem":"x"}]', '[{"line":"s01","wrong":"","show":"x"}]', "[1, 2]", '"[]"', "I can't help with that.", "null"]) {
      const r = checkResult(ok(text));
      expect(r.status).toBe("malformed");
      expect(r.findings).toEqual([]);
    }
  });
  it("keeps the earlier fault an answer says it repeats", () => {
    expect(checkResult(ok('[{"line":"s01","wrong":"w","show":"s","was":"f2"}]')).findings).toEqual([{ line: "s01", wrong: "w", show: "s", was: "f2" }]);
  });
  it("names a failed, timed-out or limited call, and never calls it passed", () => {
    expect(checkResult({ ok: false, limit: false, message: "engine crashed" })).toEqual({ status: "failed", findings: [], message: "engine crashed" });
    expect(checkResult({ ok: false, limit: false, message: "Claude Code took too long and was stopped." }).status).toBe("timed-out");
    expect(checkResult({ ok: false, limit: true }).status).toBe("failed");
  });
});

describe("what a check of the fixed storyboard says of the earlier faults", () => {
  const a = { line: "s01", wrong: "a phone under water", show: "put it on land" };
  const b = { line: "s03", wrong: "the cable floats", show: "lay it on the seabed" };
  const fixedA = { was: "f1", fixed: "the phone is now in a hand on the beach" };
  const fixedB = { was: "f2", fixed: "the cable lies on the seabed" };
  it("calls an earlier fault put right only when the check says so and nothing on its shot may be it", () => {
    expect(settle([a, b], [], [fixedA, fixedB])).toEqual({ fixed: [a, b], unsure: [] });
    expect(settle([a, b], [{ line: "s02", wrong: "a new fault", show: "x" }], [fixedA, fixedB])).toEqual({ fixed: [a, b], unsure: [] });
  });
  it("never calls a fault put right when the check says nothing of it", () => {
    // 2026-12-22: the real check left out every id; silence is no evidence.
    expect(settle([a, b], [], [fixedA])).toEqual({ fixed: [a], unsure: [b] });
    expect(settle([a, b], [])).toEqual({ fixed: [], unsure: [a, b] });
  });
  it("keeps an earlier fault open when the answer names it, even in other words, and even if it also says put right", () => {
    expect(settle([a, b], [{ line: "s01", wrong: "the handset is still in the sea", show: "x", was: "f1" }], [fixedB])).toEqual({ fixed: [b], unsure: [] });
    expect(settle([a], [{ line: "s01", wrong: "the handset is still in the sea", show: "x", was: "f1" }], [fixedA])).toEqual({ fixed: [], unsure: [] });
  });
  it("keeps an earlier fault open when the answer repeats its words, with a changed fix", () => {
    expect(settle([a], [{ ...a, wrong: " A phone under water ", show: "something else" }], [fixedA])).toEqual({ fixed: [], unsure: [] });
  });
  it("does not take a fault repeated in the same words for a rewording of another fault on that shot", () => {
    const c = { line: "s01", wrong: "the cable floats", show: "lay it down" };
    expect(settle([a, c], [{ ...a }], [{ was: "f2", fixed: "laid down" }])).toEqual({ fixed: [c], unsure: [] });
  });
  it("calls an earlier fault unsure, not put right, when its shot has a fault in other words that names no earlier one", () => {
    expect(settle([a, b], [{ line: "s01", wrong: "the handset is still in the sea", show: "x" }], [fixedA, fixedB])).toEqual({ fixed: [b], unsure: [a] });
    expect(settle([a], [{ line: "s01", wrong: "other words", show: "x", was: "f9" }], [fixedA])).toEqual({ fixed: [], unsure: [a] });
  });
  // The brake film of 2026-12-22, in the words its two checks really used.
  const twoPlaces = { line: "s06", kind: "place" as const, wrong: "One wide frame holds the pedal with its foot arrow and the wheel brake with its glowing disc.", show: "Show one place: the wheel brake under the wheel arch." };
  const noPush = { line: "s06", kind: "cause" as const, wrong: "Line n06 says 'a light push', but the shot shows only a disc, a wheel arch and an arrow.", show: "Show the push." };
  it("keeps a fault open when the check finds one of the same kind on its shot in other words, without its id", () => {
    const reworded = { line: "s06", kind: "place" as const, wrong: "The pedal in the cabin and the caliper at the wheel share one picture.", show: "Keep to the wheel." };
    expect(settle([twoPlaces], [reworded], [{ was: "f1", fixed: "moved to the wheel" }])).toEqual({ fixed: [], unsure: [] });
  });
  it("calls a fault put right beside a new one of another kind on its shot, and unsure when either has no kind", () => {
    expect(settle([noPush], [twoPlaces], [{ was: "f1", fixed: "a small foot arrow now presses the pedal" }])).toEqual({ fixed: [noPush], unsure: [] });
    const noKind = { line: twoPlaces.line, wrong: twoPlaces.wrong, show: twoPlaces.show };
    expect(settle([noPush], [noKind], [{ was: "f1", fixed: "a small foot arrow now presses the pedal" }])).toEqual({ fixed: [], unsure: [noPush] });
  });
});

describe("the check of a fixed storyboard answers for every earlier fault", () => {
  it("reads a verdict per id beside the faults, and the kinds it names", () => {
    const text = JSON.stringify([
      { was: "f1", line: "s07", fixed: "the release now stays at the wheel" },
      { was: "f2", line: "s03", kind: "place", wrong: "still pans from the cylinder to the caliper", show: "end the hose at the frame's edge" },
      { line: "s04", kind: "state", wrong: "the disc slows before n05", show: "hold it at full speed" },
    ]);
    expect(checkResult({ ok: true, text }, 12, true)).toEqual({
      status: "found",
      findings: [
        { was: "f2", line: "s03", kind: "place", wrong: "still pans from the cylinder to the caliper", show: "end the hose at the frame's edge" },
        { line: "s04", kind: "state", wrong: "the disc slows before n05", show: "hold it at full speed" },
      ],
      cleared: [{ was: "f1", line: "s07", fixed: "the release now stays at the wheel" }],
    });
  });
  it("passes when every earlier fault is put right and nothing new is found", () => {
    expect(checkResult({ ok: true, text: '[{"was":"f1","fixed":"done"}]' }, 12, true)).toEqual({ status: "passed", findings: [], cleared: [{ was: "f1", fixed: "done" }] });
  });
  it("never takes an item that says what is wrong for a fault put right, and calls such an answer malformed", () => {
    expect(checkResult({ ok: true, text: '[{"was":"f1","fixed":"done","wrong":"but the pedal still shows"}]' }, 12, true).status).toBe("malformed");
    expect(checkResult({ ok: true, text: '[{"was":"f1"}]' }, 12, true).status).toBe("malformed");
  });
  it("leaves out a kind it does not know, never failing the check over it", () => {
    expect(parseFindings('[{"line":"s02","kind":"vibes","wrong":"w","show":"s"}]')).toEqual([{ line: "s02", wrong: "w", show: "s" }]);
  });
  it("judges processes and claims marked unsure", () => {
    expect(storyboardReviewPrompt).toContain('- process: a process in "processes" passes through the wrong parts or in the wrong order, goes the wrong way, has the wrong driver, or cannot happen in real life;');
    expect(storyboardReviewPrompt).toContain('A claim marked [unsure] that you cannot confirm is reported too, as kind facts, its wrong starting "unsure:".');
    expect(parseFindings('[{"line":"s01","kind":"process","wrong":"x","show":"y"}]')).toEqual([{ line: "s01", kind: "process", wrong: "x", show: "y" }]);
  });
  it("does not let a first check answer with verdicts", () => {
    expect(checkResult({ ok: true, text: '[{"was":"f1","fixed":"done"}]' }).status).toBe("malformed");
  });
});

describe("an answer that names its thing", () => {
  it("reads name as line, as an object check answered (heart film 8c645736)", async () => {
    const { parseFindings } = await import("@/server/mango/review");
    expect(parseFindings('[{"name":"heart-open","wrong":"no valve can be seen","show":"pale rings between the rooms"}]')).toEqual([
      { line: "heart-open", wrong: "no valve can be seen", show: "pale rings between the rooms" },
    ]);
    expect(parseFindings('[{"wrong":"no valve can be seen","show":"x"}]')).toBeNull(); // still nothing to say where
  });
});
