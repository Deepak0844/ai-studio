import { describe, expect, it } from "vitest";
import { FLAT_RULES, flatShapeRules } from "@/server/mango/flat-board";
import { flatBoardFix, flatBoardReview, flatBoardTask, flatHere, flatLookNote, flatLookTask, flatMotionTask, flatPicturesFix, flatPicturesReview } from "@/server/mango/flat-prompts";

const limits = [{ id: "s01", lines: ["n01"], seconds: 1, maxChars: 0 }, { id: "s02", lines: ["n02", "n03"], seconds: 6, maxChars: 67 }];
const finding = { line: "s01", wrong: "the pump is missing", show: "draw it" };
const SHAPES = ["ladder", "riddle", "story", "tale"] as const;

describe("the prompts of a 2D film's storyboard and pictures", () => {
  it("gives the writer, the check and the fix the same picture rules, word for word", () => {
    for (const p of [flatBoardTask(), flatBoardReview(), flatBoardFix([finding], [])]) expect(p).toContain(FLAT_RULES);
  });
  it("gives each script type its own rules, to the same three, and an explainer none of them", () => {
    for (const shape of SHAPES) {
      expect(flatShapeRules(shape), shape).not.toBe("");
      for (const p of [flatBoardTask(shape), flatBoardReview(shape), flatBoardFix([finding], [], shape), flatPicturesReview(shape)]) expect(p, shape).toContain(flatShapeRules(shape));
      expect(flatBoardTask("explain")).not.toContain(flatShapeRules(shape));
    }
    expect(flatShapeRules("explain")).toBe("");
    expect(flatShapeRules("story")).toMatch(/Nothing scary/);
    expect(flatShapeRules("tale")).toMatch(/No gore/);
  });
  it("asks for the fields and limits the app checks", () => {
    for (const w of ['"form": "flat"', "at most 24 shots", '"cast"', '"keeps"', '"feeling"', '"jump"', "film/STORYBOARD.json", "scene, diagram, chart, text", "wide, medium, close-up"]) expect(flatBoardTask("story")).toContain(w);
  });
  it("never speaks of 3D: no metres, orbits, parts or box", () => {
    for (const p of [flatBoardTask("ladder"), flatBoardReview("ladder"), flatPicturesReview(), flatHere("board")]) expect(p).not.toMatch(/metre|orbit|Three\.js|Sculta|\bbox_put\b|film\/objects/);
  });
  it("draws one finished picture a shot and writes when each is complete", () => {
    const p = flatLookTask(limits, "whiteboard");
    expect(p).toContain('film/FRAMES.json as {"s01": 3.2');
    expect(p).toContain('{type: "line", id, t}');
    expect(p).toContain("s01 (n01) 1 s, no headline and no label");
    expect(p).toContain("s02 (n02, n03) 6 s, at most 67 characters each");
    expect(p).toMatch(/no mix\.py/i);
    expect(flatLookNote(limits)).toMatch(/Change only what the note asks for/);
  });
  it("adds movement without losing what was approved, and gives a ladder its word captions", () => {
    expect(flatMotionTask("explain")).toMatch(/at its time in film\/FRAMES\.json/);
    expect(flatMotionTask("explain")).toContain("film/mix.py");
    expect(flatMotionTask("ladder")).toContain("this film is a ladder Short");
    expect(flatMotionTask("explain")).not.toContain("this film is a ladder Short");
  });
  it("tells the picture check what is not a fault yet, and that the owner's note wins", () => {
    expect(flatPicturesReview()).toMatch(/never report that nothing moves/);
    expect(flatPicturesReview()).toMatch(/the note wins/);
    expect(flatPicturesFix([finding])).toContain("s01: the pump is missing. Show: draw it");
  });
  it("tells a storyboard run only what it uses", () => {
    expect(flatHere("board")).not.toMatch(/still\(times\)|mix\.py/);
    expect(flatHere("look", "whiteboard")).toMatch(/still\(times\)/);
    expect(flatHere("build", "whiteboard")).toContain("film/STORYBOARD.json");
  });
});
