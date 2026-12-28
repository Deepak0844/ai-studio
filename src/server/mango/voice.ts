import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { paceOf } from "./length-check";
import { tamilSpoken } from "./tamil-lines";
import { mapToScript } from "@/server/core/alignment";
import { KnownFailure } from "@/server/core/paid-call";
import type { StageContext } from "@/server/core/stage-handler";
import type { VideoLanguage } from "@/server/db/videos";
import type { Transcriber } from "@/server/providers/stt/voicestudio-stt";
import { safeJoin } from "@/server/storage/paths";
import type { StageDeps, VoiceChoice } from "@/worker/stages/deps";
import { checkLine } from "@/worker/stages/line-check";
import { speakLines } from "@/worker/stages/speak-lines";
import { trimmedWav } from "@/worker/stages/voice-audio";

// A film's narration. The AI writes film/lines.json; the app voices each line with the studio's voice, checks it by
// listening, and writes voice/<id>.wav, voice/dur.json (seconds) and voice/words.json (word times) into the film folder.

const lineSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,30}$/),
  text: z.string().trim().min(1).max(300),
  /** What is spoken when it differs from what is shown (numbers, hard names). */
  say: z.string().trim().min(1).max(300).optional(),
  /** How speech-to-text is expected to write it. */
  asr: z.string().trim().min(1).max(300).optional(),
  /** First line only: the words on screen from the first frame (see word-captions.ts). */
  headline: z.string().trim().min(1).max(32).optional(),
}).strict();
export type FilmLine = z.infer<typeof lineSchema>;
const linesSchema = z.array(lineSchema).min(1).max(60).refine((l) => new Set(l.map((x) => x.id)).size === l.length, "ids must be different");

