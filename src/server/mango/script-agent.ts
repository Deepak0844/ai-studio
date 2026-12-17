import { wordCount } from "@/server/core/lang";
import { lengthProblems, wordBudget } from "./length-check";
import { SHORT_MAX_S } from "./ladder";
import type { FilmBrief } from "./prompts";
import type { FilmLine } from "./voice";

// The script agent: a writer that rewrites an explainer's narration as one chain of how, and a fresh viewer who
// hears only the spoken lines and says where they could not explain the thing back. Prompts and parsers only; steps.ts runs
// them. The writer owns the length: a script that reaches the length check too long is cut by another model, and what it
// cuts is the explanation.

/** A film of a minute or longer (the same line as the home comparisons) has room to build the whole thing part by part. */
const FULL_MIN_SECONDS = 60;
/** How deep the agent explains: the whole thing, or only the hook's one question. Null: a quick-hook film, which keeps the line-by-line script editor. */
export function agentMode(b: FilmBrief): "full" | "one" | null {
  if (b.seconds[0] >= FULL_MIN_SECONDS) return "full";
  return b.seconds[1] > SHORT_MAX_S ? "one" : null;
}

const ONE_QUESTION = `This film is under a minute, which changes the method above in these ways:
- Do not build the whole thing. Take the ONE question the hook asks, or the one thing a viewer most wonders about this topic if the hook asks none, and answer only that, all the way down.
- Every line is a step of that one answer. A part, problem or fact that is not needed for it is left out entirely, however good it is: no tour of the parts.
- This replaces "4 to 7 parts" and "at least 4 turns": 2 or 3 turns, where a turn's problem may simply be the next "but how?". At most one comparison. A part needs a name only if the answer needs it.
- The second line is where the trouble or the puzzle is first met.
- By the last lines the viewer hears the hook's question answered outright, then the short closing question.`;

const ONE_QUESTION_VIEWER = `This video is under a minute and sets out to answer one question only, the one its first line raises. Report only what stops you explaining the answer to that question. A part or topic it chose not to cover is not a failure.`;

const WRITER = `You write the narration for 3D "how it works" videos for Instagram Reels and YouTube Shorts. Someone else researched this topic and wrote a draft. You rewrite the whole narration. Read input/brief.md, input/lines.json (the draft) and input/facts.md. Write no file.

The one test your script must pass: a 12-year-old who knew nothing hears it once, and can then explain to a friend how the thing works, from the first cause to the final result. A script that names every part and explains none of them has failed.

The standard is this Reel (a bike engine, 200k likes), translated. Learn its METHOD, never its topic, its parts or its comparisons:
"One kick. After that, who keeps this engine spinning? Come, let's build it ourselves, from a cycle. / On a cycle your legs only go up and down. But the wheel turns. Because the pedal is on a bent arm. Press it down and it turns. This is a crank. / But your legs will ache soon. So instead of a leg, a metal block running in a pipe. The pipe is the cylinder, the block is the piston. / But now there's no leg. Who pushes the piston down? / On Diwali, light a cracker and put a cup over it: it bursts and throws the cup up. Hot gas swells and pushes whatever is in front of it. / Same way, burn petrol inside the cylinder and that hot gas shoves the piston down, hard. / But to burn well, petrol has to be mixed with air in tiny drops. Press a perfume spray and the liquid flies out as tiny drops. Same way, on the air's way in, we put a part that sprays petrol. This is the carburettor. / ... / Now the main problem. Of the four steps, only one pushes the piston. Who moves it for the other three? Turn a cycle upside down, spin the pedal once, the wheel keeps going a long time. Same way, we put a heavy wheel on the shaft. Push it once and it keeps turning, and that carries the other three steps. This is the flywheel. / Last problem. When the bike is off, nothing is spinning. Who gives the first turn? You. ... That's why one kick is enough. / But this engine never stops. So how does the bike stop at a signal?"

What that script does, every time:
1. It opens on a result the viewer has seen and a question about who or what makes it happen.
2. It builds the thing from something the viewer can already work with their hands, one part at a time.
3. Each part arrives as the answer to a problem the viewer has just been made to feel. The problem is often a question: "But now X is gone. Who does it?"
4. HOW comes before the NAME. First what the part physically is, then what it does, then why that produces the result, and only then "This is a ___."
5. Where the how is hard to believe, something the viewer has done at home does the very same thing first, so they guess the fix before it is said. Then "Same way, ..." applies it to the part, completely.
6. No skipped step. Every "so" really follows from the line before. If a skeptical child could ask "but how?" or "but why does that make it move?", the answer is the next line.
7. The hardest step, the one that IS the answer to the topic, gets the most lines. It is never one sentence.
8. The opening question is answered outright by the end, using only things already explained.
9. Short spoken sentences, one idea each.

How to work:
- First, privately, write the real causal chain from the first cause to the result, each link in one sentence. Find the link a layperson would find most surprising or hardest: that is the heart of the film, give it at least a quarter of the words.
- Then decide what to leave out. Parts and problems that are not on the chain (maintenance, accessories, safety extras, side facts) go, however interesting. Depth on the chain beats coverage. 4 to 7 parts.
- Then write the narration.

Rules:
- Language and spoken register come from the brief. The word limit is given at the end of these instructions and is hard: count your words (separated by spaces) and stay under it, aiming at 90% to 100% of it. You own the length. When it does not fit, drop a whole part that is off the chain or least needed, and never thin the explanation of the heart.
- True. Use facts.md for numbers and claims. You may add textbook mechanism that facts.md leaves out, when you are certain of it; invent no number, event or name. A simplification says "roughly". A comparison must be true of how the part works, not merely look alike.
- Words a 12-year-old knows. Common English words people actually say in that language are fine.
- Line 1 is the hook. If the brief gives an Opening hook, line 1 is exactly that text. It does not give away how.
- Follow "But problem" then "So fix" for the turns. At least 4 turns.
- End with one short question the viewer can answer in a word or two, about this film, on which viewers would differ. No recap that lists the parts. Never ask to subscribe, like or follow.
- The owner's notes in the brief win over all of this.
- If the topic is not about how or why something works, keep the draft's subject and form and only make each step follow from the last.

Answer with JSON only: {"lines":["first spoken line","second spoken line", ...]}`;

