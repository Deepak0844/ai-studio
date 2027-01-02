import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { boardFor, blueprintNotes, KEEP_ENDS, keepShotFields, motionMeasured, parseStoryboard, PART_BUILDS, placeLayers, PART_HOLDS, runsThroughCut, SHOT_RULES, shotSummary, shotTimes, storyboardProblems, textLimits, turnNotes, type Shot } from "@/server/mango/storyboard";
import { parseFlatBoard } from "@/server/mango/flat-board";
import { storyboardFix, storyboardTask } from "@/server/mango/prompts";
import { FAULT_KINDS, storyboardReviewPrompt } from "@/server/mango/review";

const shot = (o: Partial<Shot> = {}): Shot => ({ id: "s01", line: "n01", type: "cutaway", framing: "medium", place: "seabed", shows: "a cable", startState: "cable resting", action: "light pulse enters", endState: "pulse exits", moves: ["flow"], causes: "light goes down the glass", parts: ["cable"], headline: "", labels: ["Glass"], learns: "the cable carries light", ...o });
const board = (shots: Shot[]) => JSON.stringify({ world: { who: "a caller", start: "home", end: "across the sea", places: "cable on the seabed" }, shots });
const check = (shots: Shot[], lines = ["n01"]) => storyboardProblems(board(shots), lines, ["cable"]);

describe("storyboard", () => {
  it("passes a whole board", () => {
    expect(check([shot()])).toEqual([]);
    expect(parseStoryboard(board([shot()]))?.shots).toHaveLength(1);
  });
  it("names a missing or unreadable file", () => {
    for (const text of [null, "not json", "{}"]) {
      expect(parseStoryboard(text)).toBeNull();
      expect(storyboardProblems(text, ["n01"], [])[0]).toMatch(/^film\/STORYBOARD\.json: /);
    }
  });
  it("takes a full description: a long one is no reason to fail a paid run", () => {
    const long = "the sensor is at the front of the car and its wire runs back to the wheel. ".repeat(6);
    const text = JSON.stringify({ world: { who: "a", start: "b", end: "c", places: long }, shots: [shot({ shows: long, causes: long, learns: long, place: long })] });
    expect(storyboardProblems(text, ["n01"], ["cable"])).toEqual([]);
  });
  it("names a line with no shot", () => {
    expect(check([shot()], ["n01", "n02"]).join()).toContain("n02");
  });
  const wheel = (o: object = {}) => ({ name: "wheel", what: "a ring with a hub and three spokes", size: [0.4, 0.4, 0.1], parts: [{ name: "rim", on: "ground", shape: "torus" }, { name: "hub", on: "rim", shape: "disc" }], moves: [{ name: "spin", part: "rim", how: "turn", what: "about its centre" }], ...o });
  const withObjects = (objects: object[]) => storyboardProblems(JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots: [shot({ parts: ["wheel"] })] }), ["n01"], ["cable", "person"]).join();
  it("takes a listed object with its parts, joins and moves", () => {
    expect(withObjects([wheel()])).toBe("");
  });
  it("refuses a shot that uses an object nobody listed", () => {
    expect(check([shot({ parts: ["rocket"] })]).join()).toContain("rocket");
  });
  it("refuses a part joined to a part that does not exist", () => {
    expect(withObjects([wheel({ parts: [{ name: "rim", on: "axle", shape: "torus" }] })])).toContain("axle");
  });
  it("refuses parts that hold each other and never reach the ground", () => {
    expect(withObjects([wheel({ parts: [{ name: "rim", on: "hub", shape: "torus" }, { name: "hub", on: "rim", shape: "disc" }] })])).toContain("ground");
  });
  it("refuses a move of a part the object does not have", () => {
    expect(withObjects([wheel({ moves: [{ name: "spin", part: "fan", how: "turn", what: "" }] })])).toContain("fan");
  });
  it("refuses a thirteenth object, a name used twice and a name the app already has", () => {
    expect(withObjects(Array.from({ length: 13 }, (_, i) => wheel({ name: i ? `wheel-${i}` : "wheel" })))).toContain("objects");
    expect(withObjects([wheel(), wheel()])).toContain("twice");
    expect(withObjects([wheel(), wheel({ name: "cable" })])).toContain("cable");
  });
  const three = () => JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects: Array.from({ length: 3 }, (_, i) => wheel({ name: i ? `wheel-${i}` : "wheel" })), shots: [shot({ parts: ["wheel"] })] });
  it("refuses a third object to build", () => {
    expect(storyboardProblems(three(), ["n01"], []).join()).toContain("at most 2");
  });
  it("does not count kept objects toward the limit", () => {
    expect(storyboardProblems(three(), ["n01"], [], ["wheel", "wheel-1"]).join()).not.toContain("objects to build");
  });
  it("refuses a person to be built from shapes: the ready person is used", () => {
    for (const person of [wheel({ name: "driver" }), wheel({ name: "car-driver" }), wheel({ what: "A ready person from the people kit, seated" })]) expect(withObjects([person])).toContain('"person"');
    expect(withObjects([wheel(), wheel({ name: "driver-gear" })])).toBe("");
  });
  it("refuses a second shot for one line: too fast to follow with the sound off", () => {
    expect(check([shot(), shot({ id: "s02" })]).join()).toContain("one shot");
  });
  it("accepts optional mute-first state fields (startState, action, endState, effect)", () => {
    const s = shot({ startState: "cover closed", action: "flaps open and bag swells", endState: "bag full", effect: "glow-dots" });
    expect(check([s])).toEqual([]);
    const parsed = parseStoryboard(board([s]));
    expect(parsed?.shots[0]?.startState).toBe("cover closed");
    expect(parsed?.shots[0]?.endState).toBe("bag full");
  });
  it("requires startState, action and endState on new boards while still parsing legacy ones", () => {
    const legacy = shot();
    delete legacy.startState;
    delete legacy.action;
    delete legacy.endState;
    expect(parseStoryboard(board([legacy]))?.shots).toHaveLength(1);
    const faults = check([legacy]).join();
    expect(faults).toContain("startState");
    expect(faults).toContain("action");
    expect(faults).toContain("endState");
  });
  it("refuses three consecutive shots with the same framing", () => {
    const repeated = [
      shot({ id: "s01", line: "n01", framing: "close-up" }),
      shot({ id: "s02", line: "n02", framing: "close-up" }),
      shot({ id: "s03", line: "n03", framing: "close-up" }),
    ];
    expect(check(repeated, ["n01", "n02", "n03"]).join()).toContain("3 times in a row");
    const varied = [
      shot({ id: "s01", line: "n01", framing: "wide" }),
      shot({ id: "s02", line: "n02", framing: "close-up" }),
      shot({ id: "s03", line: "n03", framing: "close-up" }),
    ];
    expect(check(varied, ["n01", "n02", "n03"])).toEqual([]);
  });
  it("accepts part hex color lock and move direction, and rejects bad hex", () => {
    expect(withObjects([wheel({ parts: [{ name: "rim", on: "ground", shape: "torus", color: "#c9302c" }], moves: [{ name: "spin", part: "rim", how: "turn", direction: "clockwise around Z", what: "turns" }] })])).toBe("");
    expect(withObjects([wheel({ parts: [{ name: "rim", on: "ground", shape: "torus", color: "red" }] })])).toContain("color");
  });
  it("refuses a fourth label, a 25th shot, a second use of an id and shots out of line order", () => {
    expect(check([shot({ labels: ["a", "b", "c", "d"] })])).not.toEqual([]);
    expect(check(Array.from({ length: 25 }, (_, i) => shot({ id: `s${String(i + 1).padStart(2, "0")}` })))).not.toEqual([]);
    expect(check([shot(), shot()]).join()).toContain("s01");
    expect(check([shot({ line: "n02" }), shot({ id: "s02" })], ["n01", "n02"]).join()).toContain("order");
    expect(check([shot({ line: "n09" })]).join()).toContain("n09");
  });
  it("times each still late in its shot: a line runs to the next line's start", () => {
    const shots = [shot(), shot({ id: "s02" }), shot({ id: "s03", line: "n02" })];
    expect(shotTimes(shots, { n01: 0, n02: 5 }, 8)).toEqual([2.25, 4.75, 7.7]);
  });
  it("says how much text a shot has time for", () => {
    expect(textLimits([shot(), shot({ id: "s02", line: "n02" })], { n01: 3, n02: 1.2 })).toEqual([{ id: "s01", seconds: 3, maxChars: 22 }, { id: "s02", seconds: 1.2, maxChars: 0 }]);
  });
});

describe("storyboard v2: shot kinds, places and cards", () => {
  const object = { name: "fan", what: "a ceiling fan", size: [1, 0.3, 1], parts: [{ name: "shell", on: "ground", shape: "disc" }], moves: [] };
  const v2 = (o: Partial<Shot> = {}) => shot({ kind: "subject", place: "home", parts: ["fan"], ...o });
  const INDEX_PLACES = [...Object.keys(JSON.parse(readFileSync("engine-kit/anything-3d/starter-cutaway/places/index.json", "utf8"))), "plain"];
  const problems = (shots: Shot[], objects: object[] = [object], places: readonly string[] = INDEX_PLACES) => storyboardProblems(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots }), shots.map((x) => x.line), [], [], true, places).join();

  it("reads a storyboard written before v2 with no new problems", () => {
    expect(check([shot({ place: "the deep sea floor" })])).toEqual([]);
  });
  it("passes a whole v2 board, with a card shot that names no place", () => {
    const card = v2({ id: "s02", line: "n02", kind: "card", type: undefined, place: undefined, parts: [], card: { layout: "steps", items: ["Noise", "Quiet"] } });
    expect(problems([v2({ type: undefined, steps: ["mic", "chip"], people: false }), card])).toBe("");
  });
  it("asks a v2 shot for its kind, place and card", () => {
    expect(problems([v2({ kind: undefined })])).toContain("s01 has no kind");
    expect(problems([v2({ id: "s02", kind: "card" })])).toContain("s02 is a card shot with no card");
    expect(problems([v2({ place: undefined })])).toContain("s01 has no place");
    expect(problems([v2({ place: "the moon base" })])).toContain('s01 is in "the moon base"');
  });
  it("checks a shot's place against the places it was given, plain included", () => {
    expect(problems([v2({ place: "the moon base" })], [object], ["home", "kitchen", "plain"])).toContain('s01 is in "the moon base", which is not a place: give one of home, kitchen, plain');
    expect(problems([v2({ place: "plain" })])).not.toContain('is in "plain"');
    expect(problems([v2({ place: "the moon base" })], [object], [])).not.toContain("which is not a place");
  });
  it("refuses steps that are not 2 or 3", () => {
    expect(problems([v2({ steps: ["a"] })])).toContain("s01 has 1 steps: give 2 or 3");
    expect(problems([v2({ steps: ["a", "b", "c", "d"] })])).toContain("s01 has 4 steps");
  });
  it("treats an empty steps list as no steps", () => {
    expect(problems([v2({ steps: [] })])).not.toContain("steps: give 2 or 3");
  });
  it("needs the main subject built when a shot opens it", () => {
    expect(problems([v2({ parts: [] })], [])).toContain("no object is built for the subject shots");
  });
  it("sums a shot up in one line", () => {
    expect(shotSummary(v2({ shows: "the cup opens", steps: ["mic", "chip", "speaker"] }))).toBe("3D subject · home · the cup opens; mic → chip → speaker");
    expect(shotSummary(v2({ kind: "card", card: { layout: "steps", items: ["Noise", "Opposite", "Quiet"] } }))).toBe("card · Noise → Opposite → Quiet");
  });
});

