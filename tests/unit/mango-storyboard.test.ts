import { describe, expect, it } from "vitest";
import { parseStoryboard, shotTimes, storyboardProblems, textLimits, type Shot } from "@/server/mango/storyboard";

const shot = (o: Partial<Shot> = {}): Shot => ({ id: "s01", line: "n01", type: "cutaway", place: "seabed", shows: "a cable", moves: ["flow"], causes: "light goes down the glass", parts: ["cable"], newParts: [], headline: "", labels: ["Glass"], learns: "the cable carries light", ...o });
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
  it("names a line with no shot", () => {
    expect(check([shot()], ["n01", "n02"]).join()).toContain("n02");
  });
  it("names an unknown part, and takes one listed as new", () => {
    expect(check([shot({ parts: ["rocket"] })]).join()).toContain("rocket");
    expect(check([shot({ parts: ["rocket"], newParts: ["rocket"] })])).toEqual([]);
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
