import { PROMPTS } from "@/server/mango/prompts";
import { ladderBlock } from "@/server/mango/ladder-packs";
import { describe, expect, it } from "vitest";
import { ladderProblems, parseTurns, type Turns } from "@/server/mango/ladder";

const turn = (n: number) => ({ line: `n${n + 1}`, problem: `problem ${n}`, fix: `fix ${n}` });
const turns = (n: number): Turns => ({ turns: Array.from({ length: n }, (_, i) => turn(i + 1)), payoff: "This is a lock." });
// The given opening lines, padded so every turn of the longest ladder here has a line to point at.

// The owner sent scripts back for a joke that hid what happened and a last line with a new comparison.
describe("the ladder script's own check", () => {
  it("asks for plain problem lines and a payoff with nothing new in it", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    expect(LADDER_RULES).toContain("says plainly what physically happened");
    expect(LADDER_RULES).toContain("brings in no new comparison");
    expect(LADDER_RULES).toContain("A real documented event is optional");
    expect(LADDER_RULES).toContain("A line holds one idea");
    expect(LADDER_RULES).toContain("The fan hums… but won't spin.");
    expect(LADDER_RULES).toContain("share words that mean different things");
  });
});

// The rules once dictated "That really happened.", and every film ended its real event on that flat sentence.
describe("the ladder's real-event line", () => {
  it("is asked what the event meant for people, not a sentence vouching for it", () => {
    const rules = PROMPTS.treatment("blender-3d", { shape: "ladder", niche: "objects" });
    expect(rules).not.toContain('and say "That really happened."');
    expect(rules).toContain("what it meant for people");
  });
});

// The owner's reference channels (2026-12-17): 3 to 6 felt problems, the hook answered late, a main problem near the end.
describe("ladder structure check", () => {
  // 20 short lines; problems on n2, n5, n9, n13; "Now the main problem" on n13; the hook answered on n18.
  const L = (n = 20, set: Record<number, string> = {}) => Array.from({ length: n }, (_, i) => ({ id: `n${i + 1}`, text: set[i + 1] ?? `Line ${i + 1}.` }));
  const ok = (over: Partial<Turns> = {}): Turns => ({ turns: [2, 5, 9, 13].map((k) => ({ line: `n${k}`, problem: `p${k}`, fix: `f${k}` })), payoff: "This is a lock.", answer: "n18", main: "n13", ...over });
  const run = (t: Turns, more: Partial<Parameters<typeof ladderProblems>[0]> = {}) => ladderProblems({ turns: t, lines: L(), lang: "en", ...more });

  it("passes a valid ladder", () => {
    expect(run(ok())).toEqual([]);
  });
  it("asks for answer and main when a file has neither", () => {
    const old = { ...ok() };
    delete old.answer;
    delete old.main;
    expect(run(old).join(" ")).toMatch(/"answer"[\s\S]*"main"/);
  });
  it("answers the hook after half the lines", () => {
    expect(run(ok({ answer: "n3" })).join(" ")).toContain('"answer"');
    expect(run(ok({ answer: "n15" }))).toEqual([]);
    expect(run(ok({ answer: "n99" })).join(" ")).toContain('"answer"');
  });
  it("puts the main problem between half and 85% of the lines", () => {
    expect(run(ok({ main: "n4" })).join(" ")).toContain('"main"');
    expect(run(ok({ main: "n19" })).join(" ")).toContain('"main"');
    expect(run(ok({ main: "n11" }))).toEqual([]);
  });
  it("a 12-18 s film needs answer only", () => {
    const t: Turns = { turns: [{ line: "n2", problem: "p", fix: "f" }, { line: "n4", problem: "p", fix: "f" }], payoff: "A lock.", answer: "n5" };
    expect(ladderProblems({ turns: t, lines: L(6), lang: "en", minTurns: 2 })).toEqual([]);
  });
  it("holds 3 to 6 turns", () => {
    const n = (k: number) => ok({ turns: Array.from({ length: k }, (_, i) => ({ line: `n${i + 2}`, problem: "p", fix: "f" })) });
    expect(run(n(2)).join(" ")).toContain("at least 3 turns");
    expect(run(n(7)).join(" ")).toContain("at most 6 turns");
    expect(run(n(3))).toEqual([]);
    expect(run(n(6))).toEqual([]);
  });
  it("reaches the first problem within 15 spoken seconds", () => {
    const slow = L(20, { 1: "one two three four five six seven eight nine ten eleven twelve.", 2: "one two three four five six seven eight nine ten eleven twelve.", 3: "one two three four five six seven eight nine ten eleven twelve.", 4: "one two three four five six seven eight nine ten eleven twelve." });
    const late = ok({ turns: [5, 7, 9, 13].map((k) => ({ line: `n${k}`, problem: "p", fix: "f" })) });
    expect(ladderProblems({ turns: late, lines: slow, lang: "en" }).join(" ")).toContain("first problem");
    expect(ladderProblems({ turns: late, lines: L(), lang: "en" })).toEqual([]);
  });
  it("ends a Series film on its tease, and has none without Series", () => {
    expect(run(ok(), { tease: true }).join(" ")).toContain('"next"');
    expect(run(ok({ next: "n19" }), { tease: true }).join(" ")).toContain('"next"');
    expect(run(ok({ next: "n20" }), { tease: true })).toEqual([]);
    expect(run(ok({ next: "n20" })).join(" ")).toContain('"next"');
  });
  it("runs the spoken-line checks", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 3: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen." }), lang: "en" }).join(" ")).toContain("Line n3");
  });
  it.each(["Subscribe for more", "Follow for part two", "Like and share"])("fails a call to action: %s", (cta) => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: cta }), lang: "en" }).join(" ")).toContain("call to action");
  });
  it("allows a question at the end", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: "Would you have guessed the wedge?" }), lang: "en" })).toEqual([]);
  });
  it("fails when the first line is not the hook, and compares Tamil NFC-normalised and trimmed", () => {
    const hook = { text: "ஒரே ஒரு கிக் போதும். ஏன்?", formula: "the-question" };
    expect(run(ok(), { hook }).join(" ")).toContain("must be the chosen hook");
    expect(ladderProblems({ turns: ok(), lines: L(20, { 1: `  ${hook.text.normalize("NFD")} ` }), lang: "ta", hook })).toEqual([]);
  });
  it("does not fail on case, quotes, punctuation or spacing in the first line", () => {
    const hook = { text: "Your fan hums, but won't spin. Why?", formula: "the-question" };
    expect(ladderProblems({ turns: ok(), lines: L(20, { 1: "your fan hums  but won't SPIN why" }), lang: "en", hook })).toEqual([]);
  });
  it.each([
    ["a line that is not in the narration", (t: Turns) => { t.turns[3]!.line = "n99"; }],
    ["two turns on one line", (t: Turns) => { t.turns[1]!.line = t.turns[0]!.line; }],
    ["turns out of narration order", (t: Turns) => { t.turns.reverse(); }],
    ["a turn on the first line", (t: Turns) => { t.turns[0]!.line = "n1"; }],
  ])("fails TURNS.json with %s", (_, break_) => {
    const t = ok();
    break_(t);
    expect(run(t).join(" ")).toContain("each turn's \"line\"");
  });
});