describe("storyboard blueprints: where parts sit, moves that drive moves, and each object's state shot to shot", () => {
  // The rooftop tank is only a test case: the rules are the same for any topic.
  const tank = (o: { parts?: Array<Record<string, unknown>>; moves?: Array<Record<string, unknown>> } = {}) => ({
    name: "water-tank", what: "a blue tank on an orange stand with a float valve inside", size: [1.2, 2, 1.2],
    parts: o.parts ?? [
      { name: "stand", on: "ground", shape: "angle-iron frame", material: "painted steel", color: "#c0642a" },
      { name: "shell", on: "stand", at: "on the stand's top platform", shape: "ribbed cylinder, front cut open", material: "plastic" },
      { name: "water", on: "shell", at: "inside the shell, from its floor up", shape: "water body", material: "water" },
      { name: "inlet-pipe", on: "shell", at: "over the top rim at the back", shape: "pipe with elbows", material: "galvanised steel" },
      { name: "valve", on: "inlet-pipe", at: "the pipe's end inside the rim", shape: "brass valve body", material: "brass" },
      { name: "arm", on: "valve", at: "the valve's pivot pin", shape: "thin rod", material: "steel" },
      { name: "float", on: "arm", at: "the arm's free end", shape: "hollow ball", material: "plastic" },
      { name: "outlet-pipe", on: "shell", at: "low on the front-right side wall", shape: "pipe bending down past the stand", material: "galvanised steel" },
    ],
    moves: o.moves ?? [
      { name: "fill", part: "water", how: "grow", what: "the level rises from the floor to just under the rim" },
      { name: "float-rise", part: "float", how: "slide", follows: "fill", what: "rides on the surface" },
      { name: "arm-lift", part: "arm", how: "turn", follows: "float-rise", what: "about the pivot pin, up" },
      { name: "valve-shut", part: "valve", how: "slide", follows: "arm-lift", what: "the plunger closes the nozzle" },
    ],
  });
  const at = (id: string, line: string, o: Partial<Shot> = {}) => shot({ id, line, kind: "subject", place: "rooftop", parts: ["water-tank"], ...o });
  const shots = () => [
    at("s01", "n01", { kind: "place", framing: "wide", parts: ["water-tank/outlet-pipe"], state: { "water-tank": { fill: [0.2, 0.2] } } }),
    at("s02", "n02", { state: { "water-tank": { fill: [0.2, 0.6] } } }),
    at("s03", "n03", { framing: "close-up", parts: ["water-tank/float", "water-tank/valve"], state: { "water-tank": { fill: [0.6, 1] } } }),
  ];
  const problems = (list: Shot[], objects: object[] = [tank()], saved: string[] = [], topic: string | null = "system") =>
    storyboardProblems(JSON.stringify({ ...(topic && { topic }), world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots: list }), list.map((x) => x.line), ["cable"], saved).join("\n");

  it("passes a whole tank board: placed parts, a chain of driven moves, states that carry on", () => {
    expect(problems(shots())).toBe("");
    expect(parseStoryboard(JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [tank()], shots: shots() }))?.shots[1]?.state).toEqual({ "water-tank": { fill: [0.2, 0.6] } });
  });
  it("asks where a new object's part sits on what holds it", () => {
    const parts = tank().parts.map((p) => (p.name === "valve" ? { ...p, at: undefined } : p));
    expect(problems(shots(), [tank({ parts })])).toContain("water-tank: valve is on inlet-pipe but does not say where (at)");
  });
  it("does not ask that of a kept object or of a board written before v2", () => {
    const parts = tank().parts.map((p) => ({ ...p, at: undefined }));
    expect(problems(shots(), [tank({ parts })], ["water-tank"])).not.toContain("(at)");
    expect(problems(shots().map((s) => ({ ...s, kind: undefined })), [tank({ parts })], [], null)).not.toContain("(at)");
  });
  it("refuses a move that follows a move the object does not have, itself, or a circle", () => {
    const moves = (follows: string[]) => tank().moves.map((m, i) => (i === 0 ? { ...m, follows: follows[0] } : i === 1 ? { ...m, follows: follows[1] } : m));
    expect(problems(shots(), [tank({ moves: moves(["", "pump"]).map((m) => (m.follows === "" ? { ...m, follows: undefined } : m)) })])).toContain('water-tank: float-rise follows "pump": give the name of one of its own moves');
    expect(problems(shots(), [tank({ moves: moves(["fill", "fill"]) })])).toContain("water-tank: fill follows itself");
    expect(problems(shots(), [tank({ moves: moves(["arm-lift", "fill"]) })])).toContain("water-tank: fill, float-rise, arm-lift drive each other in a circle");
  });
  it("refuses a state for an object the shot does not show, or for a move it does not have", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { parts: ["cable"], state: { "water-tank": { fill: [0.6, 1] } } })])).toContain("s03 gives a state for water-tank, which it does not show");
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 1], spin: [0, 1] } } })])).toContain('s03 gives a state for "spin", which is not a move of water-tank');
  });
  it("asks for the move that drives a driven one", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 1], "float-rise": [0.6, 1] } } })])).toContain("s03: float-rise follows fill: give only fill's state");
  });
  it("names a shot that starts an object where the one before did not leave it", () => {
    const list = [...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.2, 1] } } })];
    expect(problems(list)).toContain("s03 starts water-tank fill at 0.2, but s02 left it at 0.6");
    expect(problems(list.map((s) => (s.id === "s03" ? { ...s, jump: "the next morning, after the taps drew water" } : s)))).toBe("");
  });
  it("names a shot that shows an object again without its state", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03")])).toContain("s03 shows water-tank but gives no state for fill, which s02 left at 0.6");
  });
  it("asks a new board's first shot of a moving object for its state", () => {
    expect(problems([at("s01", "n01", { state: undefined })])).toContain("s01 shows water-tank but gives no state: give fill at the shot's start and end");
    expect(problems([at("s01", "n01", { kind: "card", parts: ["water-tank"], card: { layout: "steps", items: ["a", "b"] }, place: undefined })])).not.toContain("gives no state");
  });
  it("never fails a film for a gap left after the fix: the check without soft notes passes, and the owner is shown them", () => {
    const list = [...shots().slice(0, 2), at("s03", "n03")];
    const text = JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [tank()], shots: list });
    expect(storyboardProblems(text, ["n01", "n02", "n03"], [], [], false)).toEqual([]);
    expect(blueprintNotes(parseStoryboard(text)!)).toEqual(["s03 shows water-tank but gives no state for fill, which s02 left at 0.6"]);
  });
  it("never fails a film over a blueprint field either: a broken move name in a state is a note", () => {
    const list = [...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 1], spin: [0, 1] } } })];
    const text = JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [tank()], shots: list });
    expect(storyboardProblems(text, ["n01", "n02", "n03"], [], [], false)).toEqual([]);
    expect(blueprintNotes(parseStoryboard(text)!).join()).toContain('"spin"');
  });
  it("reads a storyboard whose blueprint fields break their form (the brake film: a follows written as a sentence)", () => {
    const moves = [...tank().moves, { name: "drain", part: "water", how: "grow", follows: "the tap's opening: water leaves as it opens", what: "" }];
    const parts = tank().parts.map((p) => (p.name === "valve" ? { ...p, material: "cast brass, polished, with a chrome nozzle and a fibre washer ".repeat(3) } : p));
    const list = [...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 1.2] } } })];
    const text = JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [{ ...tank({ moves, parts }), unsure: Array.from({ length: 20 }, (_, i) => `guess ${i}`) }], shots: list });
    const board = parseStoryboard(text);
    expect(board?.shots[2]?.state?.["water-tank"]?.fill).toBeUndefined(); // 1.2 is not quietly made 1: left out, with a note
    expect(blueprintNotes(board!).join()).toContain("s03 gives water-tank fill as [0.6,1.2], which is outside 0 to 1: left out");
    expect(board?.objects[0]?.unsure).toHaveLength(12);
    expect(storyboardProblems(text, ["n01", "n02", "n03"], [], [], false)).toEqual([]);
    expect(blueprintNotes(board!).join()).toContain('water-tank: drain follows "the tap\'s opening');
  });
  it("takes a move driven by another object's move as object/move, and keeps the driven move's own state", () => {
    const tap = { name: "tap", what: "a tap", size: [0.1, 0.1, 0.1], parts: [{ name: "body", on: "ground", shape: "spout" }, { name: "handle", on: "body", at: "on top", shape: "lever" }], moves: [{ name: "open", part: "handle", how: "turn", what: "" }] };
    const moves = [...tank().moves, { name: "drain", part: "water", how: "grow", follows: "tap/open", what: "" }];
    const list = [...shots().slice(0, 2), at("s03", "n03", { parts: ["water-tank", "tap"], state: { "water-tank": { fill: [0.6, 1], drain: [0, 0.5] }, tap: { open: [0, 1] } } })];
    const text = JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [tank({ moves }), tap], shots: list });
    expect(blueprintNotes(parseStoryboard(text)!)).toEqual([]);
    expect(blueprintNotes(parseStoryboard(text.replace("tap/open", "tap/close"))!).join()).toContain('drain follows "tap/close"');
  });
  it("says when a shot changes a move too little to see, but not when it holds it still", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 0.75] } } })])).toContain("s03: water-tank fill changes only 0.15 (0.6 to 0.75), too small to see");
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { state: { "water-tank": { fill: [0.6, 0.6] } } })])).toBe("");
  });
  const wheel = { name: "wheel", what: "a bicycle wheel", size: [0.7, 0.7, 0.1], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [{ name: "spin", part: "rim", how: "turn", runs: true, what: "keeps turning" }] };
  it("takes a running move whose state is its speed: a wheel that slows a little is no fault, and it is read back", () => {
    const list = [at("s01", "n01", { parts: ["wheel"], state: { wheel: { spin: [1, 0.9] } } })];
    const text = JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [wheel], shots: list });
    expect(parseStoryboard(text)?.objects[0]?.moves[0]?.runs).toBe(true);
    expect(blueprintNotes(parseStoryboard(text)!)).toEqual([]);
  });
  it("lets a cut through when the object was still running as the shot before ended, and only then", () => {
    const list = [at("s01", "n01", { parts: ["wheel"], state: { wheel: { spin: [1, 0.5] } } }), at("s02", "n02", { parts: ["wheel"], state: { wheel: { spin: [0.5, 0] } } }), at("s03", "n03", { parts: ["wheel"], state: { wheel: { spin: [0, 0] } } })];
    const fault = (to: string, from: string) => `SHOT ${to}: at the cut from ${from}, wheel jumps (a part moves 30% of its size): start each of its moves where ${from} left it`;
    expect(runsThroughCut(fault("s02", "s01"), list, [wheel as never])).toBe(true);
    expect(runsThroughCut(fault("s03", "s02"), list, [wheel as never])).toBe(false); // stopped: a jump is a jump
    expect(runsThroughCut(fault("s02", "s01").replace("wheel jumps", "water-tank jumps"), list, [wheel as never])).toBe(false);
  });
  it("holds movement to its cut jumps and to what is wrong at a shot's start or middle, never to the framing of its end", () => {
    const list = [at("s01", "n01", { parts: ["wheel"], state: { wheel: { spin: [1, 0.5] } } }), at("s02", "n02", { parts: ["wheel"], state: { wheel: { spin: [0, 0] } }, jump: "later that day" }), at("s03", "n03", { parts: ["wheel"], state: { wheel: { spin: [0, 0] } } })];
    const said = [
      "SHOT s03: at the start of the shot only 10% of the focus is in the picture: keep what the shot is about in the picture from its first frame to its last (start it in view, or move the camera with it)",
      "SHOT s01: in the middle of the shot the label \"Rim\" points outside the picture: show it only while its part is in view",
      "SHOT s03: the focus is too small to read on a phone (20% of the width, 10% of the height): move the camera closer", // the end's framing: stills only
      "SHOT s03: at the cut from s02, wheel jumps (a part moves 30% of its size): start each of its moves where s02 left it",
      "SHOT s02: at the cut from s01, wheel jumps (a part moves 30% of its size): start each of its moves where s01 left it", // s02 says time has passed
    ];
    expect(motionMeasured(said, list, [wheel as never])).toEqual([said[0], said[1], said[3]]);
    const moving = ["SHOT s01: as it moves, wheel/rim changes 75% of the way through, but only 5% of it can be seen then: keep it in plain view"];
    expect(motionMeasured(moving, list, [wheel as never])).toEqual(moving);
    const calm = "SHOT s01: the opening is calm: only 0% of what goes on to change has begun by 1.5 s";
    expect(motionMeasured([calm], list, [wheel as never])).toEqual([calm]);
  });
  it("takes a part of an object as object/part and refuses one it does not have", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { parts: ["water-tank/lid"], state: { "water-tank": { fill: [0.6, 1] } } })])).toContain('s03 uses the part "water-tank/lid", which is not in objects');
    expect(problems([...shots(), at("s04", "n04", { kind: "place", parts: ["cable/core"] })])).toContain('s04 uses the part "cable/core"');
  });
});

