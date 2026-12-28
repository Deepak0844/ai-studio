import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { algoProblems, parseAlgo } from "@/server/mango/algo";
import { algoBoardNotes, algoBoardProblems } from "@/server/mango/algo-board";
import { parseRun } from "@/server/mango/algo-run";
import { placesIndex } from "@/server/mango/anything-renderer";
import { spokenSeconds } from "@/server/mango/length-check";
import { parseStoryboard, placeChoices, storyboardProblems } from "@/server/mango/storyboard";
import { parseLines } from "@/server/mango/voice";

// The three samples (scripts/algo-sample.ts draws them): written by hand, and held to every rule a film's own files are.
describe.each(["search", "linked-list", "maze"])("the sample %s", (name) => {
  const read = (file: string) => readFileSync(path.join("tests/fixtures/algo", name, file), "utf8");
  const code = read("ALGO.py"), sheet = parseAlgo(read("ALGO.json")), run = parseRun(read("RUN.json")), lines = parseLines(read("lines.json"));
  if (!sheet.ok || !run.ok) throw new Error("the sample's files do not read");

  it("has the run its code gives today", () => {
    const out = path.join(mkdtempSync(path.join(tmpdir(), "algo-sample-")), "RUN.json");
    execFileSync("python3", ["-I", "engine-kit/algo/run_algo.py", path.join("tests/fixtures/algo", name, "ALGO.py"), out]);
    expect(parseRun(readFileSync(out, "utf8"), createHash("sha256").update(code).digest("hex"))).toEqual(run);
  });
  it("passes the script's checks", () => {
    expect(algoProblems({ algo: sheet.value, run: run.run, code, lines, facts: read("FACTS.md"), lang: "en" })).toEqual([]);
  });
  it("passes the storyboard's checks, without a note", async () => {
    const text = read("STORYBOARD.json"), board = parseStoryboard(text)!, places = placeChoices(await placesIndex()).map((p) => p.name);
    expect(algoBoardProblems(board, sheet.value, run.run)).toEqual([]);
    const seconds = new Map(lines.map((l) => [l.id, spokenSeconds([l], "en")]));
    expect(algoBoardNotes(board, sheet.value, (id) => seconds.get(id)!)).toEqual([]);
    expect(storyboardProblems(text, lines.map((l) => l.id), [], ["lockers"], true, places)).toEqual([]);
  });
});
it("the list has no race, the other two have one", () => {
  const race = (n: string) => { const a = parseAlgo(readFileSync(`tests/fixtures/algo/${n}/ALGO.json`, "utf8")); return a.ok && !!a.value.parts.race; };
  expect(["search", "linked-list", "maze"].map(race)).toEqual([true, false, true]);
});
