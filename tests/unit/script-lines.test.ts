import { describe, expect, it } from "vitest";
import { averageProblems, endsOpen, hardWords, ladderNotes, lineProblems } from "@/server/mango/script-lines";

const L = (texts: string[], say?: Record<number, string>) => texts.map((text, i) => ({ id: `n${String(i + 1).padStart(2, "0")}`, text, ...(say?.[i] ? { say: say[i] } : {}) }));

describe("lineProblems", () => {
  it("fails an English line over 14 words and a Tamil line over 11", () => {
    expect(lineProblems(L(["one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen"]), "en")).toHaveLength(1);
    expect(lineProblems(L(["அ ஆ இ ஈ உ ஊ எ ஏ ஐ ஒ ஓ ஔ"]), "ta")).toHaveLength(1);
  });

  it("passes lines at the cap", () => {
    expect(lineProblems(L(["one two three four five six seven eight nine ten eleven twelve thirteen fourteen"]), "en")).toEqual([]);
    expect(lineProblems(L(["அ ஆ இ ஈ உ ஊ எ ஏ ஐ ஒ ஓ"]), "ta")).toEqual([]);
  });

  it("counts the spoken form when a line has one", () => {
    expect(lineProblems(L(["It weighs 400 t."], { 0: "It weighs four hundred tonnes, more than two blue whales, and the air holds it up somehow." }), "en")).toHaveLength(1);
  });

  it("fails when more than 40% of 8 or more lines open with But or So, in English or Tamil", () => {
    expect(lineProblems(L(["But a.", "So b.", "But c.", "So d.", "e.", "f.", "g.", "h."]), "en").join(" ")).toMatch(/But|So/);
    expect(lineProblems(L(["ஆனா அ.", "அதனால ஆ.", "சோ இ.", "ஆனால் ஈ.", "உ.", "ஊ.", "எ.", "ஏ."]), "ta")).toHaveLength(1);
  });

  it("allows 40% But and So openers", () => {
    expect(lineProblems(L(["But a.", "So b.", "But c.", "So d.", "e.", "f.", "g.", "h.", "i.", "j."]), "en")).toEqual([]);
  });

  it("leaves a short script with two So lines alone", () => {
    expect(lineProblems(L(["Your fan hums.", "So why?", "So, a motor.", "That's it."]), "en")).toEqual([]);
  });

  it("does not count words that only start with so or but", () => {
    expect(lineProblems(L(["Some a.", "Soon b.", "Butter c.", "Some d.", "e.", "f.", "g.", "h."]), "en")).toEqual([]);
  });

  it("catches a call to action in English and Tamil, not ordinary words", () => {
    expect(lineProblems(L(["Subscribe for part two."]), "en")).toHaveLength(1);
    expect(lineProblems(L(["மறக்காம சப்ஸ்க்ரைப் பண்ணுங்க."]), "ta")).toHaveLength(1);
    expect(lineProblems(L(["The phone follows the signal."]), "en")).toEqual([]);
  });
});

// The owner's reference reels (2026-12-25) speak whole sentences and join most turns with But and So. A ladder may, too; what
// reads as a template is a long run of them.
describe("lineProblems for a ladder", () => {
  const w = (n: number, first = "word") => [first, ...Array(n - 1).fill("word")].join(" ");
  const short = Array(9).fill("One two three.");

  it("lets a line run to 18 English or 15 Tamil words", () => {
    expect(lineProblems(L([w(18), ...short]), "en", true)).toEqual([]);
    expect(lineProblems(L([w(19), ...short]), "en", true)).toHaveLength(1);
    expect(lineProblems(L([w(15), ...short]), "ta", true)).toEqual([]);
    expect(lineProblems(L([w(16), ...short]), "ta", true)).toHaveLength(1);
    expect(lineProblems(L([w(18), ...short]), "en")).toHaveLength(1);
  });

  it("keeps the average line short in a ladder's own script, not in a language version, whose lines cannot be split", () => {
    expect(averageProblems(L(Array(10).fill(w(13))), "en")).toEqual([]);
    expect(averageProblems(L(Array(10).fill(w(14))), "en").join(" ")).toContain("to 12 or fewer");
    expect(averageProblems(L(Array(10).fill(w(11))), "ta")).toEqual([]);
    expect(averageProblems(L(Array(10).fill(w(12))), "ta").join(" ")).toContain("to 10 or fewer");
    expect(lineProblems(L(Array(10).fill(w(17))), "en", true)).toEqual([]);
  });

  it("allows three But or So lines in a row, never four, whatever their share", () => {
    const turns = ["A.", "But b.", "So c.", "But d.", "E.", "So f.", "But g.", "So h.", "I.", "But j."];
    expect(lineProblems(L(turns), "en", true)).toEqual([]);
    expect(lineProblems(L(turns), "en")).toHaveLength(1);
    expect(lineProblems(L(["A.", "But b.", "So c.", "But d.", "So e.", "F."]), "en", true).join(" ")).toContain("in a row");
    expect(lineProblems(L(["அ.", "ஆனா ஆ.", "அதனால இ.", "ஆனா ஈ.", "சோ உ."]), "ta", true).join(" ")).toContain("in a row");
  });

  it("still refuses a call to action", () => {
    expect(lineProblems(L(["Subscribe for part two."]), "en", true)).toHaveLength(1);
  });
});