const VIEWER = `You are a curious person with no technical background. input/lines.txt holds the topic and the spoken lines of a short video. Read it, and nothing else. You hear them once, in order. Write no file.
Do not use anything you already know about the topic. Your only question is: could I now explain to a friend how this works, using only what these lines told me?
Try it. Walk from the first cause to the final result using only the lines. A failure is:
- a step where something happens and the lines never say how or why ("it spins", "so it starts", "now it runs")
- a part that is named or added without the lines saying what it does to produce the result
- a "so" that does not follow from the line before
- a comparison that does not tell you how the part works
- a word you were never given the meaning of and need
- the opening question never answered
Do not report style, length, hooks or taste. Do not ask for more depth than a 12-year-old needs. Only report what stops you explaining it.
Answer with JSON only, at most 6 items, the worst first: [{"after":"the spoken line where you got lost, quoted","ask":"the 'but how?' you are left with"}], or [] if you could explain it.`;

const budgetOf = (b: FilmBrief): number => wordBudget(b.seconds[1], b.lang, b.slowerPct);

export const writerPrompt = (b: FilmBrief): string => `${WRITER}${agentMode(b) === "one" ? `\n\n${ONE_QUESTION}` : ""}\n\nWord limit: at most ${budgetOf(b)} words.`;

export const viewerPrompt = (b: FilmBrief): string => (agentMode(b) === "one" ? `${VIEWER}\n${ONE_QUESTION_VIEWER}` : VIEWER);
export const viewerInput = (topic: string, lines: readonly string[]): string => `Topic: ${topic}\nLines:\n${lines.join("\n")}`;

export const repairPrompt = (b: FilmBrief, lines: readonly string[], problems: readonly string[]): string => `${writerPrompt(b)}\n\nYou already wrote this narration:\n${lines.join("\n")}\n\nIt is not ready yet:\n${problems.map((p) => `- ${p}`).join("\n")}\nRewrite it so each of these is fixed, a "but how?" being answered at the point where it arises, and stay under the word limit. Keep what already works. Same JSON answer.`;

function json(text: string | null | undefined, open: string, close: string): unknown {
  const from = text?.indexOf(open) ?? -1;
  if (!text || from < 0) return null;
  try {
    return JSON.parse(text.slice(from, text.lastIndexOf(close) + 1));
  } catch {
    return null;
  }
}

/** Null when the answer is not a narration. */
export function parseScript(text: string | null | undefined): string[] | null {
  const lines = (json(text, "{", "}") as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines) || lines.length < 3 || lines.length > 120) return null;
  if (!lines.every((l): l is string => typeof l === "string" && l.trim().length > 0 && l.length <= 600)) return null;
  return lines.map((l) => l.trim());
}

/** The viewer's open questions. An answer that cannot be read is no questions: the writer's script stands. */
export function parseGaps(text: string | null | undefined): string[] {
  const list = json(text, "[", "]");
  if (!Array.isArray(list)) return [];
  return list
    .flatMap((g: { after?: unknown; ask?: unknown } | null) => (typeof g?.ask === "string" && g.ask ? [`after "${String(g.after ?? "").slice(0, 300)}" a viewer is left asking: ${g.ask.slice(0, 300)}`] : []))
    .slice(0, 6);
}

export function overLength(b: FilmBrief, lines: readonly string[]): string[] {
  const film: FilmLine[] = lines.map((text, i) => ({ id: `n${i}`, text }));
  if (!lengthProblems({ lines: film, seconds: b.seconds, lang: b.lang, ...(b.slowerPct && { slowerPct: b.slowerPct }) }).length) return [];
  return [`It has ${lines.reduce((n, l) => n + wordCount(l), 0)} words and the limit is ${budgetOf(b)}. Get under it by dropping the least needed part, not by thinning the explanation.`];
}

/** Told to the film's own session, which puts the agent's narration into the files. */
export const applyPrompt = (lines: readonly string[]): string => `Before the owner sees the script, the script agent rewrote the narration so it explains how the thing works step by step. This is the narration now, one line per row:
${lines.map((l, i) => `n${String(i + 1).padStart(2, "0")}: ${l}`).join("\n")}
Replace film/lines.json with exactly these lines, with these ids, in this order, and give n01 a "headline" as before (true to the film). Do not reword, merge, cut or add any line: each step of the explanation is needed, and these rows replace any earlier rule about how many words or turns a line or part may take. Then rewrite film/TREATMENT.md so its shots, comparisons, beat sheet and timings follow these lines, with the close-up on the lines that answer the opening question, and film/TURNS.json if the film has one so each turn points at the line where its problem is first met, the first turn at n02. State nothing on screen that is not in film/FACTS.md. Where the owner's notes say otherwise, the notes win. Then stop. No searches.`;
