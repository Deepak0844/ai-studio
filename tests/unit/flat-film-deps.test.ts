import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { filmDeps, type FilmWiringArgs } from "@/server/mango/deps";
import { newFilmState } from "@/server/mango/steps";
import { openLookCode } from "@/worker/stages/film";

// The file work behind a 2D film's test pictures, with a stand-in renderer. The pictures and sheets are real files.
const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

async function world(o: { size?: "1080x1920" | "1920x1080"; shots?: number; frames?: unknown; dur?: number | null } = {}) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "flatdeps-")));
  roots.push(root);
  const videoId = "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e01", size = o.size ?? "1080x1920", n = o.shots ?? 3;
  const work = path.join(root, "engine", "videos", videoId, "engine", "work", "film"), film = path.join(root, "videos", videoId, "mango"), attemptDir = path.join(root, "attempt");
  for (const d of [work, attemptDir]) mkdirSync(d, { recursive: true });
  const ids = Array.from({ length: n }, (_, i) => `n${String(i + 1).padStart(2, "0")}`), shots = ids.map((id, i) => ({ id: `s${String(i + 1).padStart(2, "0")}`, lines: [id], shows: "Pip on a wall" }));
  writeFileSync(path.join(work, "STORYBOARD.json"), JSON.stringify({ form: "flat", topic: "rain", cast: [], shots }));
  writeFileSync(path.join(work, "FRAMES.json"), JSON.stringify(o.frames ?? Object.fromEntries(shots.map((s, i) => [s.id, i * 2 + 1.5]))));
  writeFileSync(path.join(work, "index.html"), "<p>one</p>");
  const jobs: string[] = [];
  const renderer = {
    async run(_c: unknown, req: { job: { kind: string; times?: number[] } }) {
      jobs.push(req.job.kind);
      if (req.job.kind === "events") {
        writeFileSync(path.join(film, "events.json"), JSON.stringify({ dur: o.dur === undefined ? n * 2 : o.dur, ev: ids.map((id, i) => ({ type: "line", id, t: i * 2 })) }));
        return { where: "cpu", files: ["events.json"], code: 0, lines: [] };
      }
      mkdirSync(path.join(film, "stills"), { recursive: true });
      const files = req.job.times!.map((t) => (execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=teal:s=${size}`, "-frames:v", "1", path.join(film, "stills", `t_${t}.jpg`)]), `stills/t_${t}.jpg`));
      return { where: "cpu", files, code: 0, lines: [] };
    },
  };
  const brief = { topic: "rain", size, seconds: [30, 60], lang: "en", style: "whiteboard", checkPictures: true } as never;
  const state = newFilmState(brief);
  state.voice = { durations: Object.fromEntries(ids.map((id) => [id, 2])), words: {}, warnings: [], spentMicroUsd: 0 } as never;
  const logs: string[] = [];
  const args = {
    db: { query: async () => ({ rows: [], rowCount: 0 }) }, root, stage: {}, renderer,
    film: { videoId, brief, state, liveUsd: 0, limitInr: 400, sourceVideoId: null, seed: null },
    ctx: { attemptDir, signal: new AbortController().signal, log: (m: string) => logs.push(m), stage: { name: "look", videoId }, config: { engine: { enabled: true, runner: "claude" } }, claim: {} },
    engine: { root: path.join(root, "engine") },
  } as unknown as FilmWiringArgs;
  const review = path.join(root, "videos", videoId, "mango-review");
  const shape = (file: string) => execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).toString().trim();
  return { deps: await filmDeps(args), work, film, review, jobs, logs, shape, root, videoId };
}

describe("a 2D film's pictures on disk", () => {
  it("reads each shot's own moment, and makes one large sheet a shot beside the look's poster", async () => {
    const w = await world();
    expect(await w.deps.shotStills!()).toEqual([1.5, 3.5, 5.5]);
    expect(await w.deps.stillsSheet!()).toBe(true);
    expect(readdirSync(w.review).sort()).toEqual(["lines.txt", "sheet-1.jpg", "sheet-2.jpg", "sheet-3.jpg", "target.jpg"]);
    expect(readFileSync(path.join(w.review, "lines.txt"), "utf8")).toBe("1 s01\n2 s02\n3 s03");
    expect(w.shape(path.join(w.review, "sheet-1.jpg"))).toBe("720,1280");
    expect(await w.deps.measuredFaults!("stills")).toEqual([]);
    expect(await w.deps.stillsSheet!(["s02"])).toBe(true);
    expect(readFileSync(path.join(w.review, "lines.txt"), "utf8")).toBe("1 s02");
  }, 60_000);

  it("a shot with no usable moment is a free, measured fault, not a stop", async () => {
    const w = await world({ frames: { s01: 1.5, s03: 99 } });
    expect((await w.deps.shotStills!()).length).toBe(3);
    expect(await w.deps.stillsSheet!()).toBe(true);
    expect((await w.deps.measuredFaults!("stills")).map((f) => f.line).sort()).toEqual(["s02", "s03"]);
  }, 60_000);

  it("a page that cannot say how long it is has no sheet", async () => {
    const w = await world({ dur: null });
    await expect(w.deps.shotStills!()).rejects.toThrow(/how long it is/);
    expect(await w.deps.stillsSheet!()).toBe(false);
  });

  it("keeps the approved pictures and puts them beside the finished film, four rows a sheet, wide films too", async () => {
    const w = await world({ size: "1920x1080", shots: 5 });
    const times = await w.deps.shotStills!();
    expect(await w.deps.frames!(times)).toHaveLength(5);
    expect(await w.deps.builtLook!(times)).toBe(true);
    expect(readdirSync(w.review).sort()).toEqual(["lines.txt", "sheet-1.jpg", "sheet-2.jpg"]);
    const rows = readFileSync(path.join(w.review, "lines.txt"), "utf8").split("\n");
    expect(rows[3]).toBe("4 t7.5 (sheet-1, row 4)");
    expect(rows[4]).toBe("5 t9.5 (sheet-2, row 1)");
  }, 60_000);

  it("a changed drawing changes the fingerprint the owner approves", async () => {
    const w = await world();
    await w.deps.shotStills!();
    const before = Buffer.concat((await openLookCode(w.film)).map((b) => Buffer.from(b)));
    expect(before.length).toBeGreaterThan(0);
    writeFileSync(path.join(w.work, "index.html"), "<p>two</p>");
    await w.deps.shotStills!();
    expect(Buffer.concat((await openLookCode(w.film)).map((b) => Buffer.from(b))).equals(before)).toBe(false);
    expect(existsSync(path.join(w.film, "STORYBOARD.json"))).toBe(true);
  });
});