// Owner, 2026-12-27: the narration sounded like advanced English. The listener is someone in India who learned English at school.
describe("hardWords", () => {
  const found = (text: string, topic = "x") => hardWords(L([text]), "en", { topic }).map((f) => `${f.wrong} ${f.show}`).join(" ");
  it.each([
    ["The piston shoves the smoke out.", "push"],
    ["The wheel jams and yanks them tight.", "pull"],
    ["That tug pulls the wedges tight.", "pull"],
    ["The cable snaps.", "break"],
    ["Twirl it, and it flies out.", "spin"],
  ])("finds the story word in %s", (line, plain) => { expect(found(line)).toContain(plain); });
  it("finds a sentence said back to front", () => {
    expect(found("A spark lights it... bang! Down goes the piston.")).toContain("order");
    expect(found("But if they all break, down it goes.")).toContain("order");
  });
  it("lists all of a line's faults in one finding", () => {
    expect(hardWords(L(["The wheel jams and yanks them tight."]), "en", { topic: "x" })).toHaveLength(1);
  });
  it("passes plain lines, part names, and words with another plain meaning", () => {
    for (const t of ["The other door opens, and the piston pushes the smoke out.", "You are stuck in a traffic jam.", "Add a pinch of salt.", "The piston goes down.", "Go up the stairs."]) expect(found(t)).toBe("");
  });
  it("leaves the topic's own word, the owner's opening line and Tamil alone", () => {
    expect(found("The paper jams again.", "Why does a printer jam?")).toBe("");
    expect(hardWords(L(["The cable snaps.", "It falls."]), "en", { topic: "lift", hook: "The cable snaps." })).toEqual([]);
    expect(hardWords(L(["The cable snaps."]), "ta", { topic: "x" })).toEqual([]);
  });
});

// Skybridge film 398c78d4 (2026-12-27): 18 clipped lines. Paper test 2027-01-01: three of five scripts were marked down for a last line that stops half way.
describe("ladderNotes", () => {
  const chopped = ["You step onto a bolted skybridge between the Petronas Towers, and it cracks.", "The wind moves the towers apart and together.", "So, you unbolt the bridge and let it slide.", "It's about 58 meters long, held only at the ends.", "But the middle bends down!", "So, two steel legs from 12 floors below hold it up.", "But the legs are fixed tight.", "When the towers move, the legs crack!", "So, you give each foot a ball joint.", "It's a round end that can turn.", "Now the legs just tilt.", "Bolt it, and soon..."];
  const notes = (lines: string[]) => ladderNotes(L(lines), "en").map((f) => f.wrong).join(" ");
  const flowing = Array(9).fill("You put a strong spring under the seat, and it holds.");

  it("asks for clipped lines to be joined", () => {
    expect(notes(chopped)).toContain("chopped");
  });
  it.each(["So take a closer look, because", "So check the slider first when", "Bolt it, and soon..."])("asks for a last line that stops half way to be finished: %s", (end) => {
    expect(notes([...flowing, end])).toContain("stops half way");
  });
  it.each(["And your clothesline is a ropeway.", "Next time, the brakes fail.", "Now your tea stays hot longer than before."])("passes a last line that is a whole sentence: %s", (end) => {
    expect(notes([...flowing, end])).toBe("");
  });
  it("passes both examples the writer is shown, and leaves Tamil alone", async () => {
    const { LADDER_EXAMPLE_LINES, LADDER_WANT_LINES } = await import("@/server/mango/ladder-packs");
    for (const example of [LADDER_EXAMPLE_LINES, LADDER_WANT_LINES]) expect(notes([...example])).toBe("");
    expect(ladderNotes(L(["அ.", "ஆ."]), "ta")).toEqual([]);
  });
  it("still knows an older film's open last line, so that film keeps its tight join", () => {
    for (const text of ["And that's what waits under your feet when...", "It has to slide, because", "Don't force it, if,"]) expect(endsOpen(L([text]))).toBe(true);
    expect(endsOpen(L(["Now your tea stays hot longer than before."]))).toBe(false);
  });
});
