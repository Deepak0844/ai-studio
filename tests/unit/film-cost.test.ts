import { describe, expect, it } from "vitest";
import { costWarning, likelyCostInr } from "@/server/core/film-cost";

const film = { style: "cutaway-3d", seconds: [12, 18] as const, model: "sonnet" as const, rate: 92.85 };
const long = { ...film, seconds: [30, 60] as const, model: "opus" as const };

describe("what a film is likely to use", () => {
  it("is near what finished Cutaway films used", () => {
    expect(likelyCostInr(film)).toBe(450); // 17 films, middle one $4.92
    expect(likelyCostInr(long)).toBe(2650); // the airbag film, $28.68
  });
  it("is not guessed for a look with too few finished films, or a model that is not metered", () => {
    expect(likelyCostInr({ ...long, style: "whiteboard" })).toBeNull();
    expect(likelyCostInr({ ...long, model: null })).toBeNull();
  });
});

describe("the warning before a film starts", () => {
  it("names the likely cost, the limit and what brings it down", () => {
    expect(costWarning({ ...long, limitInr: 1400 })).toBe("Likely to stop part-way: this film may use about ₹2,650 on Opus, and its limit is ₹1,400. A shorter length or Sonnet uses less; you can also allow more when it stops.");
  });
  it("does not offer Sonnet to a film already on Sonnet", () => {
    const w = costWarning({ ...long, model: "sonnet", limitInr: 500 });
    expect(w).toContain("on Sonnet");
    expect(w).toContain("A shorter length uses less;");
  });
  it("does not offer a shorter length to the shortest film", () => {
    expect(costWarning({ ...film, model: "opus", limitInr: 500 })).toContain("Sonnet uses less;");
    expect(costWarning({ ...film, model: "opus", limitInr: 500 })).not.toContain("shorter");
    expect(costWarning({ ...film, limitInr: 400 })).toMatch(/limit is ₹400\. You can allow more when it stops\.$/);
  });
  it("is silent when the film should fit", () => {
    expect(costWarning({ ...film, limitInr: 1400 })).toBeNull();
    expect(costWarning({ ...long, style: "whiteboard", limitInr: 50 })).toBeNull();
  });
});