describe("storyboard blueprints: moves another object drives (bug A)", () => {
  // A brake: the lever's pull drives the cable's tug, which drives the caliper's squeeze. Only the lever's pull leads.
  const thing = (name: string, moves: Array<Record<string, unknown>>) => ({ name, what: `a ${name}`, size: [0.2, 0.2, 0.2], parts: [{ name: "body", on: "ground", shape: "block", material: "steel" }], moves });
  const lever = (follows?: string) => thing("lever", [{ name: "pull", part: "body", how: "turn", ...(follows && { follows }), what: "toward the grip" }]);
  const cable = thing("cable-run", [{ name: "tug", part: "body", how: "slide", follows: "lever/pull", what: "along the housing" }]);
  const caliper = (follows = "lever/pull") => thing("caliper", [{ name: "squeeze", part: "body", how: "slide", follows, what: "pads close on the rim" }, { name: "pad-press", part: "body", how: "slide", follows: "squeeze", what: "pads touch" }]);
  const at = (id: string, line: string, o: Partial<Shot>) => shot({ id, line, kind: "subject", place: "street", ...o });
  const notes = (objects: object[], shots: Shot[]) => blueprintNotes(parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots }))!);

  it("still asks an independent move for its state", () => {
    expect(notes([lever()], [at("s01", "n01", { parts: ["lever"] })])).toEqual(["s01 shows lever but gives no state: give pull at the shot's start and end (0 is rest, 1 is done)"]);
    expect(notes([lever()], [at("s01", "n01", { parts: ["lever"], state: { lever: { pull: [0, 1] } } })])).toEqual([]);
  });
  it("asks no state of a move another object drives: the driving move's state places it", () => {
    expect(notes([lever(), caliper()], [at("s01", "n01", { parts: ["lever", "caliper"], state: { lever: { pull: [0, 1] } } })])).toEqual([]);
  });
  it("takes the driving object's state in a shot that shows only the driven one", () => {
    expect(notes([lever(), caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 1] } } })])).toEqual([]);
  });
  it("still takes a driven move's own state, as before", () => {
    expect(notes([lever(), caliper()], [at("s01", "n01", { parts: ["caliper"], state: { caliper: { squeeze: [0, 1] } } })])).toEqual([]);
  });
  it("names a driven move that has no state from anywhere, and says which move drives it", () => {
    expect(notes([lever(), caliper()], [at("s01", "n01", { parts: ["caliper"] })])).toEqual(["s01 shows caliper but gives no state: give squeeze (or lever pull, which drives it) at the shot's start and end (0 is rest, 1 is done)"]);
  });
  it("follows a chain of drives across objects to the move that leads it", () => {
    const objects = [lever(), cable, caliper("cable-run/tug")];
    expect(notes(objects, [at("s01", "n01", { parts: ["caliper", "cable-run"], state: { lever: { pull: [0, 1] } } })])).toEqual([]);
    expect(notes(objects, [at("s01", "n01", { parts: ["caliper"] })]).join()).toContain("give squeeze (or lever pull, which drives it)");
  });
  it("carries the leading move's state from shot to shot even where its object is not shown", () => {
    const list = [at("s01", "n01", { parts: ["lever"], state: { lever: { pull: [0, 0.5] } } }), at("s02", "n02", { parts: ["caliper"], state: { lever: { pull: [0.2, 1] } } })];
    expect(notes([lever(), caliper()], list)).toEqual(["s02 starts lever pull at 0.2, but s01 left it at 0.5: start it there, or say in jump why time has passed"]);
  });
  it("treats a move that follows a move nobody has as moving alone, and says what is wrong", () => {
    const got = notes([lever(), caliper("lever/push")], [at("s01", "n01", { parts: ["caliper"] })]);
    expect(got).toContain('caliper: squeeze follows "lever/push": give the name of one of its own moves, or object/move for a move of another listed object');
    expect(got).toContain("s01 shows caliper but gives no state: give squeeze at the shot's start and end (0 is rest, 1 is done)");
  });
  it("names moves of two objects that drive each other in a circle, and asks no state of them", () => {
    const got = notes([lever("caliper/squeeze"), caliper()], [at("s01", "n01", { parts: ["lever", "caliper"] })]);
    expect(got).toEqual(["lever/pull, caliper/squeeze drive each other in a circle: one of them must be moved by nothing else"]);
  });
  it("still asks for the leading move, not the driven one, inside one object", () => {
    expect(notes([lever(), caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 1] }, caliper: { "pad-press": [0, 1] } } })])).toEqual(["s01: pad-press follows squeeze: give only squeeze's state, which moves it too"]);
  });
});

