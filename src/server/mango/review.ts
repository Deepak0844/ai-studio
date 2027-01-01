import { z } from "zod";
import { checksItsLook, isCutaway3d, isOpen3d, type FilmStyle } from "@/server/core/film-form";
import { LADDER_LINE_WORDS, LADDER_OPENER_RUN, LINE_MAX_WORDS } from "./script-lines";
import { SHOT_RULES } from "./storyboard";

// The director check: a fresh AI that never saw the plan or the code looks at two pictures of every spoken line and says
// what a first-time viewer cannot see. Pure helpers only; steps.ts runs it.

/** What kind of fault a storyboard check found, as its prompt names them: two answers about one shot are matched by it. */
export const FAULT_KINDS = ["moment", "place", "object", "path", "anatomy", "follows", "state", "real", "learn", "cause", "order", "facts", "process"] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];
/** `was`: in a check of a fixed storyboard, the id of the earlier fault this one repeats (input/earlier.json). `where`: in the
 *  test pictures' check, what is drawn wrong: "shot", "object/NAME" or "place/NAME". */
export interface Finding { line: string; wrong: string; show: string; kind?: FaultKind; where?: string; /** The owner's note says to leave this as it is: told to them, never drawn again. */ keep?: true }

const round = (t: number): number => Math.round(t * 10) / 10;

export const lineTimes = (starts: Record<string, number>, durations: Record<string, number>): Array<{ id: string; t: number }> =>
  Object.entries(starts)
    .flatMap(([id, s]) => [0.5, 0.9].map((part) => ({ id, t: round(s + (durations[id] ?? 0) * part) })))
    .sort((a, b) => a.t - b.t);

const short = z.string().min(1).transform((v) => v.slice(0, 300));
// A kind the prompt does not name is left out, never a failed check: it only helps match two answers.
const kind = z.unknown().optional().transform((k): FaultKind | undefined => (FAULT_KINDS as readonly unknown[]).includes(k) ? (k as FaultKind) : undefined);
const where = z.unknown().optional().transform((w): string | undefined => (typeof w === "string" && w ? w.slice(0, 80) : undefined));
const keep = z.unknown().optional().transform((k) => k === true);
const finding = z.object({ line: short, wrong: short, show: short, kind, where, keep }).transform(({ kind: k, where: w, keep: kept, ...f }): Finding => ({ ...f, ...(k && { kind: k }), ...(w && { where: w }), ...(kept && { keep: true as const }) }));

/** The JSON of an answer: the whole answer, or one ```json block that holds it (the two forms 202 real check answers came
 *  in, 2026-12-22). Never taken out of other words or from among several blocks. */
