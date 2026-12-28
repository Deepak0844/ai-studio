import { describe, expect, it } from "vitest";
import type { Algo } from "@/server/mango/algo";
import { algoBoardNotes, algoBoardProblems, startsAgain, stepsOf } from "@/server/mango/algo-board";
import type { AlgoRun } from "@/server/mango/algo-run";
import { motionMeasured, parseStoryboard, type Shot, type Storyboard } from "@/server/mango/storyboard";
import { objectFix, objectTask, storyboardFix, storyboardTask } from "@/server/mango/prompts";
import { draftShots } from "@/server/mango/shot-drafts";

const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ look: [String(i)], count: 1 as const }));
const run: AlgoRun = {
  sha: "x", start: { items: steps(12).map((_, i) => String(i)), link: {}, at: {}, value: {} },
  fast: { steps: steps(3), count: 3, answer: 1 }, plain: { steps: steps(10), count: 10, answer: 1 },
  cases: { n: 20, wrong: [], fastAvg: 3, plainAvg: 7 },
};
const algo: Algo = {
  parts: { hook: "n01", slow: "n02", clue: "n03", trick: "n04", race: "n06", code: "n07", size: "n08" }, answer: "n05", unit: "crates lifted",
  rules: [{ part: "crate", stands: "a number" }], counts: [{ line: "n02", way: "plain" }, { line: "n05", way: "fast" }, { line: "n06", way: "plain" }, { line: "n06", way: "fast" }],
  code: { lines: ["a = 1"], light: [0], note: "One line" },
};
const ids = ["n01", "n02", "n03", "n04", "n05", "n06", "n07", "n08"];
const crates = { name: "crates", what: "a stack of crates", size: [2, 2, 1], acts: true, parts: [{ name: "stack", on: "ground", shape: "crates" }], moves: [] };
type Way = "fast" | "plain" | "both";
const go = (way: Way, from = 0, to = 0) => ({ run: { way, from, to } });
const shot = (n: number, o: object = {}): Shot => ({
  id: `s0${n}`, line: `n0${n}`, kind: "subject", place: "yard", framing: n % 2 ? "medium" : "wide", shows: "the crates", startState: "a", action: "b", endState: "c",
  moves: ["none"], causes: "d", parts: ["crates"], headline: "", labels: [], learns: "e", ...o,
}) as Shot;
const code = { kind: "card", place: undefined, parts: [], card: { layout: "code", items: ["code"] } };
const good = (): Shot[] => [
  shot(1, go("plain", 0, 2)), shot(2, go("plain", 2, 10)), shot(3, go("fast", 0, 0)), shot(4, go("fast", 0, 1)), shot(5, go("fast", 1, 3)),
  shot(6, { ...go("both"), labels: ["One by one", "Halving"] }), shot(7, code), shot(8, go("fast", 3, 3)),
];
const board = (shots = good(), objects: object[] = [crates]): Storyboard => parseStoryboard(JSON.stringify({ topic: "crates", world: { who: "a", start: "b", end: "c", places: "d" }, objects, shots }))!;
const change = (n: number, o: object) => good().map((s, i) => (i === n - 1 ? { ...s, ...o } as Shot : s));
const problems = (shots?: Shot[], objects?: object[], a = algo) => algoBoardProblems(board(shots, objects), a, run);
const only = (list: string[]) => { expect(list).toHaveLength(1); return list[0]!; };
const noRace: Algo = { ...algo, parts: { ...algo.parts, race: undefined }, counts: algo.counts.slice(0, 2) };