describe("storyboard blueprints: a blueprint field in the wrong form is left out with a note, never a failed film (bug B)", () => {
  const tank = { name: "water-tank", what: "a tank", size: [1, 1, 1], parts: [{ name: "shell", on: "ground", shape: "drum", material: "plastic" }, { name: "water", on: "shell", at: "inside, from the floor up", shape: "water", material: "water" }], moves: [{ name: "fill", part: "water", how: "grow", what: "rises" }, { name: "drain", part: "water", how: "grow", what: "falls" }] };
  const text = (state: unknown, o: { objects?: unknown[]; extra?: Record<string, unknown> } = {}) => JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: o.objects ?? [tank], shots: [{ ...shot({ kind: "subject", place: "rooftop", parts: ["water-tank"] }), ...(state !== undefined && { state }), ...o.extra }] });
  const read = (state: unknown, o?: { objects?: unknown[]; extra?: Record<string, unknown> }) => {
    const board = parseStoryboard(text(state, o));
    return { board, state: board?.shots[0]?.state, notes: board ? blueprintNotes(board) : [], hard: storyboardProblems(text(state, o), ["n01"], ["cable"], [], false) };
  };

  it("keeps a two-number state as it is, with no note", () => {
    const r = read({ "water-tank": { fill: [0.2, 0.6], drain: [0, 0] } });
    expect(r.state).toEqual({ "water-tank": { fill: [0.2, 0.6], drain: [0, 0] } });
    expect(r.notes).toEqual([]);
  });
  it("reads one number as a move held there for the whole shot, and says so", () => {
    const r = read({ "water-tank": { fill: 0.5, drain: [0, 0] } });
    expect(r.state?.["water-tank"]?.fill).toEqual([0.5, 0.5]);
    expect(r.notes).toEqual(["s01 gives water-tank fill one number (0.5): read as held at 0.5 for the whole shot; give [start, end] if it moves"]);
    expect(r.hard).toEqual([]);
  });
  it("leaves out a state that is not two numbers, and keeps the rest of the storyboard", () => {
    for (const bad of ["0.5", [0.2], [0.1, 0.2, 0.3], [0.2, null], { start: 0, end: 1 }, true]) {
      const r = read({ "water-tank": { fill: bad, drain: [0, 0] } });
      expect(r.board).not.toBeNull();
      expect(r.state?.["water-tank"]).toEqual({ drain: [0, 0] });
      expect(r.notes.join()).toContain("s01 gives water-tank fill as");
      expect(r.notes.join()).toContain("not [start, end] from 0 to 1: left out");
      expect(r.hard).toEqual([]);
    }
  });
  it("leaves out a value outside 0 to 1 instead of quietly moving it to the end", () => {
    for (const bad of [[0.6, 1.2], [-0.1, 0.5], 50, -1]) {
      const r = read({ "water-tank": { fill: bad, drain: [0, 0] } });
      expect(r.state?.["water-tank"]?.fill).toBeUndefined();
      expect(r.notes.join()).toContain("outside 0 to 1: left out");
    }
  });
  it("takes a shot with no state at all", () => {
    const r = read(undefined);
    expect(r.board?.shots[0]?.state).toBeUndefined();
    expect(r.notes).toEqual(["s01 shows water-tank but gives no state: give fill, drain at the shot's start and end (0 is rest, 1 is done)"]);
    expect(read(null).board?.shots[0]?.state).toBeUndefined();
  });
  it("keeps the good moves and objects of a state that mixes good and bad", () => {
    const r = read({ "water-tank": { fill: [0.2, 0.6], drain: "falling" }, pump: "on" });
    expect(r.state).toEqual({ "water-tank": { fill: [0.2, 0.6] } });
    expect(r.notes).toContain('s01 gives water-tank drain as "falling", which is not [start, end] from 0 to 1: left out');
    expect(r.notes).toContain('s01 gives pump as "on", which is not {"move": [start, end]}: left out');
    expect(r.hard).toEqual([]);
  });
  it("leaves out a whole state that is not a list of objects", () => {
    const r = read("full");
    expect(r.board).not.toBeNull();
    expect(r.state).toBeUndefined();
    expect(r.notes).toContain('s01 gives its state as "full", which is not {"object": {"move": [start, end]}}: left out');
  });
  it("leaves out the other blueprint fields in a wrong form too: at, material, follows, runs, direction, unsure, jump", () => {
    const objects = [{ ...tank, parts: [tank.parts[0], { ...tank.parts[1], at: 5, material: ["water"] }], moves: [{ ...tank.moves[0], runs: "true", direction: 7 }, { ...tank.moves[1], follows: 42 }], unsure: "the inlet height" }];
    const r = read({ "water-tank": { fill: [0, 1], drain: [0, 0] } }, { objects, extra: { jump: 3 } });
    expect(r.board).not.toBeNull();
    const o = r.board!.objects[0]!;
    expect(o.parts[1]).not.toHaveProperty("at");
    expect(o.parts[1]).not.toHaveProperty("material");
    expect(o.moves[0]).not.toHaveProperty("runs");
    expect(o.moves[0]).not.toHaveProperty("direction");
    expect(o.moves[1]).not.toHaveProperty("follows");
    expect(o.unsure).toBeUndefined();
    expect(r.board!.shots[0]).not.toHaveProperty("jump");
    for (const field of ["water at", "water material", "fill runs", "fill direction", "drain follows", "unsure", "s01 jump"]) expect(r.notes.join("\n")).toContain(field);
    expect(r.hard).toEqual([]);
  });
  it("keeps a guess list's good guesses and leaves out the empty ones", () => {
    const r = read({ "water-tank": { fill: [0, 1], drain: [0, 0] } }, { objects: [{ ...tank, unsure: ["the inlet height", "", 7] }] });
    expect(r.board?.objects[0]?.unsure).toEqual(["the inlet height"]);
    expect(r.notes.join()).toContain("water-tank unsure");
  });
  it("keeps its notes through the plan page's copy of the storyboard", () => {
    const first = parseStoryboard(text({ "water-tank": { fill: 0.5, drain: [0, 0] } }))!;
    const again = parseStoryboard(JSON.stringify(first))!;
    expect(again.shots[0]?.state?.["water-tank"]?.fill).toEqual([0.5, 0.5]);
    expect(blueprintNotes(again)).toEqual(blueprintNotes(first));
  });
  it("still refuses a storyboard whose required fields are wrong", () => {
    expect(parseStoryboard(text({ "water-tank": { fill: [0, 1] } }, { extra: { id: 1 } }))).toBeNull();
  });
});

describe("storyboard blueprints: verification defects (A.1-A.4, B blanks)", () => {
  const thing = (name: string, moves: Array<Record<string, unknown>>) => ({ name, what: `a ${name}`, size: [0.2, 0.2, 0.2], parts: [{ name: "body", on: "ground", shape: "block", material: "steel" }], moves });
  const lever = thing("lever", [{ name: "pull", part: "body", how: "turn", what: "toward the grip" }]);
  const cable = thing("cable-run", [{ name: "tug", part: "body", how: "slide", follows: "lever/pull", what: "along the housing" }]);
  const caliper = (follows = "lever/pull") => thing("caliper", [{ name: "squeeze", part: "body", how: "slide", follows, what: "pads close" }]);
  const at = (id: string, line: string, o: Partial<Shot>) => shot({ id, line, kind: "subject", place: "street", ...o });
  const notes = (objects: object[], shots: Shot[]) => blueprintNotes(parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots }))!);

  it("A.1 reads object/move naming the object's own move as its own: the leader is that move, never the follower itself", () => {
    const own = thing("caliper", [{ name: "squeeze", part: "body", how: "slide", what: "x" }, { name: "pad", part: "body", how: "slide", follows: "caliper/squeeze", what: "x" }]);
    expect(notes([own], [at("s01", "n01", { parts: ["caliper"], state: { caliper: { squeeze: [0, 1], pad: [0, 1] } } })])).toEqual(["s01: pad follows squeeze: give only squeeze's state, which moves it too"]);
    expect(notes([own], [at("s01", "n01", { parts: ["caliper"], state: { caliper: { squeeze: [0, 1] } } })])).toEqual([]);
  });
  it("A.2 names the leading move, not the driven one, when a shot leaves out a state the shot before left (lever and caliper)", () => {
    const list = [at("s01", "n01", { parts: ["lever"], state: { lever: { pull: [0, 0.4] } } }), at("s02", "n02", { parts: ["caliper"] })];
    expect(notes([lever, caliper()], list)).toEqual(["s02 shows caliper but gives no state for squeeze or for lever pull, which drives it: s01 left lever pull at 0.4"]);
  });
  it("A.2 still names the move itself when it was its own state that the shot before left", () => {
    const list = [at("s01", "n01", { parts: ["caliper"], state: { caliper: { squeeze: [0, 0.4] } } }), at("s02", "n02", { parts: ["caliper"] })];
    expect(notes([lever, caliper()], list)).toEqual(["s02 shows caliper but gives no state for squeeze, which s01 left at 0.4"]);
  });
  it("A.3 says a move written as object/move that names itself follows itself", () => {
    const got = notes([caliper("caliper/squeeze")], [at("s01", "n01", { parts: ["caliper"], state: { caliper: { squeeze: [0, 1] } } })]);
    expect(got).toEqual(["caliper: squeeze follows itself"]);
  });
  it("A.4 refuses a driven move that moves while what drives it holds still", () => {
    expect(notes([lever, caliper()], [at("s01", "n01", { parts: ["lever", "caliper"], state: { lever: { pull: [0, 0] }, caliper: { squeeze: [0, 1] } } })]))
      .toEqual(["s01: caliper squeeze goes 0 → 1 while lever pull, which drives it, holds at 0: a driven move moves only with what drives it, the same way; give only lever pull's state, or make them agree"]);
  });
  it("A.4 refuses a driven move that goes the other way, and one that holds while its driver moves", () => {
    expect(notes([lever, caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 1] }, caliper: { squeeze: [1, 0] } } })]).join()).toContain("caliper squeeze goes 1 → 0 while lever pull, which drives it, goes 0 → 1");
    expect(notes([lever, caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 1] }, caliper: { squeeze: [0.5, 0.5] } } })]).join()).toContain("caliper squeeze holds at 0.5 while lever pull, which drives it, goes 0 → 1");
  });
  it("A.4 takes a driven move that moves the same way as its driver, by its own amount, or holds with it", () => {
    expect(notes([lever, caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 1] }, caliper: { squeeze: [0, 0.6] } } })])).toEqual([]);
    expect(notes([lever, caliper()], [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0.4, 0.4] }, caliper: { squeeze: [0.2, 0.2] } } })])).toEqual([]);
  });
  it("A.4 compares a driven move with the nearest move up its chain that the shot gives", () => {
    const objects = [lever, cable, caliper("cable-run/tug")];
    expect(notes(objects, [at("s01", "n01", { parts: ["caliper"], state: { lever: { pull: [0, 0] }, caliper: { squeeze: [0, 1] } } })]).join()).toContain("caliper squeeze goes 0 → 1 while lever pull, which drives it, holds at 0");
    const got = notes(objects, [at("s01", "n01", { parts: ["caliper", "cable-run"], state: { lever: { pull: [0, 0] }, "cable-run": { tug: [0, 1] }, caliper: { squeeze: [0, 1] } } })]);
    expect(got).toEqual(["s01: cable-run tug goes 0 → 1 while lever pull, which drives it, holds at 0: a driven move moves only with what drives it, the same way; give only lever pull's state, or make them agree"]);
  });

  const tank = { name: "water-tank", what: "a tank", size: [1, 1, 1], parts: [{ name: "shell", on: "ground", shape: "drum", material: "plastic" }, { name: "water", on: "shell", at: "inside", shape: "water", material: "water" }], moves: [{ name: "fill", part: "water", how: "grow", what: "rises" }] };
  const read = (o: { parts?: object[]; moves?: object[]; shot?: Record<string, unknown> } = {}) => {
    const text = JSON.stringify({ topic: "system", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [{ ...tank, ...(o.parts && { parts: o.parts }), ...(o.moves && { moves: o.moves }) }], shots: [{ ...shot({ kind: "subject", place: "rooftop", parts: ["water-tank"], state: { "water-tank": { fill: [0, 1] } } }), ...o.shot }] });
    const board = parseStoryboard(text)!;
    return { board, notes: blueprintNotes(board) };
  };
  it("B takes an empty or blank jump as no jump, as before (the tank film wrote \"\" in every shot)", () => {
    for (const jump of ["", "   ", null]) {
      const r = read({ shot: { jump } });
      expect(r.board.shots[0]).not.toHaveProperty("jump");
      expect(r.notes).toEqual([]);
    }
  });
  it("B takes a blank at, material, follows or direction as not given, and still asks for a spot that is missing", () => {
    const r = read({ parts: [{ ...tank.parts[0], material: "" }, { ...tank.parts[1], at: "  " }], moves: [{ ...tank.moves[0], follows: "", direction: " " }] });
    expect(r.board.objects[0]!.parts[0]).not.toHaveProperty("material");
    expect(r.board.objects[0]!.moves[0]).not.toHaveProperty("follows");
    expect(r.board.objects[0]!.moves[0]).not.toHaveProperty("direction");
    expect(r.notes).toEqual(["water-tank: water is on shell but does not say where (at): give the spot on shell it is fixed to"]);
  });
  it("B still says when a supplied value is in the wrong form, next to blank ones that say nothing", () => {
    const r = read({ parts: [{ ...tank.parts[0], material: "" }, { ...tank.parts[1], at: 5 }], moves: [{ ...tank.moves[0], follows: "" }], shot: { jump: 3 } });
    expect(r.notes).toEqual(['water-tank: water at is 5, not a spot in words: left out', 's01 jump is 3, not a reason in words: left out', "water-tank: water is on shell but does not say where (at): give the spot on shell it is fixed to"]);
  });
  it("B keeps a valid value as it is", () => {
    const r = read({ shot: { jump: "the next morning" } });
    expect(r.board.shots[0]?.jump).toBe("the next morning");
  });
  it("B takes a move or an object given as null as not given, without a note", () => {
    const r = read({ shot: { state: { "water-tank": { fill: null } } } });
    expect(r.board.shots[0]?.state).toEqual({ "water-tank": {} });
    expect(r.notes.join()).not.toContain("null");
    expect(read({ shot: { state: { "water-tank": null } } }).notes.join()).not.toContain("null");
  });
  it("B leaves one number and two numbers as they were", () => {
    expect(read({ shot: { state: { "water-tank": { fill: 0.5 } } } }).board.shots[0]?.state).toEqual({ "water-tank": { fill: [0.5, 0.5] } });
    expect(read({ shot: { state: { "water-tank": { fill: [0.2, 0.7] } } } }).board.shots[0]?.state).toEqual({ "water-tank": { fill: [0.2, 0.7] } });
  });
});