function answerJson(text: string | null | undefined): unknown {
  const t = text?.trim();
  if (!t) return undefined;
  const block = /^```(?:json)?[ \t]*\n([\s\S]*?)\n?[ \t]*```$/.exec(t);
  const body = block ? (block[1] ?? "") : t;
  if (block && body.includes("```")) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/** Null when the answer is not a findings list: the film was then not checked. A list is never taken out of an object. */
/** An item that gives its thing as "name" (an object check copies the object's own "name") means the same as "line". */
const nameAsLine = (v: unknown): unknown =>
  Array.isArray(v) ? v.map((x) => (x && typeof x === "object" && !("line" in x) && typeof (x as { name?: unknown }).name === "string" ? (({ name, ...rest }) => ({ line: name, ...rest }))(x as { name: string }) : x)) : v;

/** The one ```json block of an answer that also has words round it. Only its faults are taken, never an empty list: "all is
 *  fine" must be the whole answer, but faults the check really named are not thrown away over an opening sentence. */
function wordedFaults(text: string | null | undefined): unknown {
  const parts = text?.split(/^```(?:json)?[ \t]*$/m) ?? [];
  if (parts.length !== 3) return undefined;
  const list = answerJson(parts[1]);
  return Array.isArray(list) && list.length ? list : undefined;
}

export function parseFindings(text: string | null | undefined): Finding[] | null {
  const read = z.array(finding).safeParse(nameAsLine(answerJson(text) ?? wordedFaults(text)));
  return read.success ? read.data.slice(0, 24) : null; // 12 cut off a weak drawing: sewing film 82ec39f1 had over 20 faults
}

/** A fault that only says the two stills of a line look alike, or that something never moves. Two stills cannot show motion, so a
 *  redraw cannot cure it and only costs another full drawing run. */
const MOTION_ONLY = /\b(?:same|identical) (?:height|position|in both)\b|\blooks? (?:almost |nearly )?(?:the same|identical)\b|\bnever (?:sinks|moves|rises|falls|shrinks|tips)\b/i;
/** How a check by a fresh AI went. Only "passed" and "found" are an answer: every other status means it was not checked. */
export type CheckStatus = "passed" | "found" | "failed" | "malformed" | "timed-out" | "skipped";
export interface CheckResult { status: CheckStatus; findings: Finding[]; message?: string }
export const answered = (c: CheckResult | undefined): c is CheckResult & { status: "passed" | "found" } => c?.status === "passed" || c?.status === "found";

/** A check's answer, or why there is none. The caller handles a usage limit and a refused start first (pause, stop).
 *  shortcut: the engines say a timeout only in words ("took too long"); give AiOutcome a field if that wording changes. */
export function checkResult(r: { ok: true; text?: string } | { ok: false; limit: boolean; message?: string }, max = 12): CheckResult {
  if (!r.ok) {
    const message = (r.message ?? (r.limit ? "the usage limit was reached" : "the check did not finish")).slice(0, 300);
    return { status: /took too long/i.test(message) ? "timed-out" : "failed", findings: [], message };
  }
  const findings = parseFindings(r.text);
  if (!findings) return { status: "malformed", findings: [], message: `the answer is not a list of faults: ${r.text?.trim() ? r.text.trim().slice(0, 200) : "it was empty"}` };
  return { status: findings.length ? "found" : "passed", findings: findings.slice(0, max) };
}

// One picture that looks like another shot's is a real fault of the stills, not a complaint about movement.
export const dropMotionOnly = (f: Finding[]): Finding[] => f.filter((x) => /\b(?:as|like|to) s\d\d\b/i.test(x.wrong) || !MOTION_ONLY.test(x.wrong));

/** True when a recheck found no fault gone: every open line was already open before the redraw. */
export const noProgress = (before: Finding[], after: Finding[]): boolean => {
  const lines = (f: Finding[]) => f.filter((x) => x.line !== "kit").map((x) => x.line); // a kit finding has its own free check and second try
  const was = new Set(lines(before));
  const now = lines(after);
  return was.size > 0 && now.every((l) => was.has(l)) && now.length >= was.size;
};

const RAW_MATERIAL = /new\s+THREE\.Mesh(?:Standard|Physical|Basic|Lambert|Phong|Toon)Material\s*\(/g;
const KIT_MATERIAL = /\bmat\.(?:steel|brushed|plastic|paint|chrome|rubber|wood|stone|glass|wet|emissive)\s*\(/g;
const withoutComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function stageOptions(text: string): string {
  const out: string[] = [];
  for (const m of text.matchAll(/\bstage\s*\(\s*\{/g)) {
    let i = m.index! + m[0].length;
    let depth = 1;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    if (depth === 0) out.push(text.slice(start, i - 1));
  }
  return out.join("\n");
}

/** An Anything in 3D page that builds most of its materials by hand instead of with the kit (./app/real.js). A free check
 *  on the page's own text, never a failed film: it becomes one finding for the redraw. */
export function kitBypass(sources: string[]): Finding | null {
  const text = sources.map(withoutComments).join("\n");
  const raw = text.match(RAW_MATERIAL)?.length ?? 0;
  const kit = text.match(KIT_MATERIAL)?.length ?? 0;
  const handMade = raw >= 6 && raw > kit * 2;
  // A flat colour behind the film with no floor is an empty void; the real sky (the default), a floor or a ready-made set are not.
  const options = stageOptions(text);
  const flat = /\bbg\s*:\s*["']#[0-9a-fA-F]{3,8}["']/.test(options) && !/\bfloor\s*:/.test(options) && !/\b(?:room|studio|outdoor)\s*\(/.test(text);
  if (!handMade && !flat) return null;
  return {
    line: "kit",
    wrong: [
      ...(handMade ? [`the page builds ${raw} materials by hand and uses the kit's mat.* ${kit} times, so the pictures look like flat toy shapes`] : []),
      ...(flat ? ["the page puts a flat colour behind every shot with no floor or setting, so the film looks plain and empty"] : []),
    ].join("; "),
    show: [
      ...(handMade ? ["make every material with mat.steel, mat.brushed, mat.plastic, mat.rubber, mat.wood, mat.stone, mat.glass, mat.wet or mat.emissive, and every shape with shapes.rbox, lathe, tube or extrude (from ./app/real.js), so surfaces are real and edges are rounded"] : []),
      ...(flat ? ["give every shot a real setting: the real sky behind (leave bg out of stage), a room or cabin around the subject, or a floor or ground it stands on, and vary the camera between shots"] : []),
    ].join("; "),
  };
}

export const findingsNotes = (f: Finding[]): string => f.map((x) => `- ${x.line}: ${x.wrong}. Show: ${x.show}`).join("\n");

/** The test pictures: the opening, the ending and up to four the AI picked, in story order (6 at most). */
export function lookTimes(picked: number[], lines: Array<{ t: number }>): number[] {
  const ends = lines.length ? [lines[0]!.t, lines.at(-1)!.t] : [];
  const own = [...new Set(picked)].filter((t) => !ends.includes(t)).slice(0, 6 - ends.length);
  return [...new Set([...ends, ...own])].sort((a, b) => a - b);
}

/** Faults an owner sent pictures back for (2026-12-19). The one who draws and the one who checks read the same list. */
export const SEEN_FAULTS = `- Things that fit or touch (a nozzle in a tank, a hand on a handle, a plug in a socket) show no gap: one is inside or against the other.
- A thing is framed whole enough that a stranger can name it, never only one plain part of it.
- A real object has its defining parts in true proportions; a smooth oval, box or ball standing for it is a fault.
- An action the line names (snap, split, pour, burn) is seen happening during that line: whole before, changed after.
- Liquid never looks like a flame or a loose blob.
- Open water (a river, a lake, the sea) reads as water from every side, from above too: one sheet with its own colour and ripples, never clear enough to pass for wet ground, with no dry strip, seam or ragged patch of the bed in it; only its cut face at the front may be clearer, to show what is in it. What lies on the bottom is seen through the water, tinted by it, with no ripple or ring round it, never as if it floats on top.
- Hands and people are never bare sticks or pegs.
- No shot has bare ground, an empty sky or a plain backdrop where the place should be.
- What a viewer could copy (hands, arms, posture, direction, where a thing is put) is shown the right way and plainly: a wrong or unclear way teaches it wrong.
- Two ways being compared do not look the same in still pictures.
- A label's line crosses a face.
- A part passes through another part, a wall, the ground or a person.`;

