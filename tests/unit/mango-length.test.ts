import { describe, expect, it } from "vitest";
import { lengthProblems, wordBudget } from "@/server/mango/length-check";

const line = (id: string, n: number) => ({ id, text: Array(n).fill("word").join(" ") });

describe("script length check", () => {
  it("passes a script that fits", () => {
    expect(lengthProblems({ lines: [line("a", 100), line("b", 50)], seconds: [50, 58], lang: "en" })).toEqual([]);
  });
  it("flags a script that is too long and says how many words to cut", () => {
    const p = lengthProblems({ lines: [line("a", 213)], seconds: [50, 58], lang: "en" });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("Cut");
  });
  it("counts the voice slowdown", () => {
    expect(wordBudget(58, "en", 25)).toBeLessThan(wordBudget(58, "en"));
  });
  // Our real-voice ladder films ran at 2.88 words a second or more, over the whole film (measured 2026-12-25).
  it("gives an English ladder its measured pace, and no other film or language", () => {
    expect(wordBudget(60, "en", 0, true)).toBe(174);
    expect(wordBudget(60, "en")).toBe(162);
    expect(wordBudget(60, "ta", 0, true)).toBe(wordBudget(60, "ta"));
    expect(lengthProblems({ lines: [line("a", 180)], seconds: [30, 60], lang: "en", ladder: true })).toEqual([]);
    expect(lengthProblems({ lines: [line("a", 180)], seconds: [30, 60], lang: "en" })).toHaveLength(1);
    expect(lengthProblems({ lines: [line("a", 190)], seconds: [30, 60], lang: "en", ladder: true })).toHaveLength(1);
  });
  it("leaves a short script to the length check after the render", () => {
    expect(lengthProblems({ lines: [line("a", 20)], seconds: [50, 58], lang: "en" })).toEqual([]);
  });
});
