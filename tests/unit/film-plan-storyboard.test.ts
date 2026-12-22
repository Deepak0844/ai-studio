import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilmPlan } from "@/app/(app)/queue/film-plan";
import { parseStoryboard } from "@/server/mango/storyboard";

describe("the storyboard on the plan card", () => {
  it("shows each object's blueprint, its guesses and each shot's state behind a toggle", () => {
    const storyboard = parseStoryboard(JSON.stringify({
      topic: "system", world: { who: "a", start: "b", end: "c", places: "d" },
      objects: [{ name: "water-tank", what: "a tank", size: [1, 1, 1], unsure: ["the valve's inner seat"],
        parts: [{ name: "shell", on: "ground", shape: "cylinder", material: "plastic" }, { name: "float", on: "shell", at: "inside, on the arm", shape: "ball" }],
        moves: [{ name: "fill", part: "shell", how: "grow", what: "" }, { name: "float-rise", part: "float", how: "slide", follows: "fill", what: "" }] }],
      shots: [{ id: "s01", line: "n01", kind: "subject", place: "rooftop", framing: "close-up", shows: "the tank", startState: "low", action: "fills", endState: "full", moves: ["push-in"], causes: "c", parts: ["water-tank/float"], state: { "water-tank": { fill: [0.2, 0.6] } }, headline: "", labels: [], learns: "it fills" }],
    }));
    expect(storyboard).not.toBeNull();
    const html = renderToStaticMarkup(createElement(FilmPlan, { c: { storyboard, lines: [{ id: "n01", text: "It fills." }], factFixes: [] } as never, lang: "en", part: "storyboard" }));
    expect(html).toContain("Guessed: the valve&#x27;s inner seat");
    expect(html).toContain("on shell (inside, on the arm)");
    expect(html).toContain("driven by fill");
    expect(html).toContain("water-tank fill 0.2 → 0.6");
    expect(html).toContain("<details");
  });
});