/** The look faults only the styles that check their look (up to 3 rounds) are held to; drawer and checker both read them. */
export const LOOK_FAULTS = `- A part floats, hangs from its wires, or is not fixed to anything.
- A part of something bigger (a vehicle's wheel or pedal part, a house's pipe, a machine's gear) is not where it sits in that thing, held by what holds it there in life: it stands alone in a street or room it does not belong to, or a bare pole, rod or plate the real thing does not have holds it up. A close or cut-open view may show only a little of the thing round it, enough to tell where it is. A thing shown on its own on purpose (a card, a part lifted out to be named, a cut-through on a plain place) is not this fault.
- A part that is round in life (a piston, a shaft, a pin, a hose, a bore) is flat or boxy.
- Arrows of a flow or of pressure are fatter than the pipe they run in, or could be taken for parts.
- A part is the wrong length or size against the rest.
- The thing being explained is too small to read on a phone.
- Something that matters is cropped by the frame or hidden behind another part.
- A label covers the thing, covers another label, or sits where captions go.
- The place does not fit the topic, such as a table for a thing that is not used on a table.
- A one-of-a-kind named thing (a landmark, a known model) does not have the real one's outline, top, ends and main colours.
- Something that goes on past the picture in life (a tower, a wall, a road, hills, a city, water, the ground) ends inside it: a flat cut top, a hard edge, a step in what is behind.
- A crack, break or tear is a black or zigzag shape laid on the surface, a line too thin to read on a phone, or has loose spikes round it: it is one real gap with thick broken edges that a viewer sees into.
- A part is the wrong way up, or open where the real one is closed (a cap that flares outward, a solid with a hollow end).
- The same thing has another shape, colour or material in another shot or object (an old copy of it, a piece of it beside a close view).
- A person the shot is about is too small to read, or their head or feet are cut off or hidden, unless the shot is close on a hand or a foot.`;

/** Cutaway 3D is flat bright paint by choice, so the real-material check would fail every picture. */
const CUTAWAY_LOOK_CHECK = "This film is smooth, plain colours on purpose; that is not a fault. Call it a fault when a line's pictures show: something that takes more than one second to read; a tilted or cluttered picture; a brand logo or name; or no setting behind the subject.";

/** What a real-look film is held to as well: a picture breaking any of these is a fault, as if the thing were not shown. */
const REAL_LOOK_CHECK = "This film must show real detail in bright, clean light, never a toy of plain boxes. Also call it a fault when a line's pictures show: something that takes more than one second to read; a plain flat-colour box or sphere where a real material belongs; a one-colour blob or a close cartoon face for a person; no single bright standout; a dark block or large shape in the upper half, where the captions go; a visible brand logo or name on anything; a tilted or cluttered picture; or an animal, plant or organ built from spheres; or a flat plain colour backdrop with no setting (no room, cabin, ground or sky) in any picture.";

export const reviewPrompt = (topic: string, style?: FilmStyle): string => `Read ref/review/lines.txt and every picture ref/review/sheet-*.jpg. Write no file.
You are seeing a short explainer for the first time, on a phone. Topic: ${topic}
Each spoken line has two pictures side by side: its middle and near its end. A fault counts only if neither picture shows the thing. Pictures run left to right, top to bottom, in the order of lines.txt.
A line that compares with something from home is right when its pictures show that everyday thing, away from the main place.
For each line: is the thing being spoken about visible? Would you understand it? Does anything in the picture contradict the story?
Also: is the problem shown, and does the ending show it solved?
Look at the widest pictures. Could people already solve the problem without the thing being explained? If so, say what in the picture lets them.
Do the first line's pictures show both the thing and the problem it solves, not only one of them?
Does each label pointer end on the thing its words name, not in empty space or across it?
Is each change in the object (colour, state) explained by a label or the line?
Does each action read as what the line says it is (a hit, a block, a clap)?
Is the thing the first line asks about clearly marked and easy to find in the first picture?
Can you tell the things apart by colour, and see where whatever moves or changes goes and what it does to what it reaches?
When a line claims an effect, a safeguard or a failure, is it visibly shown happening?
When something goes wrong for a person in the picture, do they react to it, or sit calmly?
After the last line, could you say in one sentence what the film was for?
Could you read every label at phone size without it covering a caption?
Only two stills show each line, so never report that motion or a change over time cannot be seen between them. Report it only when the thing itself is missing or wrong in both.
If input/notes.md exists, the owner asked for those changes: report every one the pictures do not show as done, under the line it concerns.
Report only clear faults, never taste.${isOpen3d(style) ? `\n${isCutaway3d(style) ? CUTAWAY_LOOK_CHECK : REAL_LOOK_CHECK}\nEach of these is a fault too:\n${SEEN_FAULTS}${checksItsLook(style) ? `\n${LOOK_FAULTS}` : ""}` : ""}
Answer with JSON only: [{"line":"n03","wrong":"...","show":"..."}], or [] if none.`;

