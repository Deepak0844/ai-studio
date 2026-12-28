import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StageContext } from "@/server/core/stage-handler";
import { runChild, type ChildSpec } from "@/server/render/child";
import { BudgetRefusedError, CancelRequestedError, LeaseLostError, NeedsDecisionError } from "@/server/core/paid-call";
import { checkLine } from "@/worker/stages/line-check";
import { assertFfprobeAvailable } from "../support/tools";

// The real ffmpeg measures the finished line; speech-to-text is a stand-in.
let dir: string;
const ff = (...a: string[]) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...a]);
const mix = { runChild: (s: ChildSpec) => runChild(s), audioRoot: "" };
const ctx = () => ({ attemptDir: dir, signal: new AbortController().signal, claim: { stageRunId: "line-check-test" } }) as unknown as StageContext;
const hears = (text: string) => ({ transcribe: async () => text.split(" ").map((word, i) => ({ word, startS: i, endS: i + 1 })) });
const check = (file: string, heard: string, lang: "en" | "ta" = "en") => checkLine({ mix, ctx: ctx(), file: path.join(dir, file), expected: ["You have built it."], lang, transcriber: hears(heard) });

beforeAll(() => {
  assertFfprobeAvailable();
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "line-check-")));
  ff("-f", "lavfi", "-i", "sine=f=220:d=2", "-ac", "1", "-ar", "24000", path.join(dir, "tone.wav"));
  ff("-f", "lavfi", "-i", "sine=f=220:d=0.6", "-ac", "1", "-ar", "24000", path.join(dir, "short.wav"));
  ff("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "2", path.join(dir, "silent.wav"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("checkLine", () => {
  it("a stop from the money gate is passed on as it is, not reworded as a hearing fault", async () => {
    for (const stop of [new BudgetRefusedError("k"), new CancelRequestedError("k"), new LeaseLostError("k"), new NeedsDecisionError("s", "k", 1)]) {
      const stopped = { transcribe: async () => Promise.reject(stop) };
      await expect(checkLine({ mix, ctx: ctx(), file: path.join(dir, "tone.wav"), expected: ["x"], lang: "en", transcriber: stopped })).rejects.toBe(stop);
    }
  });
  it("passes a line at normal level with the right words, long or under a second", async () => {
    expect(await check("tone.wav", "You have built it.")).toBeNull();
    expect(await check("short.wav", "You have built it.")).toBeNull();
  });
  it("fails silence on loudness and other words on words", async () => {
    expect(await check("silent.wav", "You have built it.")).toMatch(/quiet|loudness/);
    expect(await check("tone.wav", "I was waiting for the bus")).toMatch(/waiting for the bus/);
  });
  it("Tamil: another spelling of the line passes, skipped words and silence fail", async () => {
    const tamil = (file: string, heard: string) => checkLine({ mix, ctx: ctx(), file: path.join(dir, file), expected: ["நீங்க தேடுற name அதுக்கு முன்னாடி வருமா?"], lang: "ta", transcriber: hears(heard) });
    expect(await tamil("tone.wav", "நீங்க தேடுர நேம் அதுக்கு முன்னாடி வருமா")).toBeNull();
    expect(await tamil("tone.wav", "அதுக்கு முன்னாடி வருமா")).toMatch(/^wrong words/);
    expect(await tamil("silent.wav", "நீங்க தேடுற நேம் அதுக்கு முன்னாடி வருமா")).toMatch(/quiet|loudness/);
  });
  it("says so plainly when speech-to-text fails: it never passes unchecked", async () => {
    const down = { transcribe: async () => { throw new Error("VoiceStudio did not answer."); } };
    await expect(checkLine({ mix, ctx: ctx(), file: path.join(dir, "tone.wav"), expected: ["x"], lang: "en", transcriber: down })).rejects.toThrow("The voice could not be checked: VoiceStudio did not answer.");
  });
});
