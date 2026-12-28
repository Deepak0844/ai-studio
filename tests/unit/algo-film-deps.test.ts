import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { boxDir } from "@/server/box/box";
import type { Box } from "@/server/box/plan";
import { filmDeps, type FilmWiringArgs } from "@/server/mango/deps";
import { newFilmState } from "@/server/mango/steps";

// An algorithm film's wiring: the app's own check runs the film's code in the film's box.
const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

async function wire(shape?: "algorithm") {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "algodeps-"))), videoId = "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e02";
  roots.push(root);
  const work = path.join(root, "engine", "videos", videoId, "engine", "work", "film"), attemptDir = path.join(root, "attempt");
  for (const d of [work, attemptDir]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(work, "ALGO.py"), "x = 1\n");
  const ran: string[] = [];
  const box = {
    start: async () => undefined, stop: async () => undefined, hosts: async () => [], pause: async () => undefined, sweep: async () => undefined,
    run: async (_v: string, cmd: string) => { ran.push(cmd); writeFileSync(path.join(boxDir(root, videoId), "algo", "RUN.json"), JSON.stringify({ problem: "line 1: no START" })); return { code: 0, output: "", timedOut: false }; },
  } as unknown as Box;
  const brief = { topic: "t", size: "1080x1920", seconds: [30, 60], lang: "en", style: "cutaway-3d", ...(shape && { shape }) } as never;
  const deps = await filmDeps({
    db: { query: async () => ({ rows: [], rowCount: 0 }) }, root, stage: {}, box, renderer: {},
    film: { videoId, brief, state: newFilmState(brief), liveUsd: 0, limitInr: 400, sourceVideoId: null, seed: null },
    ctx: { attemptDir, signal: new AbortController().signal, log: () => undefined, stage: { name: "draft", videoId }, config: { engine: { enabled: true, runner: "claude" } }, claim: {} },
    engine: { root: path.join(root, "engine") },
  } as unknown as FilmWiringArgs);
  return { deps, ran };
}

describe("an algorithm film's wiring", () => {
  it("runs the code the AI wrote in the film's box, with a time limit", async () => {
    const { deps, ran } = await wire("algorithm");
    expect(await deps.algorithm!()).toEqual({ ok: false, problem: "line 1: no START" });
    expect(ran).toEqual([expect.stringMatching(/^timeout 10 python3 -I \/box\/algo\/run_algo\.py/)]);
  });
  it("is not there for any other film", async () => {
    expect((await wire()).deps.algorithm).toBeUndefined();
  });
});