/** A fresh AI that reads the script before the owner does. The writer grades its own work kindly, so it is not asked. */
/** The script check's items that differ by shape. The ones here are for an explainer: a question held open to the end. */
const HOOK_ITEMS = {
  1: `1. The opening: after hearing only it, is there something you need to know? If it tells you how or why, or you could swipe without missing anything, replace it. A bare question with no moment before it (something the viewer has done or seen, said as it happens) gets that moment. The opening asks one question only: of two, keep the one that takes longer to answer.`,
  2: `2. The hook's question: find the FIRST line after which a viewer knows the answer. A later line repeating it does not make it late. If that first line is in the first half, rewrite it so it answers only part and opens the next question. Is the question answered at the end, in the hook's own words? At every line, would a viewer know which question the film is on? A stretch that answers a question nobody asked is cut.`,
  5: `5. The ending: it answers the hook, then gives something the viewer can do or a twist. A quiz question, a recap or a call to follow is replaced, and a line that only says the answer again is cut. A closing fact or number the film never built up to is cut. If the brief asks for a Series tease, the last line is that tease; if not, there is none.`,
  10: `10. If more than about a third of lines start with But or So, vary the links (a question, 'now', 'the same way').`,
};
/** A ladder is held by a thing that fails and gets fixed, not by a question (input/turns.json says which line does what). */
const LADDER_ITEMS = {
  1: `1. The opening. Many viewers swipe away in the first 3 seconds. First judge its strength: would a stranger who hears only line 1 want to know why or what happens next? Where they already know or expect what it says, report it and write a stronger one. Where input/turns.json has "puzzle": true, line 1 is two true things about the real object that seem not to fit, with no answer given: keep it a puzzle, check both are true, and check line 2 stays on that same trouble in that same picture and says what it costs; a line 2 that jumps to a later injury, or rewinds to a different failure, is rewritten. The chain's first failure comes by line 3. Do not turn line 1 into a lived failure, and do not judge line 2 as a promise. The rest of this item's rules for line 1 do not apply. Otherwise, unless the brief gives an Opening hook, line 1 must say something going wrong: read line 1 alone and name what fails, breaks, stops or goes badly in it. If you cannot, report it and write the line with the trouble in it, whatever input/turns.json claims. Where input/turns.json has a "want", line 2 promises that thing and is judged so: would most people wish for it in their own life or home (not the machine's name, not a fact to admire), is it true that what line 2 says to do gives it, if only for a while, and does line 3 take it away, by about second 9? Where not, report it and write one that does. Is line 1 a moment the viewer has lived (something they do with the real thing), with the failure happening to "you" or to the thing you use, in at most 11 words (Tamil 8)? A first line that only describes, defines or builds the thing calmly, or only says that a home thing now is the machine, is replaced by the failure, one the real thing really has; what it is made of may follow in one short line. Where input/turns.json has a "start", line 1 keeps that home thing and says what goes wrong with it; report it too when the home thing does not really work the way the machine does. An opening that already says how the real thing solves it is replaced. A question is allowed, not needed. An Opening hook given in the brief stays as it is. Where it is a disaster or puzzle, line 2 stays on that same trouble in that same picture; where it is neither and does not say the first failure, that comes straight after it. By the third line the viewer knows why anyone would want the finished thing; where they do not, add it to one of those lines in a few true words. Line 1's headline is about that same trouble, never the fix or the answer. A line 1 that sounds as if the real, named thing broke, when it never did, has "you" build or try it instead.`,
  2: `2. The chain, turn by turn. The problem line is an event a viewer can watch happen: a judgement, a missing feature or a bare question is rewritten as what visibly goes wrong. It can happen yet: it uses only what the lines before have built; where it cannot, rewrite the lines so the order is true. It grows from what the last fix left weak, or from the same job one step further, and the line says that link: a problem that arrives as a new item from a list is linked, or its turn is cut. Never the same failure twice: the second is replaced by what else really goes wrong, or cut. Between second 5 and second 20 something new goes wrong twice. The fix line is something "you" do, said as an action the picture can show, and it is what the real thing has. The last fix is a part the real thing has: advice to sit, wear or hold it differently is replaced by that part. The line that says the thing is built does not add that advice either. After the fix, one to three short lines show how it works, in the order it happens; where the viewer could not explain it to a friend, write the missing step. A part's name comes after it is seen working, and may be its own tiny line; a line that states a side fact is cut. If the opening asks a question, a later line answers it in the question's own words.`,
  5: `5. The ending. Where input/turns.json has a "start", the last line says what the home thing has become, and needs no join to line 1. Otherwise it turns the first picture round (what failed at the start now holds), and then the last line runs straight into line 1 when the film plays again. That line stops on a joining word ("when...", "because if..."), and the answer is said before it: read it aloud with line 1 as one grammatical sentence, rewrite it if the two do not make one, and never report it as unfinished. A quiz question, a recap of the parts or a call to follow is replaced. A closing fact or number the film never built up to is cut. If the brief asks for a Series tease, the last line is that tease; if not, there is none. The line that says the real thing is now built comes with the last fix or after it, never before a later problem: if it comes before one, whatever input/turns.json claims, report it, write that line without that claim, and say it in the last fix's line or a later one.`,
  10: `10. Lines run on from each other as one person would say them: a row of clipped facts is joined into whole sentences (at most ${LADDER_LINE_WORDS.en} words a line in English, ${LADDER_LINE_WORDS.ta} in Tamil). If more than ${LADDER_OPENER_RUN} lines in a row start with But or So, start one of them another way.`,
};
/** An algorithm film is held by one job on one real thing; its counts come from code that ran (input/run.md). */
const ALGO_ITEMS = {
  1: `1. The opening: does line 1 already show the job on the real thing going wrong at this moment, for somebody, and what it costs, in at most ${LINE_MAX_WORDS.en} words (${LINE_MAX_WORDS.ta} in Tamil)? A first line that greets, defines, asks a question, names the algorithm, speaks of code, or only says that the job is slow, hard or tiring is replaced by that moment. An Opening hook given in the brief stays as it is.`,
  2: `2. The trick, step by step. Could a viewer who has never written code say after each line what was looked at, what that told, and what is now ruled out or settled? The one fact about the thing that makes the trick possible is said before the first step that uses it. A term of programming said before the viewer has seen what it means is taken out or put later. The parts of the thing obey the rules in input/algo.json by themselves: a rule that has to be explained is a fault. A line that speaks of a result no line before it has made (a group, a size, a place) gets the missing step in the line before. The lines about the slow way are few: the trick is about half of the film.`,
  5: `5. The ending: the code gets one line and is never the end. After it comes one true fact about how it grows, back on the real thing, and the job done. A quiz question, a recap or a call to follow is replaced.`,
  10: HOOK_ITEMS[10],
};
const scriptReview = (kind: "explain" | "ladder" | "algorithm"): string => {
  const ladder = kind === "ladder", algo = kind === "algorithm";
  const items = ladder ? LADDER_ITEMS : algo ? ALGO_ITEMS : HOOK_ITEMS;
  return `Read input/brief.md, input/lines.json, ${ladder ? "input/turns.json, " : algo ? "input/algo.json, input/run.md (what really happened when the app ran the film's code), " : ""}input/treatment.md and input/facts.md. Write no file.
You edit scripts for YouTube Shorts and Instagram Reels. Someone else wrote this one. The owner will approve it as it is, without fixing anything, so what you pass is what gets made. Read it as a person scrolling on a phone who did not ask for this video and hears each line once.
Check all of these:
${items[1]}
${items[2]}
3. Find the line where you would swipe away. Any line that could be deleted and the viewer would still follow everything is cut. Two weak lines become one. The line where the film's subject does its work (which part moves and what that does, the way it makes the effect the film is about) is the explanation, not an obvious detail: shorten it or merge it, never cut it. One exception, in a ladder film longer than 18 seconds: a comparison with something from home that lets the viewer work out the next fix is the explanation, so it stays even if the fix would be understood as a statement, and so do the lines that walk through how a fix works and the tiny line that names the part after it has done its job. Cut or replace a comparison only when it is untrue of the part, or explains nothing.
${ladder ? "4. Length: cut filler. A ladder longer than 18 seconds fills the length in the brief with real problems and how each fix works; never pad, and never cut a needed how-it-works line just to shorten. A script over the longest length is still cut." : "4. Length is a ceiling: cut what nobody would ask; never add or stretch a line to fill time."}
${items[5]}
6. A line that lists again what was already said (a recap) is cut.
7. The listener lives in India, learned English at school and hears each line once. Any word that listener may not know (shove, yank, tug, jam, slam), any sentence out of normal order ("down goes the piston"), and any line with words left out to sound clever is said in the plainest words. A part's name stays, with what it is in easy words the first time.
8. The treatment: a number shown on screen that is not in facts.md is made up, so it goes; and an end card that ticks, lights or reveals one answer to a question meant for the comments answers it for the viewer, so both choices stay equal. Report these with the line they are shown under.
9. Every spoken claim: is it true as said? A line that says never, always, only, nobody, "doesn't" or "isn't" about something that sometimes does (a chatbot "isn't looking anything up", when many can search the web), or says more than facts.md supports (including anything facts.md lists under Gaps as having no source), gets corrected to what is true, in a line just as short and as strong. facts.md can be too narrow itself: where you know a fix or a rule it states often does not hold in real homes and devices, say "tries to" or "usually", and what happens when it does not, adding no number, name or event. A line that answers the hook with only one of the things it depends on is made to name them. "All", "every", "highest" or "most" where it holds for only some is false too, and so is a line a later line contradicts ("all the vapours rush out", then heavy oil stays below). A step only part of the material goes through is not told as what happens to all of it. A figure true for one country or maker says whose, or is cut. Line 1 is checked too: a hook does not excuse a false claim.
${items[10]}
11. A line that brings a problem says what goes wrong for the person or the thing they use, not only what happens inside ("thick oil is left" needs "no bike can burn it").
Rules for your replacements: ${algo ? "every count of the run stays in digits exactly as input/run.md has it, and the line that says it is not cut without a new line that says it; for the rest " : ""}use only what facts.md supports and invent no fact, number or event. Keep the topic, the person, the place and the language. Where the owner's notes in the brief ask for something, the notes win. Do not rewrite a line that already works: a good script gets an empty list.
Answer with JSON only, at most 8 items, the most important first: [{"line":"n02","wrong":"why a viewer leaves or is misled","show":"the replacement line in full, or: cut, or for the treatment what to draw instead"}], or [] if the script is ready.`;
};
export const scriptReviewPrompt = scriptReview("explain");
export const ladderReviewPrompt = scriptReview("ladder");
export const algoReviewPrompt = scriptReview("algorithm");

