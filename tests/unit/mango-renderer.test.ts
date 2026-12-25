import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildEngineConfig } from "@/server/core/engine-config";
import { NotProcessedError } from "@/server/core/error-class";
import type { StageContext } from "@/server/core/stage-handler";
import { helperFromEnv, mangoRenderer, type Helper } from "@/server/mango/renderer";
import type { MangoRequest } from "@/server/mango/jobs";
import type { ContainerRunner } from "@/server/providers/renderer/container-runner";
import type { RenderRequest } from "@/server/render/render-job";

const ID = "01890f3e-1111-7222-8333-123456789abc";
let root: string;
let logs: string[];
let pct: number[];
const film = () => path.join(root, "videos", ID, "mango");
const attempt = () => path.join(root, "videos", ID, "attempt-1");
beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "mr-")));
  mkdirSync(film(), { recursive: true });
  mkdirSync(attempt(), { recursive: true });
  writeFileSync(path.join(film(), "index.html"), "x");
  logs = [];
  pct = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const ctx = () => ({ stage: { name: "render", videoId: ID }, claim: { stageRunId: "run-1", fence: 1 }, signal: new AbortController().signal, attemptDir: attempt(), config: buildEngineConfig(new Map()), log: (l: string) => logs.push(l), progress: (p: number) => pct.push(p) }) as unknown as StageContext;

const helper = (over: Partial<Helper> = {}): Helper => ({
  health: async () => ({ gpu: "gpu", renderer: "Apple M4", missing: [] }),
  run: async (_req, on) => { on({ t: "progress", pct: 50 }); writeFileSync(path.join(film(), "video.mp4"), "v"); return { code: 0, timedOut: false }; },
  ...over,
});
function containers(behave?: (req: RenderRequest) => number) {
  const seen: RenderRequest[] = [];
  const runner = {
    run: async (_c: StageContext, req: RenderRequest) => {
      seen.push(req);
      const code = behave ? behave(req) : (writeFileSync(path.join(req.outDir, "video.mp4"), "v"), 0);
      return { r: { code, signal: null, timedOut: false, truncated: false, aborted: false }, tail: ["boom"], image: "img" };
    },
  } as unknown as ContainerRunner;
  return { runner, seen };
}
const video = { videoId: ID, size: "1080x1920", job: { kind: "video", fps: 24, workers: 2 } } as const;
const make = (h: Helper | null, runner = containers().runner) => mangoRenderer({ root, helper: h, runner });

