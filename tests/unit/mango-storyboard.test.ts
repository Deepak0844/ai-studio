import { describe, expect, it } from "vitest";
import { parseStoryboard, shotSummary, shotTimes, storyboardProblems, textLimits, type Shot } from "@/server/mango/storyboard";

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
