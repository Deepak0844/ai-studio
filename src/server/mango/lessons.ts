import { randomUUID } from "node:crypto";
import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { openRegular } from "@/server/storage/regular-file";
import { OBJECT_NAME } from "./model-file";

// Cross-film Lessons Memory: short, generic, topic-agnostic visual & engineering rules stored as data in
// `<root>/lessons/<style>.json`. Never modifies source code, Docker flags, auth, or billing.

export const MAX_LESSONS = 20;
// The AI is asked for 240 and often writes 300. One rule over the limit used to throw the whole answer away, on 8 of 9 send-backs.
const MAX_RULE_LEN = 500;

const lessonSchema = z.object({
  id: z.string().min(1).max(60),
  rule: z.string().trim().min(5).max(MAX_RULE_LEN),
  source: z.enum(["send_back", "fault", "owner"]),
  seenCount: z.number().int().min(1).default(1),
  active: z.boolean().default(true),
  createdAt: z.string(),
});
export type Lesson = z.infer<typeof lessonSchema>;

const storeSchema = z.array(lessonSchema).max(MAX_LESSONS * 2);

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const safeStyle = (style: string): string => (OBJECT_NAME.test(style) ? style : "cutaway-3d");
const fileOf = (root: string, style: string): string => path.join(root, "lessons", `${safeStyle(style)}.json`);

const MAX_LESSONS_BYTES = 128 * 1024;

export async function loadLessons(root: string, style: string): Promise<Lesson[]> {
  const file = fileOf(root, style);
  const fh = await openRegular(file).catch(() => null);
  if (!fh) return [];
  try {
    if ((await fh.stat()).size > MAX_LESSONS_BYTES) return [];
    const parsed = storeSchema.safeParse(JSON.parse(await fh.readFile("utf8")));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  } finally {
    await fh.close();
  }
}

async function saveAll(root: string, style: string, list: Lesson[]): Promise<void> {
  const file = fileOf(root, style);
  await mkdir(path.dirname(file), { recursive: true });
  const existing = await lstat(file).catch(() => null);
  if (existing && !existing.isFile()) throw new Error("lessons file is not a regular file");
  const tmp = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(list.slice(-MAX_LESSONS), null, 2), "utf8");
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

/** Active lesson texts only, newest/capped at MAX_LESSONS. */
export async function activeLessonRules(root: string, style: string): Promise<string[]> {
  return (await loadLessons(root, style)).filter((l) => l.active).slice(-MAX_LESSONS).map((l) => l.rule);
}

/** Adds one generic lesson, deduplicating against existing rules (bumping seenCount instead of duplicating). */
export async function addLesson(root: string, style: string, input: { rule: string; source: Lesson["source"] }): Promise<Lesson[]> {
  const clean = input.rule.trim().slice(0, MAX_RULE_LEN);
  if (clean.length < 5) return loadLessons(root, style);
  const key = normalize(clean);
  const list = await loadLessons(root, style);
  const match = list.find((l) => normalize(l.rule) === key);
  if (match) {
    match.seenCount += 1;
    match.active = true;
  } else {
    list.push({ id: randomUUID().slice(0, 8), rule: clean, source: input.source, seenCount: 1, active: true, createdAt: new Date().toISOString() });
  }
  const kept = list.slice(-MAX_LESSONS);
  await saveAll(root, style, kept);
  return kept;
}

export async function setLessonActive(root: string, style: string, id: string, active: boolean): Promise<Lesson[]> {
  const list = await loadLessons(root, style);
  const item = list.find((l) => l.id === id);
  if (item) {
    item.active = active;
    await saveAll(root, style, list);
  }
  return list;
}

export async function deleteLesson(root: string, style: string, id: string): Promise<Lesson[]> {
  const list = (await loadLessons(root, style)).filter((l) => l.id !== id);
  await saveAll(root, style, list);
  return list;
}

/** Formats active rules as a short block for AI prompts; empty string when none exist. */
export const formatLessons = (rules: readonly string[]): string =>
  rules.length ? `\n\nLessons from earlier films (do not repeat these mistakes):\n${rules.slice(0, MAX_LESSONS).map((r) => `- ${r}`).join("\n")}` : "";