describe("where films are drawn", () => {
  it("the graphics chip when the helper says so, else the processor with the reason", async () => {
    expect(await make(helper()).where()).toEqual({ where: "gpu", reason: "Graphics chip (helper)" });
    expect(await make(null).where()).toEqual({ where: "cpu", reason: "Processor (slower): the render helper is not set up." });
    expect(await make(helper({ health: async () => { throw new Error("x"); } })).where()).toEqual({ where: "cpu", reason: "Processor (slower): the render helper does not answer." });
    expect(await make(helper({ health: async () => ({ gpu: "cpu", renderer: "SwiftShader", missing: [] }) })).where()).toEqual({ where: "cpu", reason: "Processor (slower): the helper found no graphics chip." });
    expect((await make(helper({ health: async () => ({ gpu: "gpu", renderer: "A", missing: ["ffmpeg 7 or newer"] }) })).where()).reason).toBe("Processor (slower): the helper is missing ffmpeg 7 or newer.");
  });
  it("draws with the helper when it has the chip, and reports progress", async () => {
    const c = containers();
    expect(await make(helper(), c.runner).run(ctx(), video)).toMatchObject({ where: "gpu", files: ["video.mp4"], code: 0 });
    expect(pct).toEqual([50]);
    expect(c.seen).toHaveLength(0);
  });
  it("draws in the container without one, and puts the result in the film folder", async () => {
    const c = containers();
    expect(await make(null, c.runner).run(ctx(), video)).toMatchObject({ where: "cpu", files: ["video.mp4"] });
    expect(c.seen[0]).toMatchObject({ kind: "mango-render", inDir: film(), film: { size: "1080x1920" } });
    expect(existsSync(path.join(film(), "video.mp4"))).toBe(true);
    expect(existsSync(path.join(attempt(), "draw-out"))).toBe(false);
  });
  it("gives every container job its own new output folder (a reused name can be stale inside the container on a Mac)", async () => {
    const c = containers();
    const r = make(null, c.runner);
    await r.run(ctx(), video);
    await r.run(ctx(), video);
    expect(new Set(c.seen.map((x) => x.outDir)).size).toBe(2);
    expect(readdirSync(attempt())).toEqual([]);
  });
  it("a helper that stops mid-job fails the step, leaves no half file, and never switches inside the job", async () => {
    const c = containers();
    const h = helper({ run: async () => { writeFileSync(path.join(film(), "video.mp4"), "half"); throw new Error("socket hang up"); } });
    const e = await make(h, c.runner).run(ctx(), video).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NotProcessedError);
    expect((e as Error).message).toBe("The render helper stopped. Press retry.");
    expect(existsSync(path.join(film(), "video.mp4"))).toBe(false);
    expect(c.seen).toHaveLength(0);
  });
  it("a helper that refuses the film says that, not that it stopped", async () => {
    const h = helperFromEnv({ RENDER_HELPER_URL: "http://helper", RENDER_HELPER_TOKEN: "t".repeat(32) }, (async (url: string) =>
      String(url).endsWith("/v1/health") ? Response.json({ gpu: "gpu", renderer: "A", missing: [] }) : new Response("{}", { status: 400 })) as typeof fetch);
    await expect(make(h).run(ctx(), video)).rejects.toThrow("The render helper refused this film folder.");
  });
  it("a failed drawing says so and leaves no earlier or half file", async () => {
    writeFileSync(path.join(film(), "video.mp4"), "old");
    const c = containers(() => 1);
    await expect(make(null, c.runner).run(ctx(), video)).rejects.toThrow(/drawing step failed.*boom/);
    expect(existsSync(path.join(film(), "video.mp4"))).toBe(false);
    await expect(make(helper({ run: async () => ({ code: null, timedOut: true }) })).run(ctx(), video)).rejects.toThrow(/too long/);
  });
  it("a reading-time check that fails is an answer, not a broken step", async () => {
    const r = await make(helper({ run: async (_q, on) => { on({ t: "line", s: "BAD title" }); return { code: 1, timedOut: false }; } })).run(ctx(), { videoId: ID, size: "1080x1920", job: { kind: "readcheck" } });
    expect(r).toMatchObject({ code: 1, files: [], lines: ["BAD title"] });
  });
  // A real film printed its failing texts first, then 40 passing ones: the AI was told "could not check" and never saw them.
  it("keeps every failing text of a long reading-time check, once each, however early it was printed", async () => {
    const h = helper({ run: async (_q, on) => {
      on({ t: "line", s: "BAD MAGNETRON          at 14.44s  got 0.12s" });
      for (const t of ["26.48", "26.52", "26.56"]) on({ t: "line", s: `BAD ghz                at ${t}s  got 0.04s` });
      on({ t: "line", s: "BAD HOT CENTRE ROD     at 16.92s  got 2.00s" });
      for (let i = 0; i < 60; i++) on({ t: "line", s: `OK  title${i}` });
      return { code: 1, timedOut: false };
    } });
    const r = await make(h).run(ctx(), { videoId: ID, size: "1080x1920", job: { kind: "readcheck" } });
    expect(r.lines).toEqual(["BAD MAGNETRON          at 14.44s  got 0.12s", "BAD ghz                at 26.48s  got 0.04s", "BAD HOT CENTRE ROD     at 16.92s  got 2.00s"]);
  });
  // Lift film 786e9c19: every headline is word-0, so its second failing headline was never told.
  it("keeps two failing texts that share an id, and a running counter once", async () => {
    const bad = (id: string, t: string, text: string) => `BAD ${id}             at ${t}s   13 chars  need 2.37s  got 2.08s  "${text}"`;
    const h = helper({ run: async (_q, on) => {
      for (const s of [bad("word-0", "8.56", "All cables gone"), bad("word-0", "20.08", "Spin makes things fly"), bad("ghz", "1.00", "10 GHz"), bad("ghz", "1.04", "11 GHz")]) on({ t: "line", s });
      return { code: 1, timedOut: false };
    } });
    const r = await make(h).run(ctx(), { videoId: ID, size: "1080x1920", job: { kind: "readcheck" } });
    expect(r.lines.map((l) => /"(.*)"$/.exec(l)![1])).toEqual(["All cables gone", "Spin makes things fly", "10 GHz"]);
  });
  it("takes stills from the container one by one and no links", async () => {
    const req: MangoRequest = { videoId: ID, size: "1080x1920", job: { kind: "stills", times: [1] } };
    const c = containers((r) => { mkdirSync(path.join(r.outDir, "stills")); writeFileSync(path.join(r.outDir, "stills", "t_1.jpg"), "j"); symlinkSync("/etc/hosts", path.join(r.outDir, "stills", "t_2.jpg")); return 0; });
    await expect(make(null, c.runner).run(ctx(), req)).resolves.toMatchObject({ files: ["stills/t_1.jpg"] });
    expect(readdirSync(path.join(film(), "stills"))).toEqual(["t_1.jpg"]);
  });
  describe("the check page of an object or a place", () => {
    const page = () => path.join(root, "videos", ID, "object-page");
    const at = { videoId: ID, page: "object" } as const;
    const times = Array.from({ length: 27 }, (_, i) => i);
    const still = (dir: string, t: number) => { mkdirSync(path.join(dir, "stills"), { recursive: true }); writeFileSync(path.join(dir, "stills", `t_${t}.jpg`), "j"); };
    const boxed = () => containers((r) => { for (const t of (r.film!.job as { times: number[] }).times) still(r.outDir, t); return 0; });
    const chip = (over: Partial<Helper> = {}) => helper({ health: async () => ({ gpu: "gpu", renderer: "Apple M4", missing: [], pages: true }), ...over });
    beforeEach(() => mkdirSync(page()));
    it("is drawn by the helper in one job, with every fault it printed", async () => {
      const c = boxed(), asked: unknown[] = [];
      const h = chip({ run: async (req, on) => {
        asked.push(req);
        on({ t: "line", s: "[page] OBJECT wheel: rim does not touch ground" });
        on({ t: "line", s: "[page] PLACE yard (view camera): too dark" });
        for (const t of times) { still(page(), t); on({ t: "line", s: `t_${t}.jpg 9ms` }); on({ t: "line", s: "noise" }); }
        return { code: 0, timedOut: false };
      } });
      const got = await make(h, c.runner).drawPage(ctx(), page(), times, "720x1280", at);
      expect(asked).toEqual([{ videoId: ID, size: "720x1280", page: "object", job: { kind: "stills", times } }]);
      expect(got.files).toEqual(times.map((t) => path.join(page(), "stills", `t_${t}.jpg`)));
      expect(got.lines).toEqual(expect.arrayContaining(["[page] OBJECT wheel: rim does not touch ground", "[page] PLACE yard (view camera): too dark"]));
      expect(c.seen).toHaveLength(0);
    });
    it("is drawn on the processor, 24 pictures a job, when the helper is older, busy with a film, or stops", async () => {
      const no = { gpu: "gpu", renderer: "A", missing: [] } as const;
      for (const h of [null, chip({ health: async () => ({ ...no, missing: [] }) }), chip({ health: async () => ({ ...no, missing: [], pages: false }) }), chip({ run: async () => { still(page(), 99); throw new Error("socket hang up"); } })]) {
        const c = boxed();
        const got = await make(h, c.runner).drawPage(ctx(), page(), times, "720x1280", at);
        expect(c.seen.map((r) => (r.film!.job as { times: number[] }).times.length)).toEqual([24, 3]);
        expect(got.files).toEqual(times.map((t) => path.join(page(), "stills", `t_${t}.jpg`)));
      }
    });
    it("a page that fails on the helper is the answer: not drawn a second time", async () => {
      const c = boxed();
      await expect(make(chip({ run: async (_q, on) => { on({ t: "line", s: "ReferenceError: x" }); return { code: 1, timedOut: false }; } }), c.runner).drawPage(ctx(), page(), [0], "720x1280", at)).rejects.toThrow(/could not be drawn.*ReferenceError/);
      expect(c.seen).toHaveLength(0);
    });
  });
  it("helper settings: both or none", () => {
    expect(helperFromEnv({})).toBeNull();
    expect(helperFromEnv({ RENDER_HELPER_URL: "http://127.0.0.1:4300" })).toBeNull();
    expect(helperFromEnv({ RENDER_HELPER_URL: "http://127.0.0.1:4300", RENDER_HELPER_TOKEN: "t".repeat(32) })).not.toBeNull();
  });
});