describe("storyboard picture rules: one place a shot, shared by the code and the checks", () => {
  // The brake film of 2026-12-22, written to the rules: the pedal in the footwell, then shots at the wheel only.
  const part = { name: "body", on: "ground", shape: "block", material: "steel" };
  const pedal = { name: "pedal-master", what: "a pedal and master cylinder", size: [0.3, 0.3, 0.3], parts: [part], moves: [
    { name: "pedal-press", part: "body", how: "turn", what: "down about its pivot" },
    { name: "piston-push", part: "body", how: "slide", follows: "pedal-press", what: "into the cylinder" },
    { name: "pressure", part: "body", how: "glow", what: "the fluid brightens" },
  ] };
  const brake = { name: "disc-brake-open", what: "a cut-open caliper on a disc", size: [0.4, 0.4, 0.2], parts: [part], moves: [
    { name: "disc-spin", part: "body", how: "turn", runs: true, what: "round the hub" },
    { name: "piston-out", part: "body", how: "slide", follows: "pedal-master/piston-push", what: "out of the caliper" },
    { name: "heat", part: "body", how: "glow", what: "the disc warms" },
  ] };
  const at = (id: string, line: string, o: Partial<Shot>) => shot({ id, line, kind: "subject", place: "street", ...o });
  const notes = (shots: Shot[]) => blueprintNotes(parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a driver", start: "a car", end: "stopped", places: "pedal in the footwell, brake at the wheel" }, objects: [pedal, brake], shots }))!);
  const shots = [
    at("s01", "n01", { parts: ["pedal-master"], state: { "pedal-master": { "pedal-press": [0, 0.4], pressure: [0, 0.3] } } }),
    // Two objects in one place: the hose's end and the caliper's banjo meet at the wheel.
    at("s02", "n02", { parts: ["pedal-master/body", "disc-brake-open"], state: { "pedal-master": { "pedal-press": [0.4, 0.7], pressure: [0.3, 1] }, "disc-brake-open": { "disc-spin": [1, 1], heat: [0, 0] } } }),
    // The pedal goes on down out of sight: its state places the caliper piston it drives.
    at("s03", "n03", { parts: ["disc-brake-open"], state: { "pedal-master": { "pedal-press": [0.7, 1] }, "disc-brake-open": { "disc-spin": [1, 0.7], heat: [0, 0.2] } } }),
    at("s04", "n04", { parts: ["disc-brake-open"], state: { "pedal-master": { "pedal-press": [1, 1] }, "disc-brake-open": { "disc-spin": [0.7, 0], heat: [0.2, 1] } } }),
  ];
  it("lets several objects share a shot that really sits in one place, and an unseen driver place what it drives", () => {
    expect(notes(shots)).toEqual([]);
  });
  it("says so to the AI that writes the storyboard, to the check and to the fix, in the very same words", () => {
    expect(SHOT_RULES).toContain("one place is not one object");
    expect(SHOT_RULES).toContain("never brought into one picture to show how they are linked");
    expect(SHOT_RULES).toContain("is how that drive is placed: it is not something moving out of sight");
    for (const prompt of [storyboardTask(), storyboardReviewPrompt, storyboardFix([{ line: "s02", wrong: "w", show: "s" }])]) expect(prompt).toContain(SHOT_RULES);
  });
  it("binds the check's advice to the rules the storyboard is written to", () => {
    expect(storyboardReviewPrompt).toContain('Every "show" keeps the picture rules and these limits: never ask for two places in one picture, for a shot to start a move other than where the last shot left it, or for a movement the shot is there to teach to be frozen or taken out.');
    expect(storyboardFix([{ line: "s02", wrong: "w", show: "s" }])).toContain("where it would break a rule, put the fault right another way that keeps the rules");
  });
  // The same film: its last shot could not show the shoes, so the check had the script's ending rewritten.
  it("has the picture changed, never the script's first or last line, unless that line is untrue", () => {
    for (const prompt of [storyboardReviewPrompt, storyboardFix([{ line: "s16", wrong: "w", show: "s" }])]) expect(prompt).toContain(KEEP_ENDS);
  });
  it("names a kind for every fault the check reports, from the kinds the code matches by", () => {
    for (const k of FAULT_KINDS) expect(storyboardReviewPrompt).toMatch(new RegExp(`(^- ${k}: |"kind":"${k}")`, "m"));
  });
});

describe("storyboard: a null in a field that may be left out is not given (the brake film, 2026-12-22)", () => {
  const thing = { name: "pedal-master", what: "a pedal", size: [0.3, 0.3, 0.3], free: null, unsure: null, parts: [{ name: "body", on: "ground", shape: "block", material: "steel", color: null }], moves: [{ name: "press", part: "body", how: "turn", what: "down", follows: null, runs: null }] };
  const at = (id: string, line: string, o: Record<string, unknown>) => ({ ...shot({ id, line, kind: "subject", place: "street", parts: ["pedal-master"] }), card: null, steps: null, people: null, ...o });
  const text = (shots: object[]) => JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [thing], shots });
  it("reads a storyboard whose shots all say \"card\": null, so the code's own notes still run before the fix", () => {
    const shots = [at("s01", "n01", { state: { "pedal-master": { press: [0, 1] } } }), at("s02", "n02", { state: { "pedal-master": { press: [0.1, 1] } } })];
    const board = parseStoryboard(text(shots));
    expect(board).not.toBeNull();
    expect(board!.shots[0]).not.toHaveProperty("card");
    expect(board!.objects[0]).not.toHaveProperty("free");
    // The fix round is now told of the jump, and nothing fails the film.
    expect(storyboardProblems(text(shots), ["n01", "n02"], [])).toEqual(["film/STORYBOARD.json: s02 starts pedal-master press at 0.1, but s01 left it at 1: start it there, or say in jump why time has passed"]);
    expect(storyboardProblems(text(shots), ["n01", "n02"], [], [], false)).toEqual([]);
    expect(blueprintNotes(board!)).toEqual(["s02 starts pedal-master press at 0.1, but s01 left it at 1: start it there, or say in jump why time has passed"]);
  });
  it("still fails a null in a field that must be given, and names it", () => {
    expect(storyboardProblems(text([at("s01", "n01", { shows: null })]), ["n01"], [])).toEqual([expect.stringContaining("shots.0.shows")]);
  });
});

describe("storyboard picture rules: one continuous action is one moment (the brake film, 2026-12-22)", () => {
  const part = { name: "body", on: "ground", shape: "block", material: "steel" };
  const brake = { name: "disc-brake", what: "a cut-open caliper on a disc", size: [0.4, 0.4, 0.2], parts: [part], moves: [
    { name: "extend", part: "body", how: "slide", what: "the piston out toward the disc" },
    { name: "press-inner", part: "body", how: "slide", follows: "extend", what: "the inner pad onto the disc" },
    { name: "slide", part: "body", how: "slide", follows: "extend", what: "the caliper back on its pins" },
    { name: "press-outer", part: "body", how: "slide", follows: "slide", what: "the outer pad onto the far face" },
  ] };
  const text = (shots: Shot[]) => JSON.stringify({ topic: "machine", world: { who: "a driver", start: "a", end: "b", places: "the brake at the wheel" }, objects: [brake], shots });
  // The piston pushes the inner pad, the caliper slides on its pins, the outer pad closes: one action, shown in order.
  const clamp = shot({ id: "s01", line: "n01", kind: "section", place: "street", parts: ["disc-brake"], steps: ["piston pushes the inner pad", "caliper slides on its pins", "outer pad closes"], startState: "pads clear of the disc", action: "the piston pushes the inner pad on, the caliper slides on its pins and pulls the outer pad on", endState: "both pads clamp the disc", state: { "disc-brake": { extend: [0, 1] } } });
  it("takes a shot whose movements follow on without a break, in order, as one shot", () => {
    expect(storyboardProblems(text([clamp]), ["n01"], [])).toEqual([]);
    expect(blueprintNotes(parseStoryboard(text([clamp]))!)).toEqual([]);
  });
  it("tells the writer, the check and the fix that such a shot is one continuous action, and that several separate moments are not", () => {
    expect(SHOT_RULES).toContain("Movements that follow on from each other without a break are one continuous action");
    expect(SHOT_RULES).toContain("no cut, no jump in time, no split screen, no before and after");
    expect(SHOT_RULES).toContain("never freeze or take out a movement the shot is there to teach");
    for (const prompt of [storyboardTask(), storyboardReviewPrompt, storyboardFix([{ line: "s01", wrong: "w", show: "s" }])]) expect(prompt).toContain(SHOT_RULES);
  });
  it("never lets a check call a continuous action several moments, or ask to freeze a movement", () => {
    expect(storyboardReviewPrompt).toContain("- moment: it holds several separate moments (a cut, a jump in time, a split screen, a before and after); movements that follow on without a break are one continuous action, never this fault;");
    expect(storyboardReviewPrompt).toContain("or for a movement the shot is there to teach to be frozen or taken out");
  });
});

