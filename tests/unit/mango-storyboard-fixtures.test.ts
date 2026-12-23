import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blueprintNotes, parseStoryboard, storyboardProblems } from "@/server/mango/storyboard";
import parts from "../../engine-kit/anything-3d/parts/index.json";

// The safety net of the universal Cutaway work: five past films' storyboards must read, note and check as they did
// before the one-topic text left the prompts and checks. A snapshot change here is a behaviour change to explain.
const PARTS = [...(parts as Array<{ name: string }>).map((p) => p.name), "person"];

describe("storyboards of past films read as before", () => {
  it.each(["f99c6a99", "ceb262d6", "76d238db", "da6d332a", "eda7b922"])("%s", (id) => {
    const text = readFileSync(`tests/fixtures/storyboards/${id}.json`, "utf8");
    const board = parseStoryboard(text);
    expect(board).not.toBeNull();
    expect(board).toMatchSnapshot("board");
    expect(blueprintNotes(board!)).toMatchSnapshot("notes");
    expect(storyboardProblems(text, board!.shots.map((s) => s.line), PARTS)).toMatchSnapshot("problems");
  });
});