/** After the build: the owner approved six pictures; the finished page is drawn at the same moments and checked against them. */
export const keptLookPrompt = (topic: string): string => `Read ref/review/lines.txt and every picture ref/review/sheet-*.jpg. Write no file.
Topic: ${topic}
Each row holds two pictures of the same moment of a short explainer on a phone: LEFT is the one the owner approved, RIGHT is the finished film. Rows run top to bottom in the order of lines.txt.
Report a row only when the RIGHT picture lost something the owner approved on the LEFT: the setting (for example underwater on the seabed, a room, a shore) turned into a plain flat colour or different place; a thing missing, much smaller, cropped, or no longer the same kind of object; a label gone or pointing at the wrong thing; the thing the line speaks about harder to see. Report too a RIGHT picture where a part floats or passes through another part or a person. A RIGHT picture that is as good or better than the LEFT is fine, even if it is drawn differently.
Answer with JSON only: [{"line":"t1.5","wrong":"what the right picture lost","show":"what the left picture had, to bring back"}], or [] if none. Use the time in lines.txt as the line, with a t in front.`;

export const keptLookRedraw = (f: Finding[]): string => `The owner approved the test pictures. In the finished film these moments lost what they approved:
${findingsNotes(f)}
Bring back what each approved picture showed, in the film's drawing code, at those moments only. Everything else in the film stays as it is. Work in as few replies as you can: make all the fixes in one edit per file, then take a single still of only those moments to confirm.`;

