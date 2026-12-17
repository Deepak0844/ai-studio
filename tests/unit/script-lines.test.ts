import { describe, expect, it } from "vitest";
import { lineProblems } from "@/server/mango/script-lines";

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
