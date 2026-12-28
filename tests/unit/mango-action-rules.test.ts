import { describe, expect, it } from "vitest";
import { PROMPTS, storyboardTask } from "@/server/mango/prompts";
import { SEEN_FAULTS, storyboardReviewPrompt } from "@/server/mango/review";
import { SHOT_RULES } from "@/server/mango/storyboard";

// CPR film 85a8ad56: the pictures showed a wrong way to push, on any topic a viewer could copy the same can happen.
describe("rules for what a viewer could copy, compare or read", () => {
  it("has the research say exactly how an action is done", () => {
    const research = PROMPTS.treatment("cutaway-3d");
    expect(research).toMatch(/could copy[\s\S]*where the hands go/);
  });
  it("gives the storyboard and its check the same picture rules", () => {
    for (const p of [storyboardTask(), storyboardReviewPrompt]) expect(p).toContain(SHOT_RULES);
    expect(SHOT_RULES).toMatch(/could copy[\s\S]*FACTS\.md/);
    expect(SHOT_RULES).toMatch(/compare[\s\S]*difference/);
  });
  it("holds the drawer and the picture check to them", () => {
    expect(SEEN_FAULTS).toMatch(/could copy/);
    expect(SEEN_FAULTS).toMatch(/look the same/);
    expect(SEEN_FAULTS).toMatch(/label's line crosses a face/);
  });
});
