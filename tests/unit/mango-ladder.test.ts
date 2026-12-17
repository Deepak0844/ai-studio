import { PROMPTS } from "@/server/mango/prompts";
import { ladderBlock } from "@/server/mango/ladder-packs";
import { describe, expect, it } from "vitest";
import { ladderProblems, parseTurns, type Turns } from "@/server/mango/ladder";

const turn = (n: number) => ({ line: `n${n + 1}`, problem: `problem ${n}`, fix: `fix ${n}` });
const turns = (n: number): Turns => ({ turns: Array.from({ length: n }, (_, i) => turn(i + 1)), payoff: "This is a lock." });
// The given opening lines, padded so every turn of the longest ladder here has a line to point at.
const lines = (...t: string[]) => [...t, ...Array.from({ length: 8 }, (_, i) => `filler ${i}`)].map((text, i) => ({ id: `n${i + 1}`, text }));

// The owner sent scripts back for a joke that hid what happened and a last line with a new comparison.
describe("the ladder script's own check", () => {
  it("asks for plain problem lines and a payoff with nothing new in it", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    expect(LADDER_RULES).toContain("says plainly what physically happened");
    expect(LADDER_RULES).toContain("brings in no new comparison");
    expect(LADDER_RULES).toContain("A real documented event is optional");
    expect(LADDER_RULES).toContain("A line holds one idea");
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

describe("ladder structure check", () => {
  it("passes a valid 5-turn ladder with a named payoff", () => {
    expect(ladderProblems({ turns: turns(5), lines: lines("If you wedge a door, you have a lock.", "But it slips.") })).toEqual([]);
  });
  it("fails with 3 turns", () => {
    expect(ladderProblems({ turns: turns(3), lines: lines("a") })[0]).toContain("at least 4 turns");
    expect(ladderProblems({ turns: turns(2), lines: lines("a"), minTurns: 2 })).toEqual([]); // a quick-hook film holds two
  });
  it.each(["Subscribe for more", "Follow for part two", "Like and share"])("fails a call to action: %s", (cta) => {
    expect(ladderProblems({ turns: turns(5), lines: lines("If you wedge a door, you have a lock.", cta) }).join(" ")).toContain("call to action");
  });
  it("allows one closing question for the comments", () => {
    expect(ladderProblems({ turns: turns(5), lines: lines("If you wedge a door, you have a lock.", "Comment below: would you have guessed the wedge?") })).toEqual([]);
  });
  // The tunnel Short lost a quarter of its viewers during a 16-word setup line before the first problem.
  describe("the setup line before the first problem", () => {
    const from = (first: number): Turns => ({ turns: Array.from({ length: 5 }, (_, i) => ({ line: `n${first + i}`, problem: `p${i}`, fix: `f${i}` })), payoff: "This is a lock." });
    const hook = { text: "Can you build a lock from scratch?", formula: "the-question" };
    it("passes one short setup line after the hook", () => {
      expect(ladderProblems({ turns: from(3), lines: lines(hook.text, "If you wedge a door, you have a lock.", "But it slips."), hook })).toEqual([]);
    });
    it("fails two lines between the hook and the first problem", () => {
      expect(ladderProblems({ turns: from(4), lines: lines(hook.text, "If you wedge a door, you have a lock.", "It holds.", "But it slips."), hook }).join(" ")).toContain("Only one setup line");
    });
    it("fails a setup line over 12 words", () => {
      const long = "If you lay a long hollow box on the sea floor, you have a rough road.";
      expect(ladderProblems({ turns: from(3), lines: lines(hook.text, long, "But it floods."), hook }).join(" ")).toContain("16 words");
    });
  });
  it("fails when the first line is not the hook, and compares Tamil NFC-normalised and trimmed", () => {
    const hook = { text: "நீங்கள் ஒரு கதவை அடைத்தால், உங்களிடம் பூட்டு இருக்கிறது.", formula: "invention-ladder" };
    expect(ladderProblems({ turns: turns(5), lines: lines("Something else."), hook })[0]).toContain("must be the chosen hook");
    expect(ladderProblems({ turns: turns(5), lines: lines(`  ${hook.text.normalize("NFD")} `), hook })).toEqual([]);
  });
  it("does not fail on case, quotes, punctuation or spacing in the first line", () => {
    const hook = { text: "If you hang a rope over a branch, you have a crane.", formula: "invention-ladder" };
    expect(ladderProblems({ turns: turns(5), lines: lines("if you hang a rope over a branch  you have a CRANE"), hook })).toEqual([]);
    expect(ladderProblems({ turns: turns(5), lines: lines("If you hang a rope over a branch, you have a crane, but the branch snaps."), hook })).toEqual([]);
  });
  it("does not call ordinary words a call to action", () => {
    expect(ladderProblems({ turns: turns(5), lines: lines("A wedge is like and unlike a lever.", "Teeth follow for loops of force.", "Never subscribers-only.") })).toEqual([]);
  });
  it("passes a two-sentence hook split over two lines", () => {
    const hook = { text: "If you hang a rope, you have a crane. But the branch snaps.", formula: "invention-ladder" };
    expect(ladderProblems({ turns: turns(5), lines: lines("If you hang a rope, you have a crane.", "But the branch snaps."), hook })).toEqual([]);
  });
  it.each([
    ["a line that is not in the narration", (t: Turns) => { t.turns[4]!.line = "n99"; }],
    ["two turns on one line", (t: Turns) => { t.turns[1]!.line = t.turns[0]!.line; }],
    ["turns out of narration order", (t: Turns) => { t.turns.reverse(); }],
    ["a turn on the first line", (t: Turns) => { t.turns[0]!.line = "n1"; }],
  ])("fails TURNS.json with %s", (_, break_) => {
    const t = turns(5);
    break_(t);
    expect(ladderProblems({ turns: t, lines: lines("a") }).join(" ")).toContain("each turn's \"line\"");
  });
  it("passes with no hook given", () => {
    expect(ladderProblems({ turns: turns(4), lines: lines("anything") })).toEqual([]);
  });
});

describe("parseTurns", () => {
  it("accepts the shape and rejects bad JSON, an unknown shape, an empty fix and a missing payoff", () => {
    expect(parseTurns(JSON.stringify(turns(5)))).toMatchObject({ ok: true });
    expect(parseTurns("{nope")).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ steps: [] }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [{ line: "n2", problem: "p", fix: " " }], payoff: "x" }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "" }))).toMatchObject({ ok: false });
  });
});

