import { describe, expect, it } from "vitest";
import { FORMULAS, hookMaxWords } from "@/server/core/hooks/formulas";

describe("hook formulas", () => {
  it("has the skill's 21 formulas plus the invention ladder", () => {
    expect(FORMULAS).toHaveLength(22);
    expect(FORMULAS.map((f) => f.id)).toContain("invention-ladder");
  });
  it("allows fewer words for a slower language", () => {
    expect(hookMaxWords("ta")).toBeLessThan(hookMaxWords("en"));
  });
});
