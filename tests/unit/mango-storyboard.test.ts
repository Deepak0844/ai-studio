import { describe, expect, it } from "vitest";
import { blueprintNotes, parseStoryboard, runsThroughCut, shotSummary, shotTimes, storyboardProblems, textLimits, type Shot } from "@/server/mango/storyboard";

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
  const problems = (shots: Shot[], objects: object[] = [object]) => storyboardProblems(JSON.stringify({ topic: "machine", world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots }), shots.map((x) => x.line), []).join();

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
    expect(board?.shots[2]?.state?.["water-tank"]?.fill).toEqual([0.6, 1]);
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
  it("takes a part of an object as object/part and refuses one it does not have", () => {
    expect(problems([...shots().slice(0, 2), at("s03", "n03", { parts: ["water-tank/lid"], state: { "water-tank": { fill: [0.6, 1] } } })])).toContain('s03 uses the part "water-tank/lid", which is not in objects');
    expect(problems([...shots(), at("s04", "n04", { kind: "place", parts: ["cable/core"] })])).toContain('s04 uses the part "cable/core"');
  });
});