describe("storyboard state: a change of 0.2 is big enough to see, however the sum rounds", () => {
  const thing = { name: "gate", what: "a gate", size: [1, 1, 0.1], parts: [{ name: "body", on: "ground", shape: "panel", material: "steel" }], moves: [{ name: "swing", part: "body", how: "turn", what: "open about its hinge" }] };
  const notes = (v: [number, number]) => blueprintNotes(parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [thing], shots: [shot({ id: "s01", line: "n01", kind: "subject", place: "street", parts: ["gate"], state: { gate: { swing: v } } })] }))!);
  it("calls 0.19 too small", () => {
    expect(notes([0.81, 1])).toEqual(["s01: gate swing changes only 0.19 (0.81 to 1), too small to see: give it a change of 0.2 or more, or hold it still"]);
  });
  it("takes exactly 0.2, also where the sum comes out a hair under it (1 - 0.8, 0.3 - 0.1)", () => {
    expect(1 - 0.8).toBeLessThan(0.2);
    expect(notes([0.8, 1])).toEqual([]);
    expect(notes([1, 0.8])).toEqual([]);
    expect(notes([0.1, 0.3])).toEqual([]);
  });
  it("takes 0.21", () => {
    expect(notes([0.79, 1])).toEqual([]);
  });
});

describe("topic and move words are the AI's own", () => {
  const v2 = (o: Partial<Shot> = {}) => shot({ kind: "subject", place: "home", parts: ["pump"], ...o });
  /** One object, pump, whose one move close has `how`; one v2 shot; the topic, or none when it is undefined. */
  const board = (topic: unknown, how: unknown, s: Shot = v2()) => JSON.stringify({
    ...(topic !== undefined && { topic }),
    world: { who: "a", start: "b", end: "c", places: "d" },
    objects: [{ name: "pump", what: "a hand pump", size: [0.3, 1, 0.3], parts: [{ name: "valve", on: "ground", shape: "disc" }], moves: [{ name: "close", part: "valve", how, what: "it shuts" }] }],
    shots: [s],
  });
  it("reads the topic as the AI wrote it", () => {
    for (const topic of ["a hand pump that lifts well water", "machine", "system", "body", "money"]) expect(parseStoryboard(board(topic, "turn"))?.topic).toBe(topic);
  });
  it("reads a blank topic as none, and asks for one in a note", () => {
    const b = parseStoryboard(board("  ", "turn"));
    expect(b).not.toBeNull();
    expect(b!.topic).toBeUndefined();
    expect(blueprintNotes(b!)).toContain("the storyboard gives no topic: write what the subject is, in a few words");
  });
  it("still checks a new board that gives no topic", () => {
    expect(storyboardProblems(board(undefined, "turn", v2({ place: "the moon base" })), ["n01"], [], [], true, ["home", "plain"]).join()).toContain('s01 is in "the moon base"');
  });
  it("reads a move's how as the AI wrote it", () => {
    for (const how of ["squeezes shut", "turn", "slide", "unfold", "grow", "glow"]) expect(parseStoryboard(board("a pump", how))?.objects[0]!.moves[0]!.how).toBe(how);
  });
  it("reads an empty or null how as not given", () => {
    for (const how of ["", null]) {
      const b = parseStoryboard(board("a pump", how));
      expect(b).not.toBeNull();
      expect(b!.objects[0]!.moves[0]!.how).toBeUndefined();
    }
  });
  it("leaves out a how that is too long, with a note", () => {
    const b = parseStoryboard(board("a pump", "x".repeat(201)));
    expect(b).not.toBeNull();
    expect(b!.objects[0]!.moves[0]!.how).toBeUndefined();
    expect(b!.faults?.join()).toContain("pump: close how is");
  });
});

describe("parts say their build and how they are held", () => {
  const v2 = (o: Partial<Shot> = {}) => shot({ kind: "subject", place: "home", parts: ["pump"], ...o });
  /** One object, pump: case on the ground and valve on case, with the given fields on each. */
  const board = (caseExtra: Record<string, unknown>, valveExtra: Record<string, unknown>) => JSON.stringify({
    topic: "a pump", world: { who: "a", start: "b", end: "c", places: "d" },
    objects: [{ name: "pump", what: "a hand pump", size: [0.3, 1, 0.3], parts: [{ name: "case", on: "ground", shape: "tube", ...caseExtra }, { name: "valve", on: "case", at: "inside the case, at the bottom", shape: "disc", ...valveExtra }], moves: [] }],
    shots: [v2()],
  });
  const part = (b: string, n: number) => parseStoryboard(b)!.objects[0]!.parts[n]!;
  it("reads every build and every way of being held", () => {
    expect(part(board({ build: "shell" }, { held: "inside" }), 0).build).toBe("shell");
    expect(part(board({ build: "shell" }, { held: "inside" }), 1).held).toBe("inside");
    for (const build of PART_BUILDS) expect(part(board({ build }, {}), 0).build).toBe(build);
    for (const held of PART_HOLDS) expect(part(board({}, { held }), 1).held).toBe(held);
  });
  it("leaves out a build that is not one of the list, with a note", () => {
    const b = parseStoryboard(board({}, { build: "squishy" }));
    expect(b).not.toBeNull();
    expect(b!.objects[0]!.parts[1]!.build).toBeUndefined();
    expect(b!.faults).toContain('pump: valve build is "squishy", not one of solid, shell, layered, hollow, fluid, soft, sheet, tube, particles: left out');
  });
  it("reads an empty or null held as not given, with no note", () => {
    for (const held of ["", null]) {
      const b = parseStoryboard(board({}, { held }));
      expect(b).not.toBeNull();
      expect(b!.objects[0]!.parts[1]!.held).toBeUndefined();
      expect(b!.faults ?? []).toEqual([]);
    }
  });
  it("notes a part held inside one whose build cannot hold it", () => {
    const note = "pump: valve is held inside case, whose build is sheet: give case a build that can hold it (shell, layered, hollow or solid), or hold valve another way";
    expect(blueprintNotes(parseStoryboard(board({ build: "sheet" }, { held: "inside" }))!)).toContain(note);
    expect(blueprintNotes(parseStoryboard(board({ build: "shell" }, { held: "inside" }))!).join()).not.toContain("is held inside");
    expect(blueprintNotes(parseStoryboard(board({}, { held: "inside" }))!).join()).not.toContain("is held inside");
  });
});

describe("processes", () => {
  const v2 = (o: Partial<Shot> = {}) => shot({ kind: "subject", place: "kitchen", parts: ["tank"], ...o });
  const supply = { name: "supply", what: "water", through: ["tank/outlet", "kitchen/counter"] };
  /** One object, tank (shell, outlet; the move drain), one shot, and the given processes. */
  const board = (processes: unknown) => JSON.stringify({
    topic: "a water tank", world: { who: "a", start: "b", end: "c", places: "d" },
    objects: [{ name: "tank", what: "a tank", size: [1, 1, 1], parts: [{ name: "shell", on: "ground", shape: "drum" }, { name: "outlet", on: "shell", at: "at the bottom", shape: "pipe" }], moves: [{ name: "drain", part: "outlet", what: "water leaves" }] }],
    processes, shots: [v2()],
  });
  const PLACES = ["kitchen", "plain"], PARTS = ["kitchen/counter"];
  const problems = (processes: unknown, places: readonly string[] = PLACES, placeParts: readonly string[] = PARTS, soft = true) => storyboardProblems(board(processes), ["n01"], [], [], soft, places, placeParts).join();

  it("reads a process", () => {
    expect(parseStoryboard(board([supply]))?.processes).toEqual([supply]);
  });
  it("leaves out processes in the wrong form, with a note, and the board still reads", () => {
    const b = parseStoryboard(board("water goes down"));
    expect(b).not.toBeNull();
    expect(b!.processes).toBeUndefined();
    expect(b!.faults).toContain("processes is not a list of processes: left out");
    const c = parseStoryboard(board([{ name: "supply", what: "water" }]));
    expect(c).not.toBeNull();
    expect(c!.processes ?? []).toEqual([]);
    expect(c!.faults).toContain('process "supply" is not {name, what, through}: left out');
  });
  it("reads a long film's shots, up to 40", () => {
    const raw = JSON.parse(board([supply])) as { shots: Array<Record<string, unknown>> };
    const of = (n: number) => JSON.stringify({ ...raw, shots: Array.from({ length: n }, (_, i) => ({ ...raw.shots[0], id: `s${String(i + 1).padStart(2, "0")}`, line: `n${String(i + 1).padStart(2, "0")}` })) });
    expect(parseStoryboard(of(40))?.shots).toHaveLength(40);
    expect(parseStoryboard(of(41))).toBeNull();
  });
  it("keeps the first 24 of more, and a shot's flow for one left out goes with it", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...supply, name: `p${i + 1}` }));
    const raw = JSON.parse(board(many)) as { shots: Array<{ flows?: unknown }> };
    raw.shots[0]!.flows = { p1: [0, 1], p25: [0, 1] };
    const b = parseStoryboard(JSON.stringify(raw));
    expect(b!.processes).toHaveLength(24);
    expect(b!.shots[0]!.flows).toEqual({ p1: [0, 1] });
    expect(b!.faults).toContain("25 processes; the first 24 are kept");
  });
  it("knows objects, their parts, places and the place parts it was given", () => {
    expect(problems([supply])).not.toContain("process supply");
  });
  it("fails a name a process passes through that is nothing, after its fix round too", () => {
    const wrong = 'process supply passes through "tank/lid", which is not an object, an object\'s part, a ready part, a place or a place\'s part';
    expect(problems([{ ...supply, through: ["tank/lid"] }])).toContain(wrong);
    expect(problems([{ ...supply, through: ["tank/lid"] }], PLACES, PARTS, false)).toContain(wrong);
  });
  it("checks a place's part only when it has the place list", () => {
    expect(problems([{ ...supply, through: ["kitchen/sink"] }], [], [])).not.toContain("passes through");
    expect(problems([{ ...supply, through: ["kitchen/sink"] }])).toContain('process supply passes through "kitchen/sink"');
  });
  it("checks a driver only when it names an object, and then as object/move", () => {
    expect(problems([{ ...supply, driver: "tank/drain" }])).not.toContain("is driven by");
    expect(problems([{ ...supply, driver: "gravity/pressure" }])).not.toContain("is driven by");
    expect(problems([{ ...supply, driver: "tank/spin" }])).toContain('process supply is driven by "tank/spin", which is not a move of tank: name the move as object/move, or say the driver in words');
  });
  it("lets a driver in words begin with object/move, and checks only that move (the rain film)", () => {
    expect(problems([{ ...supply, driver: "tank/drain lets the water out; then gravity pulls it down" }])).not.toContain("is driven by");
    expect(problems([{ ...supply, driver: "tank/spin, then gravity pulls it down" }])).toContain('process supply is driven by "tank/spin", which is not a move of tank');
  });
});

