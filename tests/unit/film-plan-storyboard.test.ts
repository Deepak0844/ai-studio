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
  it("shows each process, its guesses, and each shot's flows", () => {
    const juicer = { name: "cane-juicer", what: "a juicer", size: [0.9, 1.2, 0.6],
      parts: [{ name: "frame", on: "ground", shape: "box frame", build: "tube", held: "rests" }, { name: "rollers", on: "frame", at: "in the top", shape: "two drums", build: "solid", held: "hinge" }, { name: "tray", on: "frame", at: "under the rollers", shape: "tray", build: "sheet", held: "fixed" }],
      moves: [{ name: "squeeze", part: "rollers", how: "turn", what: "" }] };
    const juice = { name: "juice", what: "cane juice", through: ["cane-juicer/rollers", "cane-juicer/tray"], driver: "cane-juicer/squeeze", direction: "down from the rollers into the tray and out of its spout", unsure: ["the tray's slope"] };
    const shot = { id: "s01", line: "n01", kind: "subject", place: "street", framing: "close-up", shows: "the juicer", startState: "dry", action: "squeezes", endState: "juice runs", moves: ["push-in"], causes: "c", parts: ["cane-juicer"], state: { "cane-juicer": { squeeze: [0, 1] } }, flows: { juice: [0, 1] }, headline: "", labels: [], learns: "it squeezes" };
    const page = (processes?: unknown[]) => {
      const storyboard = parseStoryboard(JSON.stringify({ topic: "a cane juicer", world: { who: "a", start: "b", end: "c", places: "d" }, objects: [juicer], ...(processes && { processes }), shots: [shot] }));
      expect(storyboard).not.toBeNull();
      return renderToStaticMarkup(createElement(FilmPlan, { c: { storyboard, lines: [{ id: "n01", text: "It squeezes." }], factFixes: [] } as never, lang: "en", part: "storyboard" }));
    };
    const html = page([juice]);
    expect(html).toContain("juice: cane juice, through cane-juicer/rollers → cane-juicer/tray, driven by cane-juicer/squeeze (down from the rollers into the tray and out of its spout)");
    expect(html).toContain("Guessed: the tray&#x27;s slope");
    expect(html).toContain("Flows");
    expect(html).toContain("juice 0 → 1");
    expect(page()).not.toContain("Processes");
  });
  it("shows the film's new place: what it is, what holds the subject, what opens and its points", () => {
    const place = { name: "lift-shaft", about: "a lift shaft: rails up both side walls", mounts: ["car-rails"], covers: ["front-wall", "door"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] };
    const shot = { id: "s01", line: "n01", kind: "subject", place: "lift-shaft", framing: "wide", shows: "the car", startState: "low", action: "rises", endState: "high", moves: ["push-in"], causes: "c", parts: [], headline: "", labels: [], learns: "l" };
    const page = (withPlace: boolean) => renderToStaticMarkup(createElement(FilmPlan, { c: { storyboard: parseStoryboard(JSON.stringify({ topic: "a lift", world: { who: "a", start: "b", end: "c", places: "d" }, ...(withPlace && { place }), shots: [shot] })), lines: [{ id: "n01", text: "It rises." }], factFixes: [] } as never, lang: "en", part: "storyboard" }));
    const html = page(true);
    expect(html).toContain("New place: lift-shaft");
    expect(html).toContain("a lift shaft: rails up both side walls");
    expect(html).toContain("Holds the subject: car-rails");
    expect(html).toContain("Opens for a view: front-wall, door");
    expect(html).toContain("Round it: pit");
    expect(html).toContain("Points: car-top");
    expect(page(false)).not.toContain("New place");
  });
  it("shows the storyboard's topic, and the same shots when a new board gives none", () => {
    const shots = [{ id: "s01", line: "n01", kind: "subject", place: "home", framing: "close-up", shows: "the pump", startState: "low", action: "lifts", endState: "up", moves: ["push-in"], causes: "c", parts: ["pump"], headline: "", labels: [], learns: "it lifts water" }];
    const page = (topic?: string) => {
      const storyboard = parseStoryboard(JSON.stringify({ ...(topic && { topic }), world: { who: "a", start: "b", end: "c", places: "d" }, objects: [], shots }));
      expect(storyboard).not.toBeNull();
      return renderToStaticMarkup(createElement(FilmPlan, { c: { storyboard, lines: [{ id: "n01", text: "It lifts." }], factFixes: [] } as never, lang: "en", part: "storyboard" }));
    };
    const shotRows = (html: string) => html.slice(html.indexOf("<ol"), html.indexOf("</ol>"));
    expect(page("a hand pump that lifts well water")).toContain("Topic: a hand pump that lifts well water");
    expect(page()).not.toContain("Topic:");
    expect(shotRows(page())).toBe(shotRows(page("a hand pump that lifts well water")));
  });

  it("shows what the storyboard check found and had changed, the facts apart", () => {
    const storyboard = parseStoryboard(JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, shots: [{ id: "s01", line: "n01", place: "seabed", shows: "a cable", moves: ["flow"], causes: "c", parts: [], headline: "", labels: [], learns: "l" }] }));
    const c = { storyboard, lines: [{ id: "n01", text: "Hi." }], factFixes: [{ wrong: "the coils spin", show: "the shell spins" }], boardOpen: [{ line: "s01", wrong: "a phone under water", show: "put it on land" }] };
    const html = renderToStaticMarkup(createElement(FilmPlan, { c: c as never, lang: "en", part: "storyboard" }));
    expect(html).toContain("Found by the storyboard check and changed: please look at these (1)");
    expect(html).toContain("s01: a phone under water → put it on land");
    expect(html).toContain("Fixed after the fact check");
    const none = renderToStaticMarkup(createElement(FilmPlan, { c: { ...c, boardOpen: [] } as never, lang: "en", part: "storyboard" }));
    expect(none).not.toContain("Found by the storyboard check");
  });
});

