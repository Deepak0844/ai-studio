import { describe, expect, it } from "vitest";
import { ALGO_KEEP, algoProblems, algoRules, parseAlgo, type Algo } from "@/server/mango/algo";
import type { AlgoRun } from "@/server/mango/algo-run";
import { PROMPTS } from "@/server/mango/prompts";
import { shapeProblems, SIDECAR } from "@/server/mango/shape-check";

const items = Array.from({ length: 64 }, (_, i) => String(i));
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ look: [String(i)], count: 1 as const }));
const run = (o: Partial<AlgoRun> = {}): AlgoRun => ({
  sha: "x", start: { items, link: {}, at: {}, value: { "46": 733 } },
  fast: { steps: steps(6), count: 6, answer: 46 }, plain: { steps: steps(47), count: 47, answer: 46 },
  cases: { n: 20, wrong: [], fastAvg: 5.6, plainAvg: 32.5 }, ...o,
});
const code = `START = {}
def fast(nums, rec):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        rec(look=[mid])
        if nums[mid] == want:
            return mid
        if nums[mid] < want:
            lo = mid + 1
        else:
            hi = mid - 1
`;
const line = (n: number, text: string) => ({ id: `n${String(n).padStart(2, "0")}`, text });
const good = () => [
  line(1, "One of 64 doors hides box 733, and the bus is leaving."),
  line(2, "Open them one by one?"), line(3, "You open 20 doors and the bus is gone."),
  line(4, "Now look at the numbers. They are in order."), line(5, "Open the middle one."),
  line(6, "Too small, so half the doors are out."), line(7, "Middle again, after 3 doors."), line(8, "Again."),
  line(9, "And there it is, in 6 doors."),
  line(10, "Race them. One by one needs 47."), line(11, "The middle way needs 6."),
  line(12, "In code, it is one small loop."), line(13, "Even 1,000,000 doors need about 20 looks."), line(14, "And you still catch the bus."),
];
const algo = (o: Partial<Algo> = {}): Algo => ({
  parts: { hook: "n01", slow: "n02", clue: "n04", trick: "n05", race: "n10", code: "n12", size: "n13" }, answer: "n09", unit: "doors opened",
  rules: [{ part: "door", stands: "a place in the list" }],
  counts: [{ line: "n03", way: "plain", upTo: 20 }, { line: "n07", way: "fast", upTo: 3 }, { line: "n09", way: "fast" }, { line: "n10", way: "plain" }, { line: "n11", way: "fast" }],
  code: { lines: ["while lo <= hi:", "    mid = (lo + hi) // 2", "    if nums[mid] == want:", "        return mid"], light: [0, 1, 2, 3], note: "Half goes each time" }, ...o,
});
const facts = "- 1,000,000 doors need at most 20 looks | calculated | - | 2^20 is 1,048,576";
const problems = (o: { algo?: Partial<Algo>; run?: Partial<AlgoRun>; lines?: ReturnType<typeof good>; code?: string; lang?: "en" | "ta"; facts?: string; ownHook?: boolean } = {}) =>
  algoProblems({ algo: algo(o.algo), run: run(o.run), code: o.code ?? code, lines: o.lines ?? good(), facts: o.facts ?? facts, lang: o.lang ?? "en", ...(o.ownHook && { ownHook: true }) });
const only = (list: string[]) => { expect(list).toHaveLength(1); return list[0]!; };
const said = (n: number, text: string) => good().map((l, i) => (i === n - 1 ? line(n, text) : l));