describe("flows", () => {
  const supply = { name: "supply", what: "water", through: ["tank/outlet", "kitchen/counter"] };
  /** A v2 shot; `o` may hold a flows value in the wrong form. */
  const v2 = (o: Record<string, unknown> = {}) => shot({ kind: "subject", place: "kitchen", parts: ["tank"], ...o } as unknown as Partial<Shot>);
  const s02 = (o: Record<string, unknown> = {}) => v2({ id: "s02", line: "n02", ...o });
  const board = (shots: Shot[]) => JSON.stringify({
    topic: "a water tank", world: { who: "a", start: "b", end: "c", places: "d" },
    objects: [{ name: "tank", what: "a tank", size: [1, 1, 1], parts: [{ name: "shell", on: "ground", shape: "drum" }, { name: "outlet", on: "shell", at: "at the bottom", shape: "pipe" }], moves: [{ name: "drain", part: "outlet", what: "water leaves" }] }],
    processes: [supply], shots,
  });
  const problems = (shots: Shot[]) => storyboardProblems(board(shots), ["n01", "n02"], ["cable"], [], true, ["kitchen", "home", "plain"], ["kitchen/counter"]).join();

  it("reads a flow, and one number as held, with a note", () => {
    expect(parseStoryboard(board([v2({ flows: { supply: [0, 1] } })]))?.shots[0]!.flows).toEqual({ supply: [0, 1] });
    const b = parseStoryboard(board([v2({ flows: { supply: 0.5 } })]));
    expect(b?.shots[0]!.flows).toEqual({ supply: [0.5, 0.5] });
    expect(b?.faults?.join()).toContain("s01 gives flow supply one number (0.5)");
  });
  it("leaves out flows in the wrong form, with a note", () => {
    const b = parseStoryboard(board([v2({ flows: "on" })]));
    expect(b).not.toBeNull();
    expect(b!.shots[0]!.flows).toBeUndefined();
    expect(b!.faults?.join()).toContain("s01");
  });
  it("fails a flow that is not a process", () => {
    expect(problems([v2({ flows: { drain: [0, 1] } })])).toContain('s01 gives a flow for "drain", which is not a process');
  });
  it("notes a flow in a shot that shows none of what it passes through nor its place", () => {
    const note = "s02 has the flow supply but shows none of what it passes through (tank/outlet, kitchen/counter) nor its place: add one to its parts";
    expect(problems([v2(), s02({ parts: ["cable"], place: "home", flows: { supply: [0, 1] } })])).toContain(note);
    expect(problems([v2(), s02({ parts: ["tank"], place: "home", flows: { supply: [0, 1] } })])).not.toContain("has the flow supply");
    expect(problems([v2(), s02({ parts: ["cable"], place: "kitchen", flows: { supply: [0, 1] } })])).not.toContain("has the flow supply");
  });
  it("carries a flow on from the shot before, unless jump says why", () => {
    const one = v2({ flows: { supply: [0, 1] } });
    expect(problems([one, s02({ flows: { supply: [0, 1] } })])).toContain("s02 starts the flow supply at 0, but s01 left it at 1: start it there, or say in jump why time has passed");
    expect(problems([one, s02({ flows: { supply: [0, 1] }, jump: "the next morning" })])).not.toContain("starts the flow");
    expect(problems([one, s02({ flows: { supply: [0.96, 1] } })])).not.toContain("starts the flow");
  });
});

describe("new place", () => {
  const lift = { name: "lift-shaft", about: "a lift shaft: rails up both side walls, the car between them", mounts: ["car-rails"], covers: ["front-wall"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] };
  const object = { name: "car", what: "a lift car", size: [1.4, 2.2, 1.4], parts: [{ name: "cab", on: "ground", shape: "box" }], moves: [] };
  const v2 = (o: Partial<Shot> = {}) => shot({ kind: "subject", place: "lift-shaft", parts: ["car"], ...o });
  const PLACES = ["home", "kitchen"];
  const text = (shots: Shot[], place: unknown = lift, topic: string | undefined = "a lift") => JSON.stringify({ ...(topic && { topic }), world: { who: "a", start: "b", end: "c", places: "d" }, objects: [object], ...(place !== undefined && { place }), shots });
  const problems = (shots: Shot[], place: unknown = lift, soft = true) => storyboardProblems(text(shots, place), shots.map((s) => s.line), ["cable"], [], soft, PLACES, ["kitchen/counter"]).join("\n");

  it("parses a board with a place", () => {
    const b = parseStoryboard(text([v2()]));
    expect(b?.place?.mounts).toEqual(["car-rails"]);
    expect(b?.place?.size).toEqual([1.4, 2.2, 1.4]);
  });
  it("a new board may not use plain", () => {
    expect(problems([v2({ place: "plain" })])).toContain('s01 has no place: pick one from the list, or describe a new one in "place"');
    expect(problems([v2({ place: undefined })])).toContain('s01 has no place: pick one from the list, or describe a new one in "place"');
  });
  it("an old board may still use plain", () => {
    const old = storyboardProblems(board([shot({ place: "plain", parts: ["cable"] })]), ["n01"], ["cable"], [], true, PLACES).join("\n");
    expect(old).not.toContain("has no place");
  });
  it("a shot may stand in the new place", () => {
    const got = problems([v2({ parts: ["car", "lift-shaft/car-rails"] })]);
    expect(got).not.toContain("which is not a place");
    expect(got).not.toContain('"lift-shaft/car-rails"');
  });
  it("the new place may not take a built-in name", () => {
    expect(problems([v2({ place: "kitchen" })], { ...lift, name: "kitchen" })).toContain("place kitchen is already a ready place: use it in the shots, or give the new place its own name");
  });
  it("a part named twice", () => {
    expect(problems([v2()], { ...lift, mounts: ["wall"], covers: ["wall"] })).toContain("place lift-shaft names wall twice: give each part one role");
  });
  it("an unused new place", () => {
    expect(problems([v2({ place: "home" })])).toContain("the new place lift-shaft is described but no shot stands in it");
    expect(problems([v2({ place: "home" })], lift, false)).not.toContain("is described but no shot");
  });
  it("placeLayers gives each part its role", () => {
    expect(placeLayers(lift)).toEqual({ "car-rails": "mount", "front-wall": "cover", pit: "context" });
  });
  it("a place in the wrong form is left out with a note, and the board still reads", () => {
    const b = parseStoryboard(text([v2({ place: "home" })], { name: "lift-shaft" }));
    expect(b).not.toBeNull();
    expect(b?.place).toBeUndefined();
    expect(b?.faults?.join()).toContain("the new place lift-shaft is not {name, about, mounts, size}: left out");
  });
  it("a place whose parts are sentences is a hard problem that says why, when a shot stands in it", () => {
    const said = problems([v2()], { ...lift, mounts: ["the concrete back wall holds the rails"] });
    expect(said).toContain('film/STORYBOARD.json: the new place lift-shaft is left out: mounts "the concrete back wall holds the rails" is not a name: give each part and point a short name in lower case with hyphens, like back-wall');
    expect(said).not.toContain("which is not a place");
    expect(problems([v2({ place: "home" })], { ...lift, anchors: ["bolted to the wall"] }, false)).not.toContain("is left out");
  });
  // Phase 5: sizes are real, however small or big; the app picks the size each thing is built at (scale.ts).
  it("a place for a tiny or a big subject reads at its real size", () => {
    expect(problems([v2()], { ...lift, size: [0.012, 0.022, 0.01] })).not.toContain("is left out");
    expect(problems([v2()], { ...lift, size: [300, 20, 20] })).not.toContain("is left out");
    expect(problems([v2()], { ...lift, size: [20000, 2, 2] })).toContain("the new place lift-shaft is left out: its size [20000,2,2] is not width, height and depth in metres, each above 0 and at most 10000");
  });
  it("a shot that names a new place's part without the place hears its full name", () => {
    expect(problems([v2({ parts: ["car", "pit"] })])).toContain('s01 uses the part "pit", which is not in objects (or a ready part): name the new place\'s part as lift-shaft/pit');
  });
  it("an object of any real size is no problem", () => {
    const tiny = { ...object, size: [1e-6, 2e-6, 1e-6] };
    const said = storyboardProblems(JSON.stringify({ topic: "a lift", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [tiny], place: lift, shots: [v2()] }), ["n01"], ["cable"], [], true, PLACES, ["kitchen/counter"]).join("\n");
    expect(said).not.toContain("too small for the camera");
    expect(said).not.toContain(tiny.name + " is");
  });
});

describe("a zoom into the next shot (into)", () => {
  const two = (a: Partial<Shot>, b: Partial<Shot> | null = {}) => parseStoryboard(board([shot({ parts: ["arm", "arm/vein"], ...a }), ...(b ? [shot({ id: "s02", ...b })] : [])]));
  const NOTE = "into must name a part this shot shows, and the next shot must be a 3D shot inside it";
  it("a good into is read", () => {
    expect(two({ into: "arm/vein" })?.shots[0]?.into).toBe("arm/vein");
  });
  it("a part the shot does not show, a card next, or no next shot leaves it out with a note", () => {
    for (const [a, b] of [[{ into: "arm/bone" }, {}], [{ into: "arm/vein" }, { kind: "card", card: { layout: "steps", items: ["a"] } }], [{ into: "arm/vein" }, null]] as Array<[Partial<Shot>, Partial<Shot> | null]>) {
      const got = two(a, b as Partial<Shot> | null);
      expect(got).not.toBeNull();
      expect(got?.shots[0]?.into).toBeUndefined();
      expect(got?.faults?.join()).toContain(NOTE);
    }
  });
});

describe("the shot's word", () => {
  const board = (word: unknown) => parseStoryboard(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [], shots: [{ ...shot(), word }] }));
  it("a shot's word is read", () => {
    expect(board("opens")?.shots[0]?.word).toBe("opens");
  });
  it("a word in the wrong form is left out with a note", () => {
    for (const bad of ["the valve opens", 3]) {
      const b = board(bad);
      expect(b).not.toBeNull();
      expect(b?.shots[0]?.word).toBeUndefined();
    }
    expect(board("the valve opens")?.faults?.join()).toContain('s01 word is "the valve opens", not one word of its line that names its main action: left out');
    const empty = board("");
    expect(empty?.shots[0]?.word).toBeUndefined();
    expect(empty?.faults?.join() ?? "").not.toContain("word is");
  });
});