export const redrawPrompt = (f: Finding[], again = false): string => `${again ? "These faults are still there after one fix: rebuild those shots another way, do not only nudge them.\n" : ""}A viewer who has not seen your plan looked at two pictures of every line and could not see these:
${findingsNotes(f)}
Fix every one in the drawing code. Work in as few replies as you can: read the files you need together, make all the fixes in one edit per file (several changes in one reply, never one edit per fault), then take a single still of only the flagged lines to confirm. Do not look at the whole film again. Keep the approved lines, the treatment's order and what already works.`;

export const motionRedraw = (f: Finding[]): string => `The app measured the movement of the shots and found these wrong:
${findingsNotes(f)}
Fix each in that shot's file under film/shots/ only, in its animate(u): make what moves, and what it changes, plainly seen; never change film/objects/. A text with too little time is shortened or taken out there; the narration stays as it is. Do not change film/look.js, the layout or the pose from u = 0.85 on. Look at close strips of only those shots, then stop.`;

/** Before anything is drawn: the storyboard read as a silent film. It judges, and its advice keeps, the very rules the
 *  storyboard was written to (SHOT_RULES), so the fix it asks for is never a fault of the next check. */
export const storyboardReviewPrompt = `Read input/lines.json, input/storyboard.json, input/refs.md and input/facts.md. Write no file.
Someone else planned the pictures of a short explainer video; the pictures will be drawn exactly as written. Imagine watching it on a phone with the sound off, then read the lines.
The storyboard was written to these picture rules:
${SHOT_RULES}
Report a shot when (the word before each is the fault's kind):
- moment: it holds several separate moments (a cut, a jump in time, a split screen, a before and after); movements that follow on without a break are one continuous action, never this fault;
- place: it breaks the place rules above;
- object: a shot needs an object that is not listed, or an object lists a part that nothing really holds;
- path: a cause reaches its effect through something between them (air, water, a pull along a cable, heat through metal, a signal) and no shot shows that thing moving from one to the other (where the two sit apart, shots in turn, one place each);
- process: a process in "processes" passes through the wrong parts or in the wrong order, goes the wrong way, has the wrong driver, or cannot happen in real life;
- anatomy: an object lacks a working part that input/refs.md says the real thing has and a shot shows or its line names, or a part's "at" puts it where it is not on the real thing;
- follows: a move that something else causes in real life does not follow that move;
- state: a shot's state moves what its line does not say moves, or breaks the state rules above;
- real: it cannot be true in real life (a phone under water, a thing floating, a part with nothing holding it, two places that cannot both be there);
- learn: a silent viewer would not learn from it what its "learns" says, or its line speaks of a thing the picture does not show (the voice says a swing, the picture is a machine part): "show" either puts that thing in the picture or gives a line that says what the picture does show;
- cause: its line states a result and no shot shows the cause;
- order: it does not follow on from the shot before it, so the viewer would not know where they are.
A card shot is a 2D card that shows its items over the scene: several items on one card are not several moments. A part "on" "ground" stands on the floor or is fixed in the place (a wall, a frame, a vehicle): that is not a fault.
Then check every claim in input/refs.md of what moves, what is fixed, what flows where and why, against input/facts.md and what is known about the real thing. Report each wrong claim as {"line":"facts","kind":"facts","wrong":"what the note says","show":"what is true"}. A claim marked [unsure] that you cannot confirm is reported too, as kind facts, its wrong starting "unsure:".
These limits are fixed, so never ask to break them: one shot per line, at most 2 objects built, and people are the ready part "person", which is not listed.
Every "show" keeps the picture rules and these limits: never ask for two places in one picture, for a shot to start a move other than where the last shot left it, or for a movement the shot is there to teach to be frozen or taken out.
Report only clear faults, never taste.
Answer with JSON only, at most 12 items, the worst first: [{"line":"s02","kind":"place","wrong":"what is wrong","show":"what to show instead"}], or [] if it works.`;