describe("an algorithm film's script", () => {
  it("passes a good one", () => { expect(problems()).toEqual([]); });

  it("refuses when the two ways disagree, on the film's data or on any case", () => {
    expect(only(problems({ run: { cases: { n: 20, wrong: [3], fastAvg: 5, plainAvg: 30 } } }))).toMatch(/case 4/);
    expect(only(problems({ run: { cases: { n: 20, wrong: [-1], fastAvg: 5, plainAvg: 30 } } }))).toMatch(/DATA/);
  });
  it("refuses a spoken count that did not happen", () => {
    expect(only(problems({ lines: said(9, "And there it is, in 7 doors.") }))).toMatch(/n09.*7.*6/);
  });
  it("reads a count part way", () => {
    expect(only(problems({ lines: said(7, "Middle again, after 4 doors.") }))).toMatch(/n07.*4.*3/);
  });
  it("wants the count in digits in the line that claims it", () => {
    expect(only(problems({ lines: said(9, "And there it is, in six doors.") }))).toMatch(/n09.*digits.*6/);
  });
  it("refuses a number from nowhere, and allows those of the data and of FACTS.md", () => {
    expect(only(problems({ lines: said(14, "It saves 900 people a day.") }))).toMatch(/n14.*900/);
    expect(only(problems({ facts: "" }))).toMatch(/n13.*1,000,000.*20/);
  });
  it("refuses a step the run does not have", () => {
    expect(problems({ algo: { counts: [{ line: "n09", way: "fast", upTo: 60 }] } }).join(" ")).toMatch(/upTo 60.*6 steps/);
  });

  it("takes the shown code out of its function's indentation", () => {
    const r = parseAlgo(JSON.stringify({ ...algo(), code: { ...algo().code, lines: ["        mid = (lo + hi) // 2", "        if nums[mid] == want:", "            return mid"], light: [0] } }));
    expect(r.ok && r.value.code.lines).toEqual(["mid = (lo + hi) // 2", "if nums[mid] == want:", "    return mid"]);
    expect(r.ok && problems({ algo: { code: r.value.code } })).toEqual([]);
  });
  it("refuses code that is not in ALGO.py", () => {
    expect(only(problems({ algo: { code: { ...algo().code, lines: ["while low < high:"], light: [0] } } }))).toMatch(/word for word/);
  });
  it("lets the shown code skip lines that only call rec, and keeps its indentation", () => {
    expect(only(problems({ algo: { code: { ...algo().code, lines: ["while lo <= hi:", "mid = (lo + hi) // 2"], light: [0] } } }))).toMatch(/word for word/);
    expect(only(problems({ algo: { code: { ...algo().code, lines: ["mid = (lo + hi) // 2", "rec(look=[mid])"], light: [0] } } }))).toMatch(/rec/);
  });
  it("refuses 9 lines or 35 characters, and a light on a line that is not there", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `x${i} = ${i}`);
    expect(problems({ code: nine.join("\n"), algo: { code: { lines: nine, light: [0], note: "n" } } }).join(" ")).toMatch(/9 lines.*8/);
    const wide = "x".repeat(35);
    expect(only(problems({ code: wide, algo: { code: { lines: [wide], light: [0], note: "n" } } }))).toMatch(/35 characters.*34/);
    expect(only(problems({ algo: { code: { ...algo().code, light: [4] } } }))).toMatch(/light/);
  });

  it("needs the parts in order and the hook on line 1", () => {
    expect(only(problems({ algo: { parts: { ...algo().parts, hook: "n02", slow: "n03" } } }))).toMatch(/hook.*first line/);
    expect(only(problems({ algo: { parts: { ...algo().parts, clue: "n06" } } }))).toMatch(/trick.*after.*clue/);
    expect(only(problems({ algo: { parts: { ...algo().parts, clue: "n99" } } }))).toMatch(/clue.*n99/);
  });
  it("needs the answer in the second half", () => {
    expect(only(problems({ algo: { answer: "n05" } }))).toMatch(/too early/);
  });
  it("never ends on the code", () => {
    expect(only(problems({ algo: { parts: { ...algo().parts, size: "n11" } } }))).toMatch(/size.*after.*code/);
  });
  it("holds the hook to 14 words, and 11 in Tamil", () => {
    expect(problems({ lines: said(1, "One of the 64 doors on this wall hides box 733 and the bus leaves now.") }).join(" ")).toMatch(/16 spoken words.*14/);
    expect(problems({ lang: "ta", lines: said(1, "ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு") }).join(" ")).toMatch(/12 spoken words.*11/);
  });
  it("checks digits in a Tamil line", () => {
    const tamil = (nine: string) => problems({ lang: "ta", lines: said(9, nine).map((l) => (l.id === "n01" ? line(1, "64 கதவில் ஒன்றில் பெட்டி 733.") : l)) });
    expect(tamil("6 கதவு மட்டும்.")).toEqual([]);
    expect(only(tamil("8 கதவு மட்டும்."))).toMatch(/n09.*8.*6/);
  });

  it("refuses more steps than the lines of the trick can show, and never asks for longer lines", () => {
    const many = problems({ run: { fast: { steps: [...steps(6), ...Array.from({ length: 106 }, () => ({ look: ["0"], count: 0 as const }))], count: 6, answer: 46 } } });
    expect(only(many)).toMatch(/fast\(\) takes 112 steps.*room for about 1\d.*fewer items/);
    expect(only(many)).toMatch(/never make a line longer/);
  });
  it("lines padded over their limit make no room for more steps", () => {
    const lines = good().map((l) => (l.id === "n06" ? { ...l, text: "Too small, so half the doors are out. ".repeat(12).trim() } : l));
    const many = problems({ lines, run: { fast: { steps: [...steps(6), ...Array.from({ length: 34 }, () => ({ look: ["0"], count: 0 as const }))], count: 6, answer: 46 } } });
    expect(many.join(" ")).toMatch(/fast\(\) takes 40 steps/);
  });
  it("a line far over its limit counts as a usual line, so a repair is told the room it will really have", () => {
    const room = (list: string[]) => Number(/room for about (\d+)/.exec(list.join(" "))![1]);
    const many = { fast: { steps: [...steps(6), ...Array.from({ length: 106 }, () => ({ look: ["0"], count: 0 as const }))], count: 6, answer: 46 } };
    const padded = good().map((l) => (l.id === "n06" ? { ...l, text: "Too small, so half the doors are out. ".repeat(12).trim() } : l));
    expect(room(problems({ lines: padded, run: many }))).toBe(room(problems({ run: many })));
  });
  it("wants a first line that shows the trouble, never one that asks about the job, but for the owner's own hook", () => {
    const lines = good();
    lines[0] = line(1, "Looking for box 733? One of 64 doors hides it.");
    expect(only(problems({ lines }))).toMatch(/n01.*question.*going wrong/);
    expect(problems({ lines, ownHook: true })).toEqual([]);
  });
  it("keeps the algorithm's name out until the trick is done, and has it said after", () => {
    const named = (n: number, text: string) => good().map((l) => (l.id === `n${String(n).padStart(2, "0")}` ? { ...l, text } : l));
    const name = { algo: { name: "binary search" } };
    expect(problems({ ...name, lines: named(12, "Binary search, in code, is one small loop.") })).toEqual([]);
    expect(only(problems({ ...name, lines: named(12, "Binary search, in code, is one small loop.").map((l) => (l.id === "n05" ? { ...l, text: "Binary search: open the middle one." } : l)) }))).toMatch(/n05.*"binary search".*after n09/);
    expect(only(problems(name))).toMatch(/"binary search".*no line/);
  });
  it("has no race where there is none", () => {
    const parts = { ...algo().parts };
    delete parts.race;
    expect(problems({ algo: { parts, counts: algo().counts.filter((c) => c.line !== "n10" && c.line !== "n11") }, lines: good().map((l) => (l.id === "n10" ? line(10, "It is done.") : l.id === "n11" ? line(11, "Every door is right.") : l)) })).toEqual([]);
  });
  it("refuses a race the fast way does not win here and on average", () => {
    expect(only(problems({ run: { cases: { n: 20, wrong: [], fastAvg: 40, plainAvg: 32 } } }))).toMatch(/race.*average/);
    expect(problems({ run: { plain: { steps: steps(5), count: 5, answer: 46 } } }).join(" ")).toMatch(/race.*5.*6/);
  });
  it("keeps the rules every script has: short lines, no asking to subscribe", () => {
    expect(problems({ lines: said(14, "Subscribe to the channel for more.") }).join(" ")).toMatch(/subscribe/i);
  });
  it("a missing or broken file is one plain problem", () => {
    expect(SIDECAR.algorithm).toBe("film/ALGO.json");
    expect(shapeProblems("algorithm", null, good())[0]).toMatch(/film\/ALGO\.json is missing/);
    expect(parseAlgo("x")).toMatchObject({ ok: false, problem: expect.stringMatching(/not valid JSON/) });
    expect(parseAlgo("{}")).toMatchObject({ ok: false, problem: expect.stringMatching(/ALGO\.json is not/) });
    const o = { lang: "en" as const, algo: { result: { ok: true as const, run: run() }, code, facts } };
    expect(shapeProblems("algorithm", JSON.stringify(algo()), good(), o)).toEqual([]);
    expect(shapeProblems("algorithm", JSON.stringify(algo()), good(), { ...o, algo: { ...o.algo, result: { ok: false, problem: "film/ALGO.py, line 3: boom" } } })).toEqual(["film/ALGO.py, line 3: boom"]);
  });
});

describe("what the script writer is told", () => {
  const p = PROMPTS.treatment("cutaway-3d", { shape: "algorithm", lang: "en", seconds: [30, 60] });
  it("names the files, the tool and the limits the app holds it to", () => {
    for (const need of ["film/ALGO.py", "film/ALGO.json", "run_algorithm", "rec(", "START", "DATA", "CASES", "at most 14 words", "in digits", "400", "34 characters", "WebSearch", "film/FACTS.md"]) expect(p, need).toContain(need);
    expect(PROMPTS.treatment("cutaway-3d", { shape: "algorithm", lang: "ta" })).toContain("at most 11 words");
  });
  it("asks for no other script type's file", () => { expect(p).not.toMatch(/ANSWER\.json|TURNS\.json|RIDDLE\.json/); });
  it("gives no object of one topic as the pattern to copy", () => {
    expect(algoRules("en")).not.toMatch(/\b(lockers?|trains?|coach(es)?|maze|parcels?|binary search|linked list)\b/i);
  });
  it("says what to keep in step when the script changes", () => { for (const need of ["film/ALGO.py", "film/ALGO.json", "run_algorithm"]) expect(ALGO_KEEP).toContain(need); });
});
