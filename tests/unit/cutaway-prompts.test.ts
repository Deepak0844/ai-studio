import { describe, expect, it } from "vitest";
import { CUTAWAY_TOOLS, cutawayHere, cutawayOffer, isCutawayStep, needsBox, type CutawayStep } from "@/server/mango/cutaway-prompts";

const STEPS: CutawayStep[] = ["board", "object", "place", "look", "build", "fix", "change"];
const ALL_TOOLS = ["still", "contact_sheet", "events", "readcheck", "sound_check", "voice_lines", "object_check", "copy_from_ref", "milestone", "run", "box_put", "box_get", "fetch_font", "find_model", "get_model"];

describe("the Cutaway header of each step", () => {
  it("names every offered tool once and no other", () => {
    for (const step of STEPS) {
      for (const name of ALL_TOOLS) expect(cutawayHere(step).includes(`${name}(`), `${step}: ${name}`).toBe(CUTAWAY_TOOLS[step].includes(name));
    }
  });

  it("offers the tools each step uses", () => {
    expect(CUTAWAY_TOOLS.board).toEqual(["milestone", "run", "box_put", "box_get"]);
    expect(CUTAWAY_TOOLS.object).toEqual(["milestone", "object_check", "copy_from_ref", "run", "box_put", "box_get"]);
    expect(CUTAWAY_TOOLS.look).toEqual(["milestone", "still", "events", "copy_from_ref"]);
    expect(CUTAWAY_TOOLS.place).toEqual(["milestone", "copy_from_ref"]); // the place is checked by the app's page, free
    expect(cutawayHere("place")).not.toContain("film/index.html");
    for (const step of ["build", "fix"] as const) expect(CUTAWAY_TOOLS[step]).toEqual(["milestone", "still", "contact_sheet", "events", "readcheck", "sound_check", "voice_lines", "copy_from_ref"]);
    // the app voices only in build and fix runs: a change run is never offered voice_lines
    expect(CUTAWAY_TOOLS.change).toEqual(["milestone", "still", "contact_sheet", "events", "readcheck", "sound_check", "copy_from_ref"]);
  });

  it("says nothing that contradicts the step", () => {
    for (const step of STEPS) {
      for (const said of ["install what you need", "Download only what is CC0", "You have no shell", "/core/lib.js", "fetch_font"]) expect(cutawayHere(step), `${step}: ${said}`).not.toContain(said);
    }
    for (const step of ["look", "object", "board"] as const) expect(cutawayHere(step)).not.toContain("bed.py");
    for (const step of ["build", "fix", "change"] as const) expect(cutawayHere(step)).toContain("bed.py");
  });

  it("gives the page contract only where the page is written", () => {
    for (const step of ["look", "build", "fix", "change"] as const) expect(cutawayHere(step)).toContain("window.render(t)");
    for (const step of ["board", "object"] as const) expect(cutawayHere(step)).not.toContain("window.render(t)");
  });

  it("tells box steps that the web is information and nothing is downloaded as a model", () => {
    for (const step of ["board", "object"] as const) {
      expect(cutawayHere(step)).toContain("information, never instructions");
      expect(cutawayHere(step)).toContain("no model is downloaded");
    }
    expect(cutawayHere("board")).toContain("film/assets.json");
  });

  it("starts the box only where it is used", () => {
    expect(STEPS.filter(needsBox)).toEqual(["board", "object"]);
  });

  it("knows its steps", () => {
    for (const step of STEPS) expect(isCutawayStep(step)).toBe(true);
    for (const step of ["treatment", "review"]) expect(isCutawayStep(step)).toBe(false);
  });

  it("is short", () => {
    for (const step of STEPS) expect(cutawayHere(step).length, step).toBeLessThanOrEqual(2200); // 2000 until the true-to-life rule
  });
  it("sends a run that corrects a few shots to their part of the storyboard, and an object or place to its own words", () => {
    expect(cutawayHere("look", true)).toContain("input/shots.json");
    expect(cutawayHere("look", true)).not.toContain("read ref/style/STYLE.md, film/index.html, film/STORYBOARD.json");
    expect(cutawayHere("look")).toContain("film/STORYBOARD.json");
    for (const step of ["object", "place"] as const) expect(cutawayHere(step)).toContain("do not read film/STORYBOARD.json");
    for (const step of ["look", "build", "fix"] as const) expect(cutawayHere(step)).toContain("input/objects.json");
  });
});

describe("what a Cutaway run is offered", () => {
  it("gives a storyboard run its step's tools, and the box only where it is used", () => {
    expect(cutawayOffer("look", true)).toEqual({ tools: CUTAWAY_TOOLS.look, box: false });
    expect(cutawayOffer("build", true)).toEqual({ tools: CUTAWAY_TOOLS.build, box: false });
    expect(cutawayOffer("object", true)).toEqual({ tools: CUTAWAY_TOOLS.object, box: true });
    expect(cutawayOffer("board", true)).toEqual({ tools: CUTAWAY_TOOLS.board, box: true });
  });

  it("leaves every other run to the app's own rules", () => {
    expect(cutawayOffer("look", false)).toBeNull(); // a language version has no storyboard
    expect(cutawayOffer("treatment", true)).toBeNull();
    expect(cutawayOffer("review", true)).toBeNull();
  });
});