/** Added to the storyboard check when the owner sent the script back (2D films too). */
export const BOARD_NOTE_CHECK = `
Read input/notes.md too: the owner sent the script back with it, and it wins over the rules above. Report what it asks for that the storyboard does not show. Where a line and its shot differ, never report, or ask in "show" to change, the words the note gives for that line: ask for the picture.`;

/** A second reader of a ladder script, given the spoken lines and nothing else: the editor above reads the plan too, so it
 *  understands jumps a viewer cannot (the train script of film 3d0c2ea4 passed it). */
export const coldListenerPrompt = `Read input/heard.json: the lines of a short video, in the order they are heard. You have nothing else, on purpose. Write no file.
You live in India, learned English at school, know nothing about the topic, and hear each line once on a phone, with no going back. Read one line at a time, using only what the lines before have told you. Judge line 1 first, as someone whose thumb is ready to swipe: report it, before anything else, where you have seen or guessed what it says many times in your own life, or nothing in it makes you need to know why or what happens next. Report a line where:
- you cannot picture what happens, or cannot see how a fix solves the problem just before it;
- it sounds like a new topic: a comparison or a new thing arrives with no words that tie it to the line before;
- something happens that cannot happen yet, or that goes against an earlier line;
- it is the third line and you still do not know why anyone would want the thing, unless line 1 is two true things that seem not to fit and line 2 has only just said what that trouble costs;
- it is the last line and it sounds cut off or means nothing. It may stop on a joining word to run into line 1 when the video plays again: read the two together before you judge: say the last line and line 1 as one sentence, and report the last line where that sentence is not true or not sensible (line 1 says something going wrong, so a last line that says it no longer goes wrong cannot run into it).
Answer with JSON only, at most 4 items, the worst first: [{"line":"n02","wrong":"what you did not follow","show":"what you needed to hear there, adding no fact"}], or [] if you followed every line.`;

/** Added to the storyboard check of a ladder film. Its faults go under kinds the check already has. */
export const LADDER_CHECK = `
This film is a ladder of problems and fixes. Read input/turns.json too: in each turn "line" is the line where something breaks, "fixLine" the line that puts it right and "nameLine" the line that only names the part (one not given: find it in the lines). Report also:
- cause: a break's shot where the real thing does not visibly get worse, a fix's shot where the viewer does not see it put right, either of them on a card, a first shot that stays calm (nothing is going wrong in it, or its startState is still whole and the shot first acts out the steps that lead to the failure; unless its line is a question or only sets the moment, or input/turns.json has "puzzle": true and the shot shows both halves of line 1; a home thing that only works and moves, with nothing yet going wrong, is calm too) or that leaves out a person who does what its line says or to whom it happens (the one sitting in the chair), a person in any shot who does nothing and to whom nothing happens, or a last shot that is a card and not the real thing working;
- order: where input/turns.json has no "start" and no "next", a last shot in another place or framing than the first; a fix's shot that does not start from the broken picture, or a later shot where what was fixed is broken again though no new problem says so.
A part swapped, or the moment played again, is not a fault of any kind when jump says why and the shot's startState and shows say what the viewer sees of it. A fixing part shown where it sits in life, away from the break, is no fault when a next shot comes back to the broken thing; nor is a name line's shot that adds only its label while the part keeps working. Answer in the same JSON form as above.`;

/** What is wrong with an object from any camera: the same words before the shots are made and with them. */
const OBJECT_FAULTS = `- a person who was not told its name could not name it from these pictures;
- a main part named in its "what" or "parts" is missing, the wrong shape, the wrong size against the others, or in the wrong place, or its shape or place does not match the real one in the photos;
- it is in pieces that are one thing in life, or a tube, pipe or wire of it ends in mid-air;
- a part floats, hangs loose, or passes through another (except a cover or glass deliberately sliding open past a rim, as its move lists);
- a part that is round in life (a piston, a shaft, a pin, a bore) is flat or boxy, or a piston does not slide along its own bore;
- a move does not go the way it would in real life, or is too small to see, or a part whose move follows another does not move with it;
- a part a shot names cannot be seen in that shot's picture;
- it builds what the shot's place gives (the body, walls, floor or frame round it): those are never part of an object;
- it is far less finished than the target picture: bare shapes (plain cylinders, balls and boxes with no detail), one flat colour, or all dull grey.`;
const OBJECT_SHEETS = `ref/review/object-NAME.jpg, where there are any, show each object the film built on its own, several views to a picture: front, side, three-quarter, then three frames (rest, half, done) of each of its moves; ref/review/object-NAME-close.jpg, where there is one, has one picture from the camera of each shot that names its parts, in that shot's end state, close on those parts. ref/review/photo-*.jpg, where there are any, are real photos of this film's things: compare the outline, the top and the ends, the main parts and their sizes, and for a one-of-a-kind named thing (a landmark, a known model) its main colours too; never realism, light or background.`;

/** One look at the new objects and the new place before any shot is made with them: in 7 films (2026-12-28) a tenth of the
 *  whole bill was objects found wrong only in the finished shots, and those shots were then drawn again too. */