describe("ladder prompts", () => {
  it("asks the writer for a felt loss and a sourced real event, never an invented one", () => {
    const t = ladderBlock("tech");
    expect(t).toContain("a loss they would feel");
    expect(t).toContain("never invent or stretch one");
    expect(t).toContain("one person and one place");
    expect(t).toContain("One dry, plain joke");
    expect(t).toContain("with no reliable source is left out");
    expect(ladderBlock("tech", true)).toContain("Leave out the real-event line, the joke and the surprising fact");
  });
  it("asks for word captions in a ladder film only", () => {
    expect(PROMPTS.build(false, "iso-infographic", "ladder")).toContain('id starting "word-" and pass: true');
    expect(PROMPTS.build(false, "iso-infographic", "explain")).not.toContain("word captions");
    expect(PROMPTS.build(false, "iso-infographic")).not.toContain("word captions");
  });
});

describe("teaser line 1", () => {
  it("line 1 is the teaser, line 2 the setup, and the short film has no separate setup line", () => {
    const full = ladderBlock("objects", false);
    expect(full).toContain("Line 1 is the hook");
    expect(full).toContain("Line 2 then sets up the simplest version");
    expect(full).toContain("Line 2 calls the simple version");
    expect(ladderBlock("objects", true)).toContain("no separate \"If you...\" setup line");
  });
});

describe("home comparisons", () => {
  const at = (seconds: [number, number], shape: "ladder" | "explain" = "ladder") => PROMPTS.treatment("anything-3d", { shape, niche: "objects", seconds });
  it.each([[[60, 90]], [[90, 120]], [[120, 150]]] as [[number, number]][])("a ladder of %j seconds explains with comparisons from home", (seconds) => {
    for (const need of ["comparisons from home", "Show it first, name it last", "COMPARISON", "SLOW MOTION", "SEE-THROUGH"]) expect(at(seconds)).toContain(need);
  });
  it.each([[[12, 18]], [[30, 60]]] as [[number, number]][])("a ladder of %j seconds is unchanged", (seconds) => {
    expect(at(seconds)).not.toContain("comparisons from home");
  });
  it("only a ladder gets them", () => {
    expect(at([60, 90], "explain")).not.toContain("comparisons from home");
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
    for (const t of [ladderBlock("tech"), ladderBlock("tech", true), ladderBlock("tech", false, true)]) {
      expect(t).toContain("No people in the picture");
      expect(t).toContain("unless the topic is about a person or the body");
      expect(t).toContain("One set, built once");
      expect(t).toContain("about 8 camera shots");
    }
    const long = ladderBlock("tech", false, true);
    expect(long.indexOf("No people in the picture")).toBeGreaterThan(long.indexOf("the one exception to one person and one place"));
  });
  it("leaves the other topic areas as they were", () => {
    for (const n of [undefined, "objects", "science-history", "money"] as const) expect(ladderBlock(n, false, true)).not.toContain("No people in the picture");
  });
});
