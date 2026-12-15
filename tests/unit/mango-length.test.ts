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
  it("leaves a short script to the length check after the render", () => {
    expect(lengthProblems({ lines: [line("a", 20)], seconds: [50, 58], lang: "en" })).toEqual([]);
  });
});