export const sourcesReviewPrompt = `Read input/storyboard.json and every picture in ref/review/. Write no file.
The film's things were just built, and no shot is made with them yet: find what must be put right first. input/storyboard.json says what each one is.
${OBJECT_SHEETS} The bright yellow line and the grid are the app's own marks. Report an object ("where": "object/NAME") when:
${OBJECT_FAULTS}
ref/review/place-NAME.jpg, where there is one, is the film's new place from each of its cameras; the thin teal box outline is the app's own mark for where the subject will be. Report it ("where": "place/NAME") when a stranger could not name the place, when something that goes on past the picture in life (a wall, a road, water, the ground) ends inside it or shows a seam or a hole, when a thing in it floats, is the wrong size or far less finished than the target picture, or when what holds the subject is missing.
ref/review/target.jpg shows the finish wanted (other subjects). Report only clear faults a viewer on a phone would see, never taste, and never a camera, a label or the light.
Answer with JSON only, at most 8 items, the worst first: [{"line":"NAME","wrong":"what is wrong in the picture","show":"what it should show","where":"object/NAME"}], or [] if everything is right.`;

/** Added to the picture checks of a ladder film: a calm opening passed both when only the plan was asked (ropeway b58f8551). */
export const LADDER_OPENING_CHECK = `
This film opens on trouble. Report the first shot, s01, when its picture is calm: nothing in it is seen going wrong or about to, and whoever is in it sits or stands at ease (not when line 1 is a question, and not when the first shot shows two true things that seem not to fit: then the next shot shows the failure).`;

export const stillsReviewPrompt = `Read input/storyboard.json, ref/review/lines.txt, every picture ref/review/sheet-*.jpg and ref/review/target.jpg. Write no file.
ref/review/target.jpg shows the look wanted (other subjects). Report too a picture far behind it: a small subject in much empty space, bare shapes with no detail, a plain empty background.
A card shot (kind "card") is a 2D card over a blurred, darkened scene: judge only that its items are all there, readable and match the storyboard; the blurred scene and the lack of 3D things are intended.
Go through the shots one at a time, in order, and hold each against every rule below; do not stop at the first fault of a shot and do not skip a shot that looks fine at a glance. There is one still picture per shot: sheet-N.jpg is the shot on line N of lines.txt, which names each picture's shot. A SHOT line there is a fault measured from the page: report it under its shot. Motion is added later: never report that nothing moves or that an action has not happened yet.
${OBJECT_SHEETS} Report an object ("where": "object/NAME", "line" the first shot that shows it) when:
${OBJECT_FAULTS}
Report a shot when its picture does not show what the storyboard's "shows", "place" and "parts" say, when its place is not where its subject is in life (a machine's part with no machine round it), when a viewer could not name what they see, when flow arrows look like oversized/chunky cones, when coils/pipes are sloppy zig-zags or unseated, when the hero object uses an unrealistic default teal/green colour instead of its real-life colour, when a cutaway block sits over a large empty flat grey slab instead of edge-to-edge ground/strata, when a building or mount sits like a detached box with no foundation pad or slope transition, when an underwater/underground/atmospheric subject sits on a bare flat floor without real medium ambience (rippled seabed/soil, gradient water/sky backdrop, light rays, haze, or bubbles/particles), or for any of these:
${SEEN_FAULTS}
${LOOK_FAULTS}
If input/notes.md exists, the owner looked at these pictures and asked for changes after the storyboard was written. Where a note differs from input/storyboard.json, the note wins and the storyboard is out of date there: judge that shot by the note. Report what a note asks for that the picture does not show; never report, or ask for in "show", what a note took out or changed, even when the storyboard or a SHOT line has it. Report every other clear fault as well, in what the notes do not speak of too: it is put right now, so the owner need not send the pictures back for it. Only when a note names the very thing or shot of the fault as good, to be kept or to be left alone, add "keep":true to that item: it is told to the owner and not drawn again. A general "keep everything else" names nothing.
Report only clear faults, never taste.
Answer with JSON only, at most 24 items, the worst first: [{"line":"s02","wrong":"what is wrong in the picture","show":"what it should show","where":"shot"}], or [] if every picture is right. "line" is the shot id. "where" is what has to be drawn again to put it right, one only: "object/NAME" when an object of input/storyboard.json is itself drawn wrong and would be from any camera (a part missing, the wrong shape, bare, loose, the wrong colour); "place/NAME" when the storyboard's own new place ("place" beside "objects") is; "shot" for the rest (camera, size in the frame, what stands in front, labels, arrows, light, which way it is open). A shot with faults of two kinds gets an item for each; an object wrong in several shots gets one item, on the shot that shows it best.`;

export const stillsRedraw = (f: Finding[]): string => `A checker compared the stills with film/STORYBOARD.json and found these, by shot:
${findingsNotes(f)}
If input/notes.md exists, the owner asked for it after the storyboard was written: where it differs from the storyboard or from a fault above, the note wins. Never bring back what it took out or changed: leave that fault, and any SHOT line that asks for it.
Fix each one in that shot's file under film/shots/ only (film/look.js only for a fault of colour or light); never change film/objects/. Add no animate. Take stills of the fixed shots until these faults are gone and there is no SHOT line under them, then stop.`;
