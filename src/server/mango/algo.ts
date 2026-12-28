import { z } from "zod";
import type { Lang } from "@/server/core/lang";
import type { AlgoResult, AlgoRun } from "./algo-run";
import type { AlgoCounts } from "./content";
import { ANSWER_FROM } from "./ladder";
import { spokenSeconds } from "./length-check";
import { forLang, LINE_MAX_WORDS, lineProblems } from "./script-lines";
import type { FilmLine } from "./voice";

// The algorithm shape: a real thing acts out code that really ran (algo-run.ts). The AI writes film/ALGO.json beside lines.json, and
// the app holds every count, code line and part of the story against the run.

export const ALGO_FILE = "film/ALGO.json";
export const ALGO_CODE = "film/ALGO.py";
export const CODE_LINES = 8;
export const CODE_WIDTH = 34;
/** A step of the trick is seen to land in no less than this many seconds. */
export const STEP_SECONDS = 0.6;
const USUAL_WORDS = 8;
/** The 2D scenes the app can draw (engine-kit/algo/flat/flat.js). */
export const SCENES = ["lockers", "train", "pipes"] as const;

const text = z.string().trim().min(1).max(300);
const lineId = z.string().trim().min(1).max(40);
const way = z.enum(["fast", "plain"]);
const PARTS = ["hook", "slow", "clue", "trick", "race", "code", "size"] as const;
const filled = (_: string, v: unknown): unknown => (v === null || v === "" ? undefined : v);
/** Lines copied from inside a function, without the indentation they all share. */
function dedent(lines: string[]): string[] {
  const n = Math.min(...lines.map((l) => /^\s*/.exec(l)![0].length));
  return lines.map((l) => l.slice(n));
}
const algoSchema = z.object({
  /** The line each part of the story starts on. */
  parts: z.object({ hook: lineId, slow: lineId, clue: lineId, trick: lineId, race: lineId.optional(), code: lineId, size: lineId }).strict(),
  answer: lineId,
  /** The algorithm's name as the lines say it. An older film has none. */
  name: z.string().trim().min(1).max(60).optional(),
  /** An app-drawn film: the 2D scene its items stand in (algo-flat.ts). Absent: plain cards. */
  scene: z.enum(SCENES).optional(),
  /** An app-drawn film: the few words over the picture from each of these lines on. */
  heads: z.record(lineId, z.string().trim().min(1).max(32)).optional(),
  /** What the counter counts, in the film's language ("doors opened"). */
  unit: z.string().trim().min(1).max(24),
  /** Which rule of the algorithm each part of the object stands for. */
  rules: z.array(z.object({ part: text, stands: text }).strict()).min(1).max(8),
  /** Each count a line says: the whole of a way, or its first `upTo` steps. */
  counts: z.array(z.object({ line: lineId, way, upTo: z.number().int().min(1).optional() }).strict()).max(40),
  code: z.object({ lines: z.array(z.string().min(1).max(200)).min(1).max(40).transform(dedent), light: z.array(z.number().int().min(0)).min(1).max(12), note: z.string().trim().min(1).max(60) }).strict(),
}).strict();
export type Algo = z.infer<typeof algoSchema>;

export function parseAlgo(raw: string): { ok: true; value: Algo } | { ok: false; problem: string } {
  let json: unknown;
  try { json = JSON.parse(raw, filled); } catch { return { ok: false, problem: `${ALGO_FILE} is not valid JSON.` }; }
  const r = algoSchema.safeParse(json);
  const at = r.success ? null : r.error.issues[0];
  return r.success ? { ok: true, value: r.data } : { ok: false, problem: `${ALGO_FILE} is not {parts, answer, unit, rules, counts, code}: ${at?.path.join(".") || "it"}: ${at?.message ?? "bad form"}.` };
}

/** How many counted steps a way has taken after its first `upTo` steps (all of them without it). */
export const countAt = (run: AlgoRun, by: "fast" | "plain", upTo?: number): number => run[by].steps.slice(0, upTo).reduce((n, s) => n + s.count, 0);