describe("a finished film's warnings", () => {
  it("are read from the finished film step only, and only as words", async () => {
    const { filmWarnings } = await import("@/server/core/film-view");
    expect(filmWarnings({ status: "succeeded", result: { warnings: ["a", 3, "", "b"] } })).toEqual(["a", "b"]);
    expect(filmWarnings({ status: "failed", result: { warnings: ["a"] } })).toEqual([]);
    expect(filmWarnings({ status: "succeeded", result: null })).toEqual([]);
    expect(filmWarnings({ result: { warnings: ["a"] } })).toEqual([]);
  });
  it("are listed beside the video, and nothing is shown when there are none", async () => {
    const { FilmWarnings } = await import("@/app/(app)/videos/[id]/film-warnings");
    expect(renderToStaticMarkup(createElement(FilmWarnings, { warnings: ["The script check gave no answer (failed: boom)."] }))).toContain("The script check gave no answer (failed: boom).");
    expect(renderToStaticMarkup(createElement(FilmWarnings, { warnings: [] }))).toBe("");
  });
});

describe("an algorithm film's counts on the plan card", () => {
  const algo = { unit: "doors opened", race: true, fast: 6, plain: 47, fastAvg: 5.6, plainAvg: 32.5, n: 20 };
  const html = (more: object) => renderToStaticMarkup(createElement(FilmPlan, { c: { lines: [{ id: "n01", text: "Hi." }], facts: [], skipped: [], treatment: "T", ...more } as never, lang: "en" }));
  it("shows the race beside the average", () => {
    expect(html({ algo })).toContain("This film: 47 against 6 doors opened. Average over 20 other tries: 32.5 against 5.6.");
  });
  it("shows only its own count when there is no race, and nothing for other films", () => {
    expect(html({ algo: { ...algo, race: false } })).toContain("This film: 6 doors opened. Average over 20 other tries: 5.6.");
    expect(html({})).not.toContain("This film:");
  });
});
