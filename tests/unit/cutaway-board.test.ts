import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lay, pageBoard } from "@/server/mango/anything-renderer";
import { parseStoryboard } from "@/server/mango/storyboard";

const shot = (id: string, line: string, more: object = {}) => ({ id, line, kind: "subject", place: "home", shows: "x", startState: "a", action: "b", endState: "c", moves: ["push-in"], causes: "c", parts: ["pump"], headline: "", labels: [], learns: "l", ...more });
const board = {
  topic: "a pump", world: { who: "a", start: "b", end: "c", places: "d" },
  objects: [{ name: "pump", what: "a pump", size: [0.5, 0.5, 0.5], parts: [{ name: "body", on: "ground", shape: "a drum" }], moves: [] }],
  processes: [{ name: "supply", what: "water", through: ["pump/body", "home"] }, { name: "power", what: "current", through: ["pump"], direction: "in" }],
  shots: [shot("s01", "n01"), shot("s02", "n02", { flows: { supply: [0, 0.5] }, word: "fills", jump: "the next day" }), shot("s03", "n03", { place: "kitchen" })],
};
const words = { n01: [{ word: "The", startS: 0, endS: 0.2 }], n02: [{ word: "It", startS: 0, endS: 0.1 }, { word: "fills,", startS: 0.4, endS: 0.7 }] };

describe("the page's board", () => {
  it("pageBoard keeps what the page checks and nothing else", () => {
    expect(pageBoard(parseStoryboard(JSON.stringify(board)), words)).toEqual({
      processes: [{ name: "supply", through: ["pump/body", "home"] }, { name: "power", through: ["pump"] }],
      shots: {
        s01: { line: "n01", place: "home" },
        s02: { line: "n02", place: "home", flows: { supply: [0, 0.5] }, word: "fills", jump: true },
        s03: { line: "n03", place: "kitchen" },
      },
      words: { n01: [{ word: "The", startS: 0 }], n02: [{ word: "It", startS: 0 }, { word: "fills,", startS: 0.4 }] },
      scales: { objects: { pump: 1 }, places: { home: 1, kitchen: 1 }, shots: { s01: 1, s02: 1, s03: 1 }, real: { pump: 0.5 } },
    });
  });
  it("marks the first shot as the hook only when the ladder's first failure is on its line", () => {
    const b = parseStoryboard(JSON.stringify(board));
    expect(pageBoard(b, words, "n01").shots.s01).toMatchObject({ hook: true });
    expect(JSON.stringify(pageBoard(b, words, "n02"))).not.toContain("hook");
  });
  it("carries an algorithm film's run and shown code, and is as before for any other film", () => {
    const b = parseStoryboard(JSON.stringify(board)), step = { look: ["0"], count: 1 as const };
    const run = { sha: "x", start: { items: ["0"], link: {}, value: {}, at: {} }, fast: { steps: [step], count: 1, answer: 0 }, plain: { steps: [step, step], count: 2, answer: 0 }, cases: { n: 20 as const, wrong: [], fastAvg: 1, plainAvg: 2 } };
    const code = { lines: ["a = 1"], light: [0], note: "n" };
    expect(pageBoard(b, words, undefined, { run, unit: "looks", code }).algo).toEqual({ start: run.start, fast: [step], plain: [step, step], unit: "looks", code, runs: {} });
    expect(JSON.stringify(pageBoard(b, words))).not.toContain("algo");
  });
  it("no board and no words give empty lists and null words", () => {
    expect(pageBoard(null, null)).toEqual({ processes: [], shots: {}, words: null, scales: { objects: {}, places: {}, shots: {}, real: {} } });
  });
});

describe("the board laid beside a cutaway film", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "board-")); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const read = () => {
    const text = readFileSync(path.join(dir, "app", "board.js"), "utf8");
    expect(text.startsWith("export default ")).toBe(true);
    return JSON.parse(text.slice("export default ".length).replace(/;\s*$/, ""));
  };
  it("a film with a real voice gets its word times", async () => {
    writeFileSync(path.join(dir, "STORYBOARD.json"), JSON.stringify(board));
    mkdirSync(path.join(dir, "voice"));
    writeFileSync(path.join(dir, "voice", "words.json"), JSON.stringify(words));
    writeFileSync(path.join(dir, "TURNS.json"), JSON.stringify({ turns: [{ line: "n01", problem: "it leaks", fix: "a seal" }], payoff: "a pump" }));
    await lay(dir, 3, false, true);
    expect(read().shots.s01.hook).toBe(true);
    expect(read().words.n02[1]).toEqual({ word: "fills,", startS: 0.4 });
    expect(read().shots.s02.word).toBe("fills");
  });
  it("a film that opens on a home thing at work has its first shot moving from the start too", async () => {
    writeFileSync(path.join(dir, "STORYBOARD.json"), JSON.stringify(board));
    writeFileSync(path.join(dir, "TURNS.json"), JSON.stringify({ start: "hand pump", turns: [{ line: "n02", problem: "it leaks", fix: "a seal" }], payoff: "a pump" }));
    await lay(dir, 3, false, true);
    expect(read().shots.s01.hook).toBe(true);
    expect(read().shots.s02.hook).toBeUndefined();
  });
  it("a test-tone voice gives no words", async () => {
    writeFileSync(path.join(dir, "STORYBOARD.json"), JSON.stringify(board));
    mkdirSync(path.join(dir, "voice"));
    writeFileSync(path.join(dir, "voice", "words.json"), JSON.stringify(words));
    writeFileSync(path.join(dir, "voice", "placeholder"), "");
    await lay(dir, 3, false, true);
    expect(read().words).toBeNull();
  });
  it("a film with no storyboard gets the empty board", async () => {
    await lay(dir, 3, false, true);
    expect(read()).toEqual({ processes: [], shots: {}, words: null, scales: { objects: {}, places: {}, shots: {}, real: {} } });
  });
});