describe("a ladder's turns on the storyboard (the airbag film, 2026-12-25)", () => {
  const at = (n: number, o: Partial<Shot> = {}): Shot => shot({ id: `s0${n}`, line: `n0${n}`, kind: "subject", ...o });
  const notes = (shots: Shot[], turn: object = {}) => turnNotes(parseStoryboard(board(shots))!, { turns: [{ line: "n01", problem: "p", fix: "f", fixLine: "n03", ...turn }], payoff: "x" });
  const broke = (a: number, b: number) => at(1, { state: { tank: { leak: [a, b] } } });
  it("has nothing to say of a break that is seen and a fix that starts from it", () => {
    expect(notes([broke(0, 1), at(2), at(3)])).toEqual([]);
  });
  it("wants the break and the fix on the real thing, not on a card", () => {
    const out = notes([at(1, { kind: "card", state: { tank: { leak: [0, 0] } } }), at(2, { kind: "card" }), at(3, { kind: "card" }), at(4)]);
    expect(out).toEqual([expect.stringMatching(/^s01 shows the break \(line n01\) on a card/), expect.stringMatching(/^s03 shows the fix \(line n03\) on a card/)]);
  });
  it("notes a break that changes nothing big enough to see, from 0.2", () => {
    const still = [expect.stringMatching(/^s01 is where something breaks \(line n01\), but nothing in it changes/)];
    expect(notes([broke(0, 0), at(3)])).toEqual(still);
    expect(notes([broke(0, 0.19), at(3)])).toEqual(still);
    expect(notes([broke(0.8, 1), at(3)])).toEqual([]); // 1 - 0.8 is 0.19999...
    // A running move's pair is its speed: slowing down is a change, spinning on is not. One flow that changes is enough.
    expect(notes([broke(1, 0.2), at(3)])).toEqual([]);
    expect(notes([broke(1, 1), at(3)])).toEqual(still);
    expect(notes([at(1, { state: { tank: { leak: [0, 0] } }, flows: { air: [1, 0] } }), at(3)])).toEqual([]);
    expect(notes([at(1, { flows: { air: [1, 1] } }), at(3)])).toEqual(still);
  });
  it("notes a jump after the break up to the fix, and still allows a swap or a replay the viewer sees", () => {
    const jump = "a new tank";
    const out = notes([at(1, { jump }), at(2, { jump }), at(3, { jump }), at(4, { jump })]);
    expect(out.map((n) => n.slice(0, 3))).toEqual(["s02", "s03"]);
    expect(out[1]).toContain("start each move where the shot before left it and drop the jump");
    expect(out[1]).toContain("keep the jump and say in startState and shows what the viewer sees of it");
  });
  it("ends on the real thing working, never on a card, and says so once", () => {
    expect(notes([broke(0, 1), at(3), at(4, { kind: "card" })])).toEqual([expect.stringMatching(/^s04 ends the film on a card/)]);
  });
  it("leaves out what it cannot place: no fixLine, no shot for a line, an old board with no kind, state or flows", () => {
    expect(notes([broke(0, 0), at(2, { jump: "later" }), at(3, { kind: "card" }), at(4)], { fixLine: undefined })).toHaveLength(1);
    expect(notes([at(3, { jump: "later" })])).toEqual([]);
    expect(notes([shot(), shot({ id: "s03", line: "n03" })])).toEqual([]);
  });
});

// Airbag film 7f7325a1: the correction rewrote the pothole shot and dropped its endState, and the film stopped.
describe("what a correction deleted from a shot is put back (the airbag film, 2026-12-27)", () => {
  const s03 = { id: "s03", line: "n03", kind: "place", place: "car-cockpit", shows: "a pothole bursts the bag", startState: "bag folded", action: "the wheel drops", endState: "bag fully out", moves: ["follow"], causes: "the bump fools the chip", parts: ["person"], headline: "A bump fools it", labels: [], learns: "a bump can fool the chip", jump: "later" };
  const file = (...shots: unknown[]) => JSON.stringify({ topic: "airbag", world: { who: "a driver", start: "a", end: "b", places: "a car" }, shots });
  const without = (key: string) => Object.fromEntries(Object.entries({ ...s03, action: "the whole car jolts" }).filter(([k]) => k !== key));
  const kept = (after: unknown) => { const text = keepShotFields(file(s03), file(after)); return text === null ? null : parseStoryboard(text); };

  it.each(["startState", "endState", "kind", "place", "shows", "causes", "learns", "moves", "parts", "headline", "labels"] as const)("puts back a deleted %s, keeps the rest of the correction, and says so", (key) => {
    const board = kept(without(key));
    expect(board?.shots[0]).toMatchObject({ [key]: s03[key], action: "the whole car jolts" });
    expect(blueprintNotes(board!).join(" ")).toContain(`s03 lost its ${key}`);
    expect(storyboardProblems(keepShotFields(file(s03), file(without(key))), ["n03"], ["person"], [], false)).toEqual([]);
  });

  it("puts back a field left empty, null or in a form that cannot be read", () => {
    expect(kept({ ...s03, endState: " " })?.shots[0]?.endState).toBe("bag fully out");
    expect(kept({ ...s03, endState: null })?.shots[0]?.endState).toBe("bag fully out");
    expect(kept({ ...s03, moves: ["wobble"] })?.shots[0]?.moves).toEqual(["follow"]);
  });

  it("puts back a card shot's card, and gives a shot made into a card no place", () => {
    const card = { ...s03, kind: "card", place: undefined, card: { layout: "steps", items: ["one", "two"] } };
    expect(parseStoryboard(keepShotFields(file(card), file({ ...card, card: undefined })))?.shots[0]?.card).toEqual(card.card);
    expect(kept(card)).toBeNull();
  });

  it("leaves alone what a correction may take out, a shot now of another line, and a file it cannot read", () => {
    expect(kept(without("jump"))).toBeNull();
    expect(kept({ ...s03, headline: "" })).toBeNull();
    expect(kept({ ...without("endState"), line: "n04" })).toBeNull();
    expect(keepShotFields(file(s03), "{ not json")).toBeNull();
    expect(keepShotFields(file(s03), null)).toBeNull();
  });

  it("does the same for a 2D storyboard, and leaves its optional words alone", () => {
    const shot = { id: "s01", lines: ["n01"], shows: "a sparrow on a wall", action: "a drop falls", end: "it is wet", headline: "Rain", labels: ["Rain"] };
    const flat = (s: object) => JSON.stringify({ form: "flat", shots: [s] });
    const { shows, end, ...cut } = shot;
    const board = parseFlatBoard(keepShotFields(flat(shot), flat({ ...cut, action: "a big drop falls" })));
    expect(board?.shots[0]).toMatchObject({ shows, end, action: "a big drop falls" });
    expect(board?.faults?.join(" ")).toContain("s01 lost its shows");
    expect(keepShotFields(flat(shot), flat({ id: "s01", lines: ["n01"], shows, action: "a drop falls", end }))).toBeNull();
    expect(keepShotFields(flat(shot), flat({ ...cut, lines: ["n02"] }))).toBeNull();
  });

  it("puts nothing back that was not there before the correction either", () => {
    expect(keepShotFields(file(without("endState")), file(without("endState")))).toBeNull();
  });
});

describe("the storyboard of a few shots", () => {
  it("keeps those shots, the ones beside them and the objects they show", () => {
    const obj = (name: string) => ({ name, what: "a thing", size: [1, 1, 1], parts: [{ name: "rim", on: "ground", shape: "block" }], moves: [] });
    const at = (n: number, part: string) => ({ id: `s0${n}`, line: `n0${n}`, shows: "it", moves: ["none"], causes: "-", parts: [part], headline: "", labels: [], learns: "-" });
    const board = parseStoryboard(JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects: [obj("cup"), obj("lid"), obj("jug")], shots: [at(1, "jug"), at(2, "cup/rim"), at(3, "lid"), at(4, "cup"), at(5, "jug/rim")] }))!;
    const few = boardFor(board, ["s03"]);
    expect(few.shots.map((x) => x.id)).toEqual(["s02", "s03", "s04"]);
    expect(few.objects.map((o) => o.name)).toEqual(["cup", "lid"]);
    expect(boardFor(board, ["s01"]).shots.map((x) => x.id)).toEqual(["s01", "s02"]);
  });
});

describe("the camera planned in the storyboard, and lists a little too long", () => {
  it("names a view planned for more than three shots, before any picture", () => {
    const shots = [1, 2, 3, 4].map((n) => shot({ id: `s0${n}`, line: `n0${n}`, on: "cable", from: "front", framing: n % 2 ? "medium" : "wide" }));
    expect(check(shots, ["n01", "n02", "n03", "n04"]).join()).not.toContain("share one view");
    const same = shots.map((s) => ({ ...s, framing: "close-up" as const }));
    expect(check(same, ["n01", "n02", "n03", "n04"]).join()).toContain("at most 3 shots share one view");
    expect(check([shot({ on: "pipe" })]).join()).toContain("not in its parts");
  });
  it("asks for some side views and a first picture that is not a wall", () => {
    const lines = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `n0${n}`);
    const front = lines.map((line, i) => shot({ id: `s0${i + 1}`, line, on: "cable", from: "front", framing: i % 2 ? "medium" : "wide" }));
    expect(check(front, lines).join()).toContain("0 of 8 shots look from left, right or top");
    // Petrol pump film e1e6cf64 (2027-01-01): the check itself had turned side views to the front, then one short of the count stopped the film.
    expect(storyboardProblems(board(front), lines, ["cable"], [], false).join()).not.toContain("left, right or top");
    const some = front.map((s, i) => (i < 2 ? { ...s, from: "left" as const } : s));
    expect(check(some, lines).join()).not.toContain("left, right or top");
    expect(check([shot({ on: "solar-house/back-wall" })]).join()).toContain("never a wall");
  });
  it("cuts a list that is too long, with a note, instead of failing the storyboard", () => {
    const board_ = parseStoryboard(board([shot({ labels: ["a", "b", "c", "d"], headline: "x".repeat(101) })]));
    expect(board_?.shots[0]?.labels).toEqual(["a", "b", "c"]);
    expect(board_?.faults?.join()).toContain("at most 3");
  });
});