describe("parseTurns", () => {
  it("accepts the shape and rejects bad JSON, an unknown shape, an empty fix and a missing payoff", () => {
    expect(parseTurns(JSON.stringify(turns(5)))).toMatchObject({ ok: true });
    // A film started before answer/main/next existed still parses; the check then asks for them.
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "x" }))).toMatchObject({ ok: true });
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "x", answer: "n9", main: "n7", next: "n10" }))).toMatchObject({ ok: true });
    expect(parseTurns("{nope")).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ steps: [] }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [{ line: "n2", problem: "p", fix: " " }], payoff: "x" }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "" }))).toMatchObject({ ok: false });
  });
});

describe("ladder prompts", () => {
  it("asks for a hook answered late, felt problems and signposts, never the old setup, joke or quiz", () => {
    const t = ladderBlock("objects");
    for (const need of ["Now the main problem", "Last problem", "never invent or stretch one", "with no reliable source is left out", "3 to 5 problems", "in the hook's own words"]) expect(t).toContain(need);
    expect(t).not.toMatch(/If you \[|One dry, plain joke|5 to 8|closing question|takes the damage/);
  });
  it("the 12-18 s ladder keeps two turns and drops the joke and the one-person rule", () => {
    const t = ladderBlock("objects", true);
    expect(t).toContain("exactly 2 turns");
    expect(t).not.toMatch(/joke|one person/);
  });
  it("the objects area starts from the real simplest form, not a made-up one", () => {
    expect(ladderBlock("objects")).toContain("real simplest early form");
    expect(ladderBlock("objects")).not.toContain("a rope over a branch");
  });
  it("asks for word captions in a ladder film only", () => {
    expect(PROMPTS.build(false, "iso-infographic", "ladder")).toContain('id starting "word-" and pass: true');
    expect(PROMPTS.build(false, "iso-infographic", "explain")).not.toContain("word captions");
    expect(PROMPTS.build(false, "iso-infographic")).not.toContain("word captions");
  });
});

describe("home comparisons", () => {
  const at = (seconds: [number, number], shape: "ladder" | "explain" = "ladder") => PROMPTS.treatment("anything-3d", { shape, niche: "objects", seconds });
  it.each([[[30, 60]], [[60, 90]], [[90, 120]], [[120, 150]]] as [[number, number]][])("a ladder of %j seconds explains with comparisons from home", (seconds) => {
    for (const need of ["comparison from home", "Show it first, name it last", "COMPARISON", "SLOW MOTION", "SEE-THROUGH"]) expect(at(seconds)).toContain(need);
  });
  it("the 12-18 s ladder and the explainer have none", () => {
    expect(at([12, 18])).not.toContain("comparison from home");
    expect(at([60, 90], "explain")).not.toContain("comparison from home");
  });
  it("the drawing run knows the marked shots, and see-through stays banned elsewhere", () => {
    const p = PROMPTS.build(false, "anything-3d");
    expect(p).toContain("marks SEE-THROUGH");
    expect(p).toContain("never a see-through shell that hides the parts");
    expect(p).toContain("marks COMPARISON");
  });
});

describe("tech films are cheap to draw", () => {
  it("have no people, one set and few shots, said after the rules they replace", () => {
    for (const t of [ladderBlock("tech"), ladderBlock("tech", true)]) {
      expect(t).toContain("No people in the picture");
      expect(t).toContain("unless the topic is about a person or the body");
      expect(t).toContain("One set, built once");
      expect(t).toContain("about 8 camera shots");
    }
    const long = ladderBlock("tech");
    expect(long.indexOf("No people in the picture")).toBeGreaterThan(long.indexOf("COMPARISON shots are the one exception"));
  });
  it("leaves the other topic areas as they were", () => {
    for (const n of [undefined, "objects", "science-history", "money"] as const) expect(ladderBlock(n)).not.toContain("No people in the picture");
  });
});
