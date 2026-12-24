import { describe, expect, it } from "vitest";
import { averageProblems, lineProblems } from "@/server/mango/script-lines";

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

  it("lets a line run to 20 English or 15 Tamil words", () => {
    expect(lineProblems(L([w(20), ...short]), "en", true)).toEqual([]);
    expect(lineProblems(L([w(21), ...short]), "en", true)).toHaveLength(1);
    expect(lineProblems(L([w(15), ...short]), "ta", true)).toEqual([]);
    expect(lineProblems(L([w(16), ...short]), "ta", true)).toHaveLength(1);
    expect(lineProblems(L([w(20), ...short]), "en")).toHaveLength(1);
  });

  it("keeps the average line short in a ladder's own script, not in a language version, whose lines cannot be split", () => {
    expect(averageProblems(L(Array(10).fill(w(14))), "en")).toEqual([]);
    expect(averageProblems(L(Array(10).fill(w(15))), "en").join(" ")).toContain("to 13 or fewer");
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