describe("an algorithm film's storyboard", () => {
  it("reads the steps, the acting object and the code card, and passes a good one", () => {
    const b = board();
    expect(b.faults ?? []).toEqual([]);
    expect(b.shots[3]!.run).toEqual({ way: "fast", from: 0, to: 1 });
    expect(b.objects[0]!.acts).toBe(true);
    expect(problems()).toEqual([]);
  });
  it("needs one object that acts and shows it in every run shot", () => {
    expect(problems(undefined, [{ ...crates, acts: undefined }]).join(" ")).toMatch(/no object acts/);
    expect(problems(undefined, [crates, { ...crates, name: "boxes" }]).join(" ")).toMatch(/crates and boxes/);
    expect(only(problems(change(4, { parts: [] })))).toMatch(/s04.*crates/);
    expect(problems(change(4, { ...code, ...go("fast", 0, 1) })).join(" ")).toMatch(/s04.*card/);
  });
  it("wants steps to go on where the last shot of that way stopped, and to reach the end by the answer's line", () => {
    expect(only(problems(change(5, go("fast", 2, 3))))).toMatch(/s05 starts.*2.*s04.*1/);
    expect(problems(change(5, go("fast", 1, 2))).join(" ")).toMatch(/n05.*2 of its 3/);
    expect(problems(change(4, go("fast", 1, 0))).join(" ")).toMatch(/s04.*backwards/);
  });
  it("refuses steps the run does not have", () => {
    expect(problems(change(5, go("fast", 1, 9))).join(" ")).toMatch(/s05.*9.*3 steps/);
  });
  it("has the race shot exactly when the script has a race", () => {
    expect(problems(change(6, go("fast", 3, 3))).join(" ")).toMatch(/race.*n06/);
    expect(problems(undefined, undefined, noRace).join(" ")).toMatch(/s06.*no race/);
    expect(problems(change(8, go("both"))).join(" ")).toMatch(/s08.*race/);
    expect(problems(change(6, go("fast", 3, 3)), undefined, noRace)).toEqual([]);
  });
  it("has the code card on its line only and never last", () => {
    expect(only(problems(change(7, { ...go("fast", 3, 3), kind: "subject", place: "yard", parts: ["crates"], card: undefined })))).toMatch(/n07.*code/);
    expect(problems(change(8, code)).join(" ")).toMatch(/s08.*code/);
  });
  it("refuses a counter that says another number than the voice", () => {
    expect(only(problems(change(2, go("plain", 2, 8))))).toMatch(/n02 says 10.*counter.*8/);
  });

  it("holds the thing where it stands in a shot that gives no steps, and says so in a note", () => {
    const shots = change(8, { run: undefined }), b = board(shots);
    expect(stepsOf(b, b.shots[7]!, run)).toEqual({ way: "fast", from: 3, to: 3 });
    const first = board(change(1, { run: undefined }));
    expect(stepsOf(first, first.shots[0]!, run)).toEqual({ way: "fast", from: 0, to: 0 });
    expect(stepsOf(b, b.shots[6]!, run)).toBeNull(); // a card
    expect(algoBoardNotes(b, algo, () => 5).join(" ")).toMatch(/s08.*no run/);
  });
  it("never asks for a longer line to make time for steps", () => {
    expect(algoBoardNotes(board(), algo, () => 0.7).join(" ")).not.toMatch(/more to say|longer/);
  });
  it("asks for more time when a trick step is under 0.6 seconds, and for a code line of 4 to 6 seconds", () => {
    const notes = (seconds: number) => algoBoardNotes(board(), algo, () => seconds);
    expect(notes(5)).toEqual([]);
    expect(notes(1).join(" ")).toMatch(/s05.*2 steps.*0\.6/);
    expect(notes(1).join(" ")).not.toMatch(/s02/); // the slow way may rush by
    expect(only(notes(3))).toMatch(/n07.*4 to 6/);
    expect(only(notes(9))).toMatch(/n07.*4 to 6/);
  });
  it("has the first headline show the trouble: the algorithm's name waits until the trick is done", () => {
    const named = { ...algo, name: "Stack sort" }, notes = (n: number, o: object) => algoBoardNotes(board(change(n, o)), named, () => 5);
    expect(only(notes(1, { headline: "Stack sort for crates" }))).toMatch(/s01.*"Stack sort".*n05/);
    expect(only(notes(4, { labels: ["stack sort"] }))).toMatch(/s04/);
    expect(notes(6, { labels: ["One by one", "Stack sort"] })).toEqual([]);
    expect(notes(8, { headline: "Stack sort" })).toEqual([]);
  });
  it("wants both ways named in the race", () => {
    expect(only(algoBoardNotes(board(change(6, { labels: ["One by one"] })), algo, () => 5))).toMatch(/s06.*two labels/);
  });
  it("lets the thing be whole again where a way starts anew, and only there", () => {
    const { shots, objects } = board();
    expect(shots.filter((s) => startsAgain(shots, s.id)).map((s) => s.id)).toEqual(["s03", "s06", "s08"]);
    const faults = ["s03", "s04"].map((id) => `SHOT ${id}: at the cut from s01, crates jumps (its lid moves): start`);
    expect(motionMeasured(faults, shots, objects)).toEqual([faults[1]]);
  });
});