/** What the owner sees on the plan card; null when the file or the run cannot be used. */
export function countsOf(raw: string | null, result: AlgoResult): AlgoCounts | null {
  const algo = raw === null ? null : parseAlgo(raw);
  if (!algo?.ok || !result.ok) return null;
  const { fast, plain, cases } = result.run;
  return { unit: algo.value.unit, race: !!algo.value.parts.race, fast: fast.count, plain: plain.count, fastAvg: cases.fastAvg, plainAvg: cases.plainAvg, n: cases.n };
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const numbersIn = (t: string): Array<{ said: string; value: number }> => (t.match(NUMBER) ?? []).map((m) => m.replace(/,+$/, "")).map((said) => ({ said, value: Number(said.replaceAll(",", "")) }));

/** The code a viewer is shown must be the code that ran: whole lines in a row, but for lines that only record a step. */
function codeProblems(shown: Algo["code"], code: string): string[] {
  const out: string[] = [], bare = (l: string) => l.replace(/\s+$/, "");
  const real = code.split("\n").map(bare).filter((l) => l.trim() && !/^\s*rec\(/.test(l) && !/^\s*#/.test(l));
  if (shown.lines.some((l) => /\brec\(/.test(l))) out.push(`${ALGO_FILE} code: leave out lines that call rec(...): they only record the steps for the picture.`);
  else {
    const want = JSON.stringify(dedent(shown.lines.map(bare)));
    const found = real.some((_, i) => i + shown.lines.length <= real.length && JSON.stringify(dedent(real.slice(i, i + shown.lines.length))) === want);
    if (!found) out.push(`${ALGO_FILE} code: its lines must be in ${ALGO_CODE} word for word, in a row and with the same indentation (only lines that call rec and comments may be left out).`);
  }
  if (shown.lines.length > CODE_LINES) out.push(`${ALGO_FILE} code has ${shown.lines.length} lines: show at most ${CODE_LINES}, the heart of the trick.`);
  const long = shown.lines.find((l) => bare(l).length > CODE_WIDTH);
  if (long) out.push(`${ALGO_FILE} code: "${bare(long)}" has ${bare(long).length} characters, and a line holds at most ${CODE_WIDTH}: use shorter names in ${ALGO_CODE}.`);
  if (shown.light.some((i) => i >= shown.lines.length)) out.push(`${ALGO_FILE} code: "light" names a line that is not shown; it lists the lines in the order they run, from 0.`);
  return out;
}

/** Empty list = the script agrees with the run. */
export function algoProblems(i: { algo: Algo; run: AlgoRun; code: string; lines: readonly FilmLine[]; facts: string; lang: Lang; ownHook?: boolean }): string[] {
  const { algo, run, lines } = i, out: string[] = [];
  const at = (id: string) => lines.findIndex((l) => l.id === id);

  if (run.cases.wrong.length) {
    const first = run.cases.wrong[0]!;
    out.push(`fast() and plain() in ${ALGO_CODE} give different answers on ${first < 0 ? "DATA, the film's own data" : `case ${first + 1} of CASES`}${run.cases.wrong.length > 1 ? ` and ${run.cases.wrong.length - 1} more` : ""}: one of them is wrong.`);
  }

  // The story, in order.
  let before: (typeof PARTS)[number] | null = null;
  for (const part of PARTS) {
    const id = algo.parts[part];
    if (id === undefined) continue;
    if (at(id) < 0) { out.push(`${ALGO_FILE} parts: "${part}" names the line ${id}, which is not in lines.json.`); continue; }
    if (part === "hook" && at(id) !== 0) out.push(`${ALGO_FILE} parts: the hook must be the first line, with the job already going wrong.`);
    if (before && at(id) <= at(algo.parts[before]!)) out.push(`${ALGO_FILE} parts: "${part}" must start after "${before}".`);
    before = part;
  }
  const answer = at(algo.answer);
  if (answer < 0) out.push(`${ALGO_FILE} answer: ${algo.answer} is not a line in lines.json.`);
  else if ((answer + 1) / lines.length < ANSWER_FROM) out.push(`The trick is finished on line "${algo.answer}", too early: the viewer can leave there. Finish it in the second half of the lines.`);
  else if (at(algo.parts.trick) >= 0) {
    // Steps with no time to be seen would later have its lines padded to make room (merge sort film 7ceee264: 112 steps).
    // A line over its limit counts as a usual one: that is what is left of it once it is put right.
    const most = forLang(LINE_MAX_WORDS, i.lang), trick = lines.slice(at(algo.parts.trick), answer + 1).map((l) => ({ id: l.id, words: (l.say ?? l.text).split(/\s+/) })).map((l) => ({ id: l.id, text: l.words.slice(0, l.words.length > most ? USUAL_WORDS : most).join(" ") }));
    const took = run.fast.steps.length, room = Math.floor(spokenSeconds(trick, i.lang) / STEP_SECONDS);
    if (took > room) out.push(`fast() takes ${took} steps, but the lines of the trick (${algo.parts.trick} to ${algo.answer}) have room for about ${room}, at ${STEP_SECONDS} s a step: use fewer items in START, DATA and CASES, and make one rec call of what the eye sees as one move. Take the new counts from run_algorithm, and never make a line longer to fit steps.`);
  }

  // An opening the owner chose stays as it is.
  if (!i.ownHook && lines[0]?.text.includes("?")) out.push(`Line ${lines[0].id} opens with a question: say what is going wrong on the real thing at this moment, and what it costs the viewer.`);
  if (algo.name) {
    const name = algo.name.toLowerCase(), said = lines.filter((l) => l.text.toLowerCase().includes(name)), early = said.filter((l) => at(l.id) <= answer);
    const shown = Object.entries(algo.heads ?? {}).filter(([id, words]) => at(id) <= answer && words.toLowerCase().includes(name));
    if (shown.length) out.push(`${ALGO_FILE} heads: ${shown.map(([id]) => id).join(" and ")} shows "${algo.name}" on screen before the trick is done: say what is going on with the thing instead.`);
    if (early.length) out.push(`Line ${early.map((l) => l.id).join(" and ")} says "${algo.name}" before the trick is done: name it once, after ${algo.answer}.`);
    else if (!said.length) out.push(`${ALGO_FILE} name is "${algo.name}", but no line says it: name the algorithm once, after ${algo.answer}, in these words.`);
  }

  if (algo.parts.race) {
    const [f, p] = [run.fast.count, run.plain.count], { fastAvg, plainAvg } = run.cases;
    if (f >= p) out.push(`There is a race, but the plain way needs ${p} and the fast way ${f} on this data: use data where the fast way wins as it usually does, or have no race.`);
    else if (fastAvg >= plainAvg) out.push(`There is a race, but on average over the cases the fast way does not win (${fastAvg} against ${plainAvg}): it would mislead, so have no race.`);
  }

  // Every number a line says comes from the run, the data or FACTS.md.
  const known = new Set([run.start.items.length, ...Object.values(run.start.value).map(Number), ...numbersIn(i.facts.replace(/https?:\/\/\S+/g, "")).map((n) => n.value)]);
  for (const c of algo.counts) if (c.upTo !== undefined && c.upTo > run[c.way].steps.length) out.push(`${ALGO_FILE} counts: line ${c.line} says upTo ${c.upTo}, but ${c.way}() takes ${run[c.way].steps.length} steps.`);
  for (const c of algo.counts) if (at(c.line) < 0) out.push(`${ALGO_FILE} counts: ${c.line} is not a line in lines.json.`);
  for (const l of lines) {
    const own = algo.counts.filter((c) => c.line === l.id).map((c) => countAt(run, c.way, c.upTo));
    const said = numbersIn(l.text), stray = said.filter((n) => !known.has(n.value) && !own.includes(n.value));
    const missing = own.filter((n) => !said.some((s) => s.value === n));
    if (missing.length && stray.length) out.push(`Line ${l.id} says ${stray.map((n) => n.said).join(" and ")}, but in the real run it was ${missing.join(" and ")}.`);
    else if (missing.length) out.push(`Line ${l.id} is listed in ${ALGO_FILE} counts but does not say its count in digits: ${missing.join(" and ")} ("say" may spell it out).`);
    else if (stray.length) out.push(`Line ${l.id} says ${stray.map((n) => n.said).join(" and ")}, which is not in the run, the data or FACTS.md: list it in ${ALGO_FILE} counts if the run gives it, add it to FACTS.md if it is a fact, or leave it out.`);
  }
  return [...out, ...codeProblems(algo.code, i.code), ...lineProblems(lines, i.lang)];
}

/** What the script writer is told of this shape: the story, the code that runs, and the two files. */
export const algoRules = (lang: Lang = "en"): string => {
  const words = forLang(LINE_MAX_WORDS, lang);
  return `This film is an ALGORITHM film: one real, everyday thing acts out an algorithm, step by step, and every step and count comes from code that the app really runs. The viewer may not know programming.
Pick the thing first. Its own nature must obey the algorithm's rules, so that no rule has to be explained: things that stand in order where the algorithm needs order, things joined one to the next where it follows links, ways that meet where it explores. It has enough separate items to need the trick, each large enough to read on a phone (at most 64). Somebody has a real job to do with it. In film/TREATMENT.md say which rule each part of the thing stands for, and what a viewer sees when an item is looked at, ruled out and found. An item that is ruled out leaves the picture.
The story, in this order, and nothing else:
1. hook: line 1, at most ${words} words. The job on the real thing is going wrong at this moment, and the line says what goes wrong and what it costs the viewer. Never a question, and never only that the job is slow, hard or tiring: "This can be slow, tiring work" shows nothing, "They are needed now, and they are all mixed up" does.
2. slow: the way anyone would try first, and how it hurts.
3. clue: the one fact about the thing that makes a trick possible.
4. trick: the fast way, one step after another on the same thing. About half of the film. Each step needs ${STEP_SECONDS} s to be seen, so a film of 45 s has room for about 35 steps of the fast way: choose the number of items for that, and never lengthen a line to fit more.
5. race: both ways on the same data, side by side. Only where a slow and a fast way really exist: many algorithms have none, and then the film has no race.
6. code: one line, spoken over the few lines of code that did it. Never the end of the film.
7. size: one true fact about how it grows, back on the real thing, and the job done.
Say no term of programming before the viewer has seen what it means; name the algorithm once, after the trick has worked.

film/ALGO.py is the algorithm, in plain Python with nothing imported from outside Python:
- START = {"items": [...], "value": {...}, "link": {...}, "at": {...}}: the name of every item as text, and how it stands before step 1. value: what is written on an item (a number or a short word). link: the item it points to, or None. at: the place it stands in. Leave out what the algorithm does not have.
- DATA: what both ways are given. CASES: a list of exactly 20 other inputs of the same kind and the same size as DATA, with the answer near the start, in the middle, near the end, and missing where that can be.
- def fast(data, rec) and def plain(data, rec) both return the answer. plain is the simple way that anyone can see is right. The app runs both on DATA and on every case, and refuses the film if they ever differ.
- At every step each way calls rec(look=[...], out=[...], done=[...], link={...}, value={...}, at={...}): the items it looks at now, those it rules out for good, those that are found or settled, and what changes. A step that is not one of the things counted takes count=0: so may the first step of fast, where the clue is seen in the data itself (look at a few items that show it). At most 400 steps, the same ones every time: no random numbers, no time, no set order.
- Never choose data that flatters the fast way: the app shows the owner this film's counts beside the average of the 20 cases.
Call run_algorithm as soon as film/ALGO.py is written, and again after every change to it. It gives the real steps and counts. Write no line that holds a count before you have them.

film/ALGO.json, beside lines.json:
{"parts":{"hook":"n01","slow":"n02","clue":"n04","trick":"n05","race":"n10","code":"n12","size":"n13"},"answer":"n09","name":"the algorithm's name","unit":"doors opened","rules":[{"part":"a part of the thing","stands":"the rule it stands for"}],"counts":[{"line":"n07","way":"fast","upTo":3},{"line":"n09","way":"fast"}],"code":{"lines":["while lo <= hi:","    mid = (lo + hi) // 2"],"light":[0,1],"note":"a few plain words"}}
- parts: the line each part starts on ("race" only if there is one). answer: the line where the trick is finished, in the second half of the lines.
- name: the algorithm's name, in the very words of the line that says it. No line up to "answer" says it.
- unit: what is counted, 1 to 3 words in the film's language: the counter on screen.
- counts: every count of the run that a line says: the whole of that way, or its first upTo steps. Such a line gives the count in digits in "text"; "say" may spell it out. Any other number in a line is a size of the data, a value in START, or stands in film/FACTS.md. Counts of the run need no line in FACTS.md.
- code: at most ${CODE_LINES} lines of at most ${CODE_WIDTH} characters, copied word for word from film/ALGO.py with their indentation, in a row, leaving out only the lines that call rec. light: those lines in the order they run, from 0. note: at most 60 characters, no code.

The script holds a viewer who has never written code:
- What holds the viewer is the job on the real thing: will it be done in time. Every line changes something on the thing or says why it works. No greeting, no definition, no "in this video".
- Speak to the viewer as the one doing it. Short spoken sentences, one idea each, 3 to 12 words and never over ${words}. Vary how lines start: "But" and "So" open at most a third of them.
- Each line starts from what the line before left on the thing. Never speak of a result (a group, a size, a place) that no line has made yet.
- In the trick say what the step tells you and what it rules out, never line numbers or variable names.
- No invented danger. Never ask to subscribe, like or follow, no quiz question, and end with the job done. Never add a line to fill time.`;
};

/** Said after any task that changes an algorithm film's script. */
export const ALGO_KEEP = `This film also has ${ALGO_CODE} (the code the app runs) and ${ALGO_FILE} (its parts, counts and shown code). Keep both in step with the lines: after any change to ${ALGO_CODE} call run_algorithm, and take every count from what it says, never from the old lines.`;