/** A page that failed on its own code (a missing script, an error in the page) as a fault the fix round can mend, or null for
 *  a failure outside the page (the browser, the machine), which a free run again may clear. Every such fault starts PAGE_FAULT. */
export const PAGE_FAULT = "the page could not load";
const pageFault = (message: string, fix: string): string | null =>
  /\[pageerror\]|\[page\] 404 /.test(message) ? `${PAGE_FAULT}, so nothing was drawn (${message.split("Last lines: ").at(-1)}): ${fix}` : null;
export const placePageFault = (name: string, message: string): string | null =>
  pageFault(message, `fix film/places/${name}.js so it loads; film/places/${name}.js runs as app/places/ready-${name}.js, beside ready-kit.js: the kit's own files are one folder up (../shape.js)`);
export const objectPageFault = (name: string, message: string): string | null => pageFault(message, `fix film/objects/${name}.js so it loads`);

/** Parses `SHOT s01: ...` or `MOTION s02: ...` measured lines written into review/lines.txt into Finding items. */
export function parseMeasuredFaults(linesText: string | null | undefined): Array<{ line: string; wrong: string; show: string }> {
  if (!linesText) return [];
  const out: Array<{ line: string; wrong: string; show: string }> = [];
  for (const raw of linesText.split("\n")) {
    const m = /^(?:SHOT|MOTION) (s\d{2}): (.+)$/.exec(raw.trim());
    if (m) out.push({ line: m[1]!, wrong: m[2]!.slice(0, 300), show: "Fix this measured fault so it disappears when re-rendered." });
  }
  return out;
}

/** The same for a script sent back: its lines are given, so "line 8" can be understood, and the lessons already kept, so none is kept twice. */
export const scriptLessonPrompt = (notes: string, lines: string, known: readonly string[]): string => `You improve the instructions of an app that writes the scripts of short explainer videos. The owner read this script and sent it back with these notes:
Notes: ${notes.slice(0, 1200)}
Script: ${lines.slice(0, 6000)}
${known.length ? `Already known, so never say these again in other words:\n${known.map((r) => `- ${r}`).join("\n")}\n` : ""}
Extract at most 2 SHORT (at most 240 characters each) rules about WRITING that would have prevented the same mistake in a script on any other topic.
- Good example: "When a line brings in a new part, say which part already there moves it or holds it."
- Bad example: "Say that the tube pulls the rubber sheet." (only this topic)
Never name this topic, a line number or words of this script. Skip a changed word with no reason behind it, a wish for this film only ("keep line 1"), and anything about pictures or the camera.
Answer with JSON only: ["rule 1", "rule 2"], or [] if nothing is generic.`;

/** Prompt for one tiny, non-retried call that turns owner feedback into generic reusable rules. */
export const extractLessonsPrompt = (notes: string, faults: readonly string[]): string => `You improve a 3D explainer video generator. Read the owner's send-back notes and the faults found on this film:
Notes: ${notes.slice(0, 1200)}
Faults: ${faults.slice(0, 10).join(" | ").slice(0, 1200)}

Extract at most 2 SHORT (at most 240 characters each), GENERIC, topic-agnostic visual or engineering rules that prevent the SAME class of mistake on FUTURE videos (about completely different topics).
- Good example: "Use 8 to 14 tight parallel runs on coils and radiators, and include a real fan shroud with pitched blades on airflow machines."
- Bad example: "Add a fan to the fridge." (too specific to one topic)
Skip one-off typos, taste, or wording edits.
Answer with JSON only: ["rule 1", "rule 2"], or [] if nothing is generic.`;

export function parseLessonRules(text: string | null | undefined): string[] {
  const from = text?.indexOf("[") ?? -1;
  if (!text || from < 0) return [];
  try {
    const raw: unknown = JSON.parse(text.slice(from, text.lastIndexOf("]") + 1));
    const rule = z.string().trim().min(5).max(MAX_RULE_LEN);
    return Array.isArray(raw) ? raw.flatMap((x) => rule.safeParse(x).data ?? []).slice(0, 2) : [];
  } catch {
    return [];
  }
}