describe("the shot files of an algorithm film", () => {
  const files = (shots = good()) => draftShots(board(shots), Object.fromEntries(ids.map((id) => [id, 3])), { algo: { algo, run } }).files;
  const of = (n: number, shots?: Shot[]) => files(shots)[`film/shots/s0${n}.js`]!;
  it("gives each shot its steps, and the race its two names", () => {
    expect(of(5)).toContain('run: {"way":"fast","from":1,"to":3}');
    expect(of(6)).toContain('labels: {"One by one":"crates/plain","Halving":"crates/fast"}');
    expect(of(8, change(8, { run: undefined }))).toContain('run: {"way":"fast","from":3,"to":3}');
  });
  it("asks for the code card and leaves its code to the app", () => {
    expect(of(7)).toContain('"card":{"layout":"code"}');
    expect(of(7)).not.toContain("run:");
  });
  it("puts the boy in with the mood of the moment, and asks nobody to add him", () => {
    const mood = (n: number) => /hero: (.*),/.exec(of(n, change(n, { people: true })))?.[1];
    expect([1, 2, 4, 5, 6, 8].map(mood)).toEqual(['{"mood":"worried"}', '{"mood":"worried"}', '{"mood":"calm"}', '{"mood":"calm"}', '{"mood":"calm"}', '{"mood":"happy"}']);
    expect(of(4)).not.toContain("hero:");
    expect(draftShots(board(change(4, { people: true })), {}, { algo: { algo, run } }).todo.join()).not.toContain("add the person");
  });
  it("puts him between the two copies of the race too, once he is in the opening", () => {
    expect(of(6)).not.toContain("hero:");
    expect(of(6, change(1, { people: true }))).toContain('hero: {"mood":"calm"}');
    expect(of(5, change(1, { people: true }))).not.toContain("hero:");
  });
  it("writes none of it for another film", () => {
    const text = draftShots(board(change(4, { people: true })), {}).files["film/shots/s04.js"]!;
    expect(text).not.toMatch(/run:|hero:/);
  });
});

describe("what the builder of the acting object is told", () => {
  const spec = board().objects[0]!;
  it("the start of this run and what the app calls, for that object alone", () => {
    for (const text of [objectTask(spec, [], undefined, run.start), objectFix(spec, [], run.start)]) {
      expect(text).toContain("step(a, b, k)");
      expect(text).toContain("12 items");
    }
    expect(objectTask({ ...spec, acts: undefined }, [], undefined, run.start)).not.toContain("step(a, b, k)");
  });
  it("only an algorithm film's storyboard hears of runs", () => {
    expect(storyboardTask([], [], [], false, true)).toContain("input/run.md");
    for (const text of [storyboardTask(), storyboardFix([])]) expect(text).not.toMatch(/ALGO|run\.md|"acts"/);
  });
});
