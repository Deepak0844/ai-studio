import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseAlgo } from "@/server/mango/algo";
import { flatData, flatTimes } from "@/server/mango/algo-flat";
import { parseRun } from "@/server/mango/algo-run";
import { parseLines } from "@/server/mango/voice";

function film(name: string) {
  const read = (f: string) => readFileSync(path.join("tests/fixtures/algo", name, f), "utf8");
  const algo = parseAlgo(read("ALGO.json")), run = parseRun(read("RUN.json"));
  if (!algo.ok || !run.ok) throw new Error(name);
  const lines = parseLines(read("lines.json"));
  return { algo: algo.value, run: run.run, lines, durations: Object.fromEntries(lines.map((l) => [l.id, 3])) };
}

describe("an app-drawn algorithm film", () => {
  it("stops with the voice when the last line runs into line 1", () => {
    const f = film("search"), last = f.lines.at(-1)!;
    const d = flatData({ ...f, lines: [...f.lines.slice(0, -1), { ...last, text: "All that work, because..." }] });
    expect(d.dur - d.shots.at(-1)!.t0).toBeCloseTo((f.durations[last.id] ?? 2) + 0.05);
    expect(d.shots.at(-1)!.t1).toBe(d.dur);
  });

  it("speaks the lines one after another from the first frame", () => {
    const f = film("search"), d = flatData(f);
    expect(d.shots.map((s) => s.line)).toEqual(f.lines.map((l) => l.id));
    expect(d.shots[0]!.t0).toBe(0);
    for (const [i, s] of d.shots.entries()) if (i) expect(s.t0).toBeCloseTo(d.shots[i - 1]!.t1, 5);
    expect(d.dur).toBeGreaterThan(d.shots.at(-1)!.t1);
  });

  it("shows the plain way going on from line 1, and every step of both ways, in order", () => {
    const f = film("search"), d = flatData(f);
    expect(d.shots[0]).toMatchObject({ way: "plain", from: 0 });
    expect(d.shots[0]!.to).toBeGreaterThan(0);
    for (const way of ["plain", "fast"] as const) {
      const own = d.shots.filter((s) => s.way === way);
      // A line may stand still where the last one stopped; no step is skipped or shown twice.
      for (const [i, s] of own.entries()) expect(s.from).toBe(i ? own[i - 1]!.to : 0);
      expect(own.at(-1)!.to).toBe(f.run[way].steps.length);
    }
  });

  it("finishes the trick on the answer's line", () => {
    const f = film("search"), d = flatData(f);
    expect(d.shots.find((s) => s.line === f.algo.answer)!.to).toBe(f.run.fast.steps.length);
    expect(d.shots.find((s) => s.line === f.algo.parts.clue)).toMatchObject({ way: "fast", from: 0, to: 1 }); // the first row, taken in without a count
  });

  it("ends a line on the step whose count it says", () => {
    const f = film("search");
    f.algo.counts = [{ line: "n04", way: "fast", upTo: 3 }];
    const shot = flatData(f).shots.find((s) => s.line === "n04")!;
    const counted = f.run.fast.steps.slice(0, shot.to).reduce((a, s) => a + s.count, 0);
    expect(counted).toBe(3);
  });

  it("races on its line, shows code on its line and names the algorithm only after the answer", () => {
    const f = film("search"), d = flatData(f);
    expect(d.shots.find((s) => s.line === f.algo.parts.race)!.way).toBe("both");
    expect(d.shots.find((s) => s.line === f.algo.parts.code)!.way).toBe("code");
    const done = d.shots.findIndex((s) => s.line === f.algo.answer);
    expect(d.shots.slice(0, done + 1).every((s) => !s.named)).toBe(true);
    expect(d.shots.slice(done + 1).some((s) => s.named)).toBe(true);
  });

  it("draws each thing by its own nature", () => {
    expect(flatData(film("search")).layout).toBe("cells");
    expect(flatData(film("maze")).layout).toBe("spots");
    expect(flatData(film("linked-list")).layout).toBe("chain");
  });

  it("sets each sample in its scene, and falls back to cards for a thing of another shape", () => {
    expect(flatData(film("search")).scene).toBe("lockers");
    expect(flatData(film("maze")).scene).toBe("pipes");
    expect(flatData(film("linked-list")).scene).toBe("train");
    const f = film("maze");
    f.algo.scene = "train";
    expect(flatData(f).scene).toBe("cards");
    delete f.algo.scene;
    expect(flatData(f).scene).toBe("cards");
  });

  it("takes at most 16 test pictures, in time order, inside the film", () => {
    const f = film("search"), t = flatTimes(flatData(f));
    expect(t.length).toBeGreaterThan(3);
    expect(t.length).toBeLessThanOrEqual(16);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
    expect(t.at(-1)!).toBeLessThan(flatData(f).dur);
  });
});