export function parseLines(text: string): FilmLine[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new KnownFailure("lines.json is not valid JSON.");
  }
  const r = linesSchema.safeParse(raw);
  if (!r.success) throw new KnownFailure(`lines.json is not right: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "list"}: ${i.message}`).join("; ")}`.slice(0, 500));
  return r.data;
}

/** The same for a check that can have the file repaired: what is wrong is told, and lines that are only too long are still read,
 *  so that one repair hears of everything. */
export function readLines(text: string): { lines: FilmLine[] | null; problem?: string } {
  try {
    return { lines: parseLines(text) };
  } catch (e) {
    if (!(e instanceof KnownFailure)) throw e;
    const long = z.string().trim().min(1).max(5000);
    let raw: unknown = null;
    try { raw = JSON.parse(text); } catch { /* told by the problem */ }
    const r = z.array(lineSchema.extend({ text: long, say: long.optional() })).min(1).max(60).safeParse(raw);
    return { lines: r.success ? r.data : null, problem: e.message };
  }
}

/** Why these lines are not the ones the owner approved, or null. The listening hint (asr) may differ: it is never spoken. */
export function approvedProblem(lines: readonly FilmLine[], approved: readonly FilmLine[]): string | null {
  if (lines.length !== approved.length || lines.some((l, i) => l.id !== approved[i]!.id)) return "film/lines.json must keep the same lines in the same order as the owner approved.";
  const changed = lines.find((l, i) => l.text !== approved[i]!.text || l.say !== approved[i]!.say || l.headline !== approved[i]!.headline);
  return changed ? `Line ${changed.id} is not as the owner approved it. The approved text and spoken form cannot change; put them back.` : null;
}

export interface Voiced {
  durations: Record<string, number>;
  words: Record<string, Array<{ word: string; startS: number; endS: number }>>;
  warnings: string[];
  spentMicroUsd: number;
}

const FREE_TAKES = 3;

/**
 * For testing pictures only (MANGO_SKIP_VOICE=1): no voice server is called. Each line gets a quiet tone as long as its words
 * would take, so the drawing has times and the final check hears sound. The word times are spread evenly.
 */
export async function standInVoice(lines: FilmLine[], lang: VideoLanguage, filmDir: string, slowerPct = 0, ladder = false): Promise<Voiced> {
  const voiceDir = path.join(filmDir, "voice");
  await rm(voiceDir, { recursive: true, force: true });
  await mkdir(voiceDir, { recursive: true });
  const rate = 24_000;
  const durations: Voiced["durations"] = {};
  const words: Voiced["words"] = {};
  for (const line of lines) {
    const said = (line.say ?? line.text).split(/\s+/);
    const seconds = Math.round(Math.max(1, (said.length / paceOf(lang, ladder)) * (1 + slowerPct / 100)) * 1000) / 1000;
    const samples = Math.round(seconds * rate);
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + samples * 2, 4);
    wav.write("WAVEfmt ", 8);
    for (const [at, value] of [[16, 16], [24, rate], [28, rate * 2], [40, samples * 2]] as const) wav.writeUInt32LE(value, at);
    for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]] as const) wav.writeUInt16LE(value, at);
    wav.write("data", 36);
    for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 6500), 44 + i * 2);
    await writeFile(path.join(voiceDir, `${line.id}.wav`), wav);
    durations[line.id] = seconds;
    const shown = line.text.split(/\s+/);
    words[line.id] = shown.map((word, i) => ({ word, startS: (seconds * i) / shown.length, endS: (seconds * (i + 1)) / shown.length }));
  }
  await writeFile(path.join(voiceDir, "dur.json"), JSON.stringify(durations, null, 1));
  await writeFile(path.join(voiceDir, "words.json"), JSON.stringify(words));
  // The word times above are spread evenly, not heard: the film page never times an action to them (app/board.js).
  await writeFile(path.join(voiceDir, "placeholder"), "");
  return { durations, words, warnings: [], spentMicroUsd: 0 };
}

export async function voiceFilm(
  ctx: StageContext,
  deps: StageDeps,
  a: { lines: FilmLine[]; lang: VideoLanguage; filmDir: string; choice: VoiceChoice; transcriber: Transcriber; slowerPct?: number; onLine?(index: number): void },
): Promise<Voiced> {
  if (!deps.mix) throw new KnownFailure("The voice step needs ffmpeg.");
  const mix = deps.mix;
  // The saved takes stay at normal pace; the film's own copies are slowed, before their lengths are measured for the drawing.
  const tempo = 100 / (100 + (a.slowerPct ?? 0));
  const slowed = (s: number) => Math.round((s / tempo) * 1000) / 1000;
  const spoken = a.lines.map((l) => l.say ?? l.text).map((t) => (a.lang === "ta" ? tamilSpoken(t) : t));
  const free = spoken.every((text) => a.choice.provider.quote({ text, lang: a.lang, voice: a.choice.voice, ...(a.choice.model && { model: a.choice.model }) }) === 0);
  const heard: Array<Voiced["words"][string]> = [];
  const warned: Array<string | undefined> = [];
  const r = await speakLines(deps, ctx, a.lang, a.choice, spoken, {
    soft: (reason) => reason.startsWith("wrong words"), // a doubt about the words only: keep the last take and warn
    maxTakes: free ? FREE_TAKES : 1, // a paid voice is never bought twice by itself
    reject: async (file, i) => {
      a.onLine?.(i);
      const line = a.lines[i]!;
      const listen: Transcriber = { ...a.transcriber, transcribe: async (...args) => (heard[i] = await a.transcriber.transcribe(...args)) };
      return checkLine({ mix, ctx, file, expected: [...new Set([line.text, line.say, line.asr].filter((t): t is string => !!t))], lang: a.lang, transcriber: listen });
    },
  });

  const voiceDir = path.join(a.filmDir, "voice");
  await mkdir(voiceDir, { recursive: true });
  for (const x of r.soft) warned[x.index] = `${a.lines[x.index]!.id}: kept after every take failed its word check, listen to it: ${x.reason}`;
  const bad = new Map(r.bad.map((b) => [b.index, b.reason]));
  const good = a.lines.map((line, i) => ({ line, i })).filter((x) => !bad.has(x.i)); // rows come back in this order
  const keep = new Set(good.map((x) => `${x.line.id}.wav`));
  for (const f of await readdir(voiceDir)) if (!keep.has(f)) await rm(path.join(voiceDir, f), { recursive: true, force: true });
  const durations: Voiced["durations"] = {};
  const words: Voiced["words"] = {};
  for (const [n, { line, i }] of good.entries()) {
    const to = path.join(voiceDir, `${line.id}.wav`);
    await rm(to, { force: true });
    durations[line.id] = Math.round((await trimmedWav(mix, ctx, await safeJoin(deps.root, ...r.rows[n]!.filePath.split("/")), to, tempo)) * 1000) / 1000;
    const said = (heard[i] ?? []).map((w) => ({ ...w, word: w.word.trim() }));
    // Speech-to-text spells Tamil its own way (server as சர்வர்), and the drawing finds a word by its spelling: keep the script's.
    const own = a.lang === "ta" ? mapToScript(line.text.split(/\s+/u), said.map((w) => ({ ...w, p: 1 })), said.at(-1)?.endS ?? 0).words : [];
    words[line.id] = (own.length ? own : said).map((w) => ({ word: w.word, startS: slowed(w.startS), endS: slowed(w.endS) }));
  }
  await writeFile(path.join(voiceDir, "dur.json"), JSON.stringify(durations, null, 1));
  await writeFile(path.join(voiceDir, "words.json"), JSON.stringify(words));
  if (bad.size > 0) {
    const names = [...bad].map(([i, reason]) => `Line ${a.lines[i]!.id} failed its voice check: ${reason}`).join("; ");
    throw new KnownFailure(`${names}. The other lines are kept.`.slice(0, 900));
  }
  return { durations, words, warnings: warned.filter((w): w is string => !!w), spentMicroUsd: r.madeMicroUsd };
}
