import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standInVoice } from "@/server/mango/voice";
import { parseWav, wavSeconds } from "@/server/providers/voice/wav";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), "stand-in-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("the test tone that stands in for narration", () => {
  const lines = [{ id: "n01", text: "A ceiling fan turns because of a small motor." }, { id: "n02", text: "Look." }];

  it("writes an audible take per line, as long as the words would take, with word times", async () => {
    const v = await standInVoice(lines, "en", dir);
    expect(v.spentMicroUsd).toBe(0);
    expect(v.durations.n01).toBeGreaterThan(v.durations.n02!);
    expect(v.durations.n02).toBeGreaterThanOrEqual(1);
    const wav = parseWav(await readFile(path.join(dir, "voice", "n01.wav")));
    expect(wavSeconds(wav)).toBeCloseTo(v.durations.n01!, 2);
    expect(Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(wav.data.readInt16LE(i * 2))))).toBeGreaterThan(3000);
    expect(v.words.n01!.map((w) => w.word)).toEqual(lines[0]!.text.split(" "));
    expect(v.words.n01!.at(-1)!.endS).toBeCloseTo(v.durations.n01!, 2);
    expect(JSON.parse(await readFile(path.join(dir, "voice", "dur.json"), "utf8"))).toEqual(v.durations);
  });

  it("marks its word times as placeholders, so word timing is never judged on them", async () => {
    await standInVoice(lines, "en", dir);
    await expect(readFile(path.join(dir, "voice", "placeholder"), "utf8")).resolves.toBe("");
  });

  it("is longer for a slower voice", async () => {
    const [normal, slow] = [await standInVoice(lines, "en", dir), await standInVoice(lines, "en", dir, 20)];
    expect(slow.durations.n01).toBeCloseTo(normal.durations.n01! * 1.2, 1);
  });

  it("speaks a ladder at the pace its length was checked at, or a full script would fail the finished film's length", async () => {
    const [plain, ladder] = [await standInVoice(lines, "en", dir), await standInVoice(lines, "en", dir, 0, true)];
    expect(ladder.durations.n01).toBeCloseTo((plain.durations.n01! * 2.7) / 2.9, 2);
  });
});
