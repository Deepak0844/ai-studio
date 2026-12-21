import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import type { StageContext } from "@/server/core/stage-handler";
import { mangoRenderer } from "@/server/mango/renderer";
import { runRenderContainer } from "@/server/providers/renderer/run-container";

const ctx = { attemptDir: tmpdir(), signal: new AbortController().signal, claim: { stageRunId: "r1" }, log: () => undefined } as unknown as StageContext;

describe("a drawing container's output", () => {
  it("keeps the page's fault lines however many pictures are named after them", async () => {
    const said = ["[page] OBJECT wheel: lamp does not touch stand", "[page] SHOT s01: the focus is cut off", ...Array.from({ length: 24 }, (_, i) => `/out/stills/t_${i}.jpg 30ms`)];
    const { tail } = await runRenderContainer({
      sweepDelayMs: 0,
      runChild: async (spec) => {
        if (spec.args[0] === "run") for (const l of said) spec.onLine?.(l);
        return { code: 0, timedOut: false, aborted: false, truncated: false } as never;
      },
    }, ctx, { name: "n", args: ["run"], timeoutMs: 1000, maxOutputBytes: 1024 });
    expect(tail.join("\n")).toContain("OBJECT wheel: lamp does not touch stand");
    expect(tail.join("\n")).toContain("SHOT s01: the focus is cut off");
    expect(tail.at(-1)).toContain("t_23.jpg"); // an error message still ends with the newest lines
  });

  it("keeps SHOT and OBJECT fault lines on the GPU helper path even after 45 noisy lines", async () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "rfault-")));
    try {
      const videoId = "11111111-1111-4111-8111-111111111111";
      const filmDir = path.join(root, "videos", videoId, "mango");
      const stillsDir = path.join(filmDir, "stills");
      mkdirSync(filmDir, { recursive: true });
      const renderer = mangoRenderer({
        root,
        runner: { run: async () => { throw new Error("should not call container"); } } as never,
        helper: {
          health: async () => ({ missing: [], gpu: "gpu" }),
          run: async (_req: unknown, on: (e: { t: "line"; s: string }) => void) => {
            on({ t: "line", s: "SHOT s01: the focus is cut off" });
            on({ t: "line", s: "OBJECT wheel: rim floats" });
            for (let i = 0; i < 45; i++) on({ t: "line", s: `noise line ${i}` });
            mkdirSync(stillsDir, { recursive: true });
            for (const t of [0, 1, 2, 9, 10, 11]) writeFileSync(path.join(stillsDir, `t_${t}.jpg`), "x");
            return { code: 0, timedOut: false };
          },
        } as never,
      });
      const out = await renderer.run(ctx, { videoId, size: "720x1280", job: { kind: "stills", times: [0, 1, 2, 9, 10, 11] } });
      expect(out.lines.join("\n")).toContain("SHOT s01: the focus is cut off");
      expect(out.lines.join("\n")).toContain("OBJECT wheel: rim floats");
      expect(out.files).toEqual(["stills/t_0.jpg", "stills/t_1.jpg", "stills/t_2.jpg", "stills/t_9.jpg", "stills/t_10.jpg", "stills/t_11.jpg"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
