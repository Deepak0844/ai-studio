import { coldListenerPrompt, ladderReviewPrompt, scriptReviewPrompt } from "@/server/mango/review";
import { hardWords } from "@/server/mango/script-lines";
import { PROMPTS } from "@/server/mango/prompts";
import { ladderBlock } from "@/server/mango/ladder-packs";
import { describe, expect, it } from "vitest";
import { fixLines, ladderProblems, lengthNotes, parseTurns, type Turns } from "@/server/mango/ladder";

const turn = (n: number) => ({ line: `n${n + 1}`, problem: `problem ${n}`, fix: `fix ${n}` });
const words = (n: number, first = "word") => [first, ...Array(n - 1).fill("word")].join(" ");
const turns = (n: number): Turns => ({ turns: Array.from({ length: n }, (_, i) => turn(i + 1)), payoff: "This is a lock." });
// The given opening lines, padded so every turn of the longest ladder here has a line to point at.

// The owner sent scripts back for a joke that hid what happened and a last line with a new comparison.
describe("the ladder script's own check", () => {
  it("asks for plain problem lines and a payoff with nothing new in it", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    expect(LADDER_RULES).toContain("says plainly what physically happened");
    expect(LADDER_RULES).toContain("brings in no new comparison");
    expect(LADDER_RULES).toContain("A real documented event is optional");
    expect(LADDER_RULES).toContain("A line holds one idea");
    expect(LADDER_RULES).toContain("share words that mean different things");
  });
});

// The rules once dictated "That really happened.", and every film ended its real event on that flat sentence.
describe("the ladder's real-event line", () => {
  it("is asked what the event meant for people, not a sentence vouching for it", () => {
    const rules = PROMPTS.treatment("blender-3d", { shape: "ladder", niche: "objects" });
    expect(rules).not.toContain('and say "That really happened."');
    expect(rules).toContain("what it meant for people");
  });
});

// The owner's reference channels (2026-12-17): 3 to 6 felt problems, and a hook's question answered late.
describe("ladder structure check", () => {
  // 20 short lines; problems on n1, n5, n9, n13, each fixed on the next line; no question in the opening.
  const L = (n = 20, set: Record<number, string> = {}) => Array.from({ length: n }, (_, i) => ({ id: `n${i + 1}`, text: set[i + 1] ?? `Line ${i + 1}.` }));
  const at = (...lines: number[]) => lines.map((k) => ({ line: `n${k}`, problem: `p${k}`, fix: `f${k}`, fixLine: `n${k + 1}`, leaves: `weak ${k}` }));
  const ok = (over: Partial<Turns> = {}): Turns => ({ turns: at(1, 5, 9, 13), payoff: "This is a lock.", payoffLine: "n20", ...over });
  const run = (t: Turns, more: Partial<Parameters<typeof ladderProblems>[0]> = {}) => ladderProblems({ turns: t, lines: L(), lang: "en", ...more });

  it("passes a valid ladder", () => {
    expect(run(ok())).toEqual([]);
  });
  // Paper test 2027-01-01: the half sentence the app used to demand was named as a fault in three of five scripts.
  it.each(["Now your zip stays shut all the way up.", "Never pull the two sides first.", "And that's why the wedge never slips."])("lets the film end on a whole sentence: %s", (end) => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: end }), lang: "en" })).toEqual([]);
  });
  it("never fails a film written before, whose last line stops half way", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: "Now watch what happens when" }), lang: "en" })).toEqual([]);
  });
  it("refuses a recap as the last line", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: "You need all those parts." }), lang: "en" }).join(" ")).toContain("recap");
  });
  // "never" and "do not" also say what a part really does, and a word list cannot tell the two apart.
  it("lets a last fix say what never happens now", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 14: "Now the water never touches the wire." }), lang: "en" })).toEqual([]);
  });
  it("never refuses the owner's own hook for its first word", () => {
    const text = "Most lifts hang on a rope that can snap.";
    expect(run(ok(), { lines: L(20, { 1: text }), hook: { text } as never })).toEqual([]);
  });
  it("reads which lines are fixes from a file with an empty field in it", () => {
    const raw = JSON.stringify({ turns: [{ line: "n01", problem: "p", fix: "f", fixLine: "n02", nameLine: null }], payoff: "A lock." });
    expect(fixLines(raw)).toEqual(new Set(["n02"]));
    expect(fixLines(null)).toBeUndefined();
    expect(fixLines("not json")).toBeUndefined();
  });
  it("names the built thing only once the last problem is solved", () => {
    expect(run(ok({ payoffLine: "n14" }))).toEqual([]); // the last fix itself may name it
    for (const early of ["n12", "n13"]) expect(run(ok({ payoffLine: early })).join(" ")).toContain("before the last problem is solved");
    for (const none of [undefined, "n99"]) expect(run(ok({ payoffLine: none })).join(" ")).toContain('needs "payoffLine"');
  });
  it("passes a file that still names a main problem, and never asks for one", () => {
    expect(run(ok({ main: "n4" }))).toEqual([]);
  });
  it("asks for the answer line only when the opening asks a question", () => {
    const asks = { lines: L(20, { 1: "Your fan hums, but won't spin. Why?" }) };
    expect(run(ok(), asks).join(" ")).toContain('"answer"');
    expect(run(ok({ answer: "n3" }), asks).join(" ")).toContain("too early");
    expect(run(ok({ answer: "n15" }), asks)).toEqual([]);
    expect(run(ok({ answer: "n99" })).join(" ")).toContain('"answer"');
    expect(run(ok({ answer: "n3" }))).toEqual([]); // nothing was asked, so nothing is answered too early
  });
  it("asks which line fixes each problem: after it, and before the next problem", () => {
    const set = (fixLine?: string) => { const t = ok(); if (fixLine) t.turns[0]!.fixLine = fixLine; else delete t.turns[0]!.fixLine; return run(t).join(" "); };
    for (const bad of [undefined, "n1", "n5", "n99"]) expect(set(bad)).toContain('"fixLine"');
    expect(set("n4")).toBe("");
  });
  it("lets the last turn's fix be the last line, and a name line only from its fix on", () => {
    const t = ok();
    t.turns[3]!.fixLine = "n20";
    expect(run(t)).toEqual([]);
    t.turns[0]!.nameLine = "n1";
    expect(run(t).join(" ")).toContain('"nameLine"');
    t.turns[0]!.nameLine = "n4";
    expect(run(t)).toEqual([]);
  });
  it("asks what each fix leaves weak, but not of the last one", () => {
    const t = ok();
    delete t.turns[3]!.leaves;
    expect(run(t)).toEqual([]);
    delete t.turns[1]!.leaves;
    expect(run(t).join(" ")).toContain('"leaves"');
  });
  it("a 12-18 s film holds two turns", () => {
    expect(ladderProblems({ turns: ok({ turns: at(1, 3), payoffLine: "n6" }), lines: L(6), lang: "en", minTurns: 2 })).toEqual([]);
  });
  it("holds 3 to 10 turns", () => {
    const n = (k: number) => ok({ turns: at(...Array.from({ length: k }, (_, i) => 2 * i + 1)) });
    expect(run(n(2)).join(" ")).toContain("at least 3 turns");
    expect(ladderProblems({ turns: n(11), lines: L(24), lang: "en" }).join(" ")).toContain("at most 10 turns");
    expect(run(n(3))).toEqual([]);
    expect(run(n(6))).toEqual([]);
  });
  // Lift film 786e9c19 opened on three calm seconds; the owner asked for the failure in the first line (2026-12-25).
  it("fails in the first line, unless the owner chose the hook", () => {
    const later = ok({ turns: at(2, 5, 9, 13) });
    expect(run(later).join(" ")).toContain('first line (n1) must already say the first failure');
    expect(run(later, { hook: { text: "Line 1.", formula: "the-question" } })).toEqual([]);
    expect(run(ok(), { hook: { text: "Line 1.", formula: "the-question" } })).toEqual([]);
  });
  // Retention of 12 films (2026-12-27): most viewers who leave are gone in the first 10 to 15 seconds.
  it("reaches the first problem within 5 spoken seconds when the owner chose a calm hook", () => {
    const hook = { text: "one two three", formula: "the-question" };
    const twelve = "one two three four five six seven eight nine ten eleven twelve.";
    // 24 words at the ladder's 2.9 a second is about 8 s: under the old 15.
    const slow = L(20, { 1: twelve, 2: twelve });
    const late = ok({ turns: at(3, 7, 9, 13) });
    expect(ladderProblems({ turns: late, lines: slow, lang: "en", hook }).join(" ")).toContain("first problem");
    expect(ladderProblems({ turns: late, lines: L(20, { 1: "One two three." }), lang: "en", hook })).toEqual([]);
  });
  it("a chosen hook that is itself longer than 5 seconds may be followed at once by the problem", () => {
    const long = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen.";
    const hook = { text: long, formula: "the-question" };
    const said = (t: Turns, lines = L(20, { 1: long })) => ladderProblems({ turns: t, lines, lang: "en", hook }).filter((m) => m.startsWith("The first problem"));
    expect(said(ok({ turns: at(2, 5, 9, 13) }))).toEqual([]);
    expect(said(ok({ turns: at(3, 7, 9, 13) }))).toHaveLength(1);
  });
  it("ends a Series film on its tease, and has none without Series", () => {
    expect(run(ok(), { tease: true }).join(" ")).toContain('"next"');
    expect(run(ok({ next: "n19" }), { tease: true }).join(" ")).toContain('"next"');
    expect(run(ok({ next: "n20" }), { tease: true })).toEqual([]);
    expect(run(ok({ next: "n20" })).join(" ")).toContain('"next"');
  });
  it("holds the average line of its own script", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20).map((l, i) => ({ ...l, text: words(i ? 16 : 3) })), lang: "en" }).join(" ")).toContain("on average");
  });
  it("runs the spoken-line checks", () => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 3: words(19) }), lang: "en" }).join(" ")).toContain("Line n3");
  });
  it.each(["Subscribe for more", "Follow for part two", "Like and share"])("fails a call to action: %s", (cta) => {
    expect(ladderProblems({ turns: ok(), lines: L(20, { 20: cta }), lang: "en" }).join(" ")).toContain("call to action");
  });
  it("fails when the first line is not the hook, and compares Tamil NFC-normalised and trimmed", () => {
    const hook = { text: "ஒரே ஒரு கிக் போதும். ஏன்?", formula: "the-question" };
    expect(run(ok(), { hook }).join(" ")).toContain("must be the chosen hook");
    expect(ladderProblems({ turns: ok({ answer: "n18" }), lines: L(20, { 1: `  ${hook.text.normalize("NFD")} ` }), lang: "ta", hook })).toEqual([]);
  });
  it("does not fail on case, quotes, punctuation or spacing in the first line", () => {
    const hook = { text: "Your fan hums, but won't spin. Why?", formula: "the-question" };
    expect(ladderProblems({ turns: ok(), lines: L(20, { 1: "your fan hums  but won't SPIN why" }), lang: "en", hook })).toEqual([]);
  });
  it.each([
    ["a line that is not in the narration", (t: Turns) => { t.turns[3]!.line = "n99"; }],
    ["two turns on one line", (t: Turns) => { t.turns[1]!.line = t.turns[0]!.line; }],
    ["turns out of narration order", (t: Turns) => { t.turns.reverse(); }],
  ])("fails TURNS.json with %s", (_, break_) => {
    const t = ok();
    break_(t);
    expect(run(t).join(" ")).toContain("each turn's \"line\"");
  });
});

describe("parseTurns", () => {
  it("accepts the shape and rejects bad JSON, an unknown shape, an empty fix and a missing payoff", () => {
    expect(parseTurns(JSON.stringify(turns(5)))).toMatchObject({ ok: true });
    // A film started before answer/main/next existed still parses; the check then asks for them.
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "x" }))).toMatchObject({ ok: true });
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "x", answer: "n9", main: "n7", next: "n10" }))).toMatchObject({ ok: true });
    // An empty optional field is a field left out, not a broken file.
    expect(parseTurns(JSON.stringify({ turns: [{ ...turn(1), fixLine: "n3", nameLine: null, leaves: "" }], payoff: "x", answer: null }))).toEqual({ ok: true, value: { turns: [{ ...turn(1), fixLine: "n3" }], payoff: "x" } });
    expect(parseTurns("{nope")).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ steps: [] }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [{ line: "n2", problem: "p", fix: " " }], payoff: "x" }))).toMatchObject({ ok: false });
    expect(parseTurns(JSON.stringify({ turns: [turn(1)], payoff: "" }))).toMatchObject({ ok: false });
  });
});

// Research 2026-12-27: our films that kept viewers ran on "But... So you..."; the ones that stopped the swipe opened on something the viewer does.
describe("the worked example in the ladder rules", () => {
  it("passes the app's own checks, so the writer is never shown what the app refuses", async () => {
    const { LADDER_EXAMPLE_LINES } = await import("@/server/mango/ladder-packs");
    const lines = LADDER_EXAMPLE_LINES.map((text, i) => ({ id: `n${i + 1}`, text }));
    const t = (line: number, fix: number) => ({ line: `n${line}`, problem: "p", fix: "f", fixLine: `n${fix}`, leaves: "w" });
    expect(ladderProblems({ turns: { turns: [t(1, 2), t(4, 5), t(6, 7), t(9, 10)], payoff: "lift", payoffLine: "n11" }, lines, lang: "en" })).toEqual([]);
    expect(hardWords(lines, "en", { topic: "lift" })).toEqual([]);
  });
  it("asks for a headline that fits line 1, an honest first failure and a last line that is a whole sentence", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    for (const need of ["the same trouble line 1 says", "never the fix", "The last line is a whole sentence", "nobody thinks the real one broke"]) expect(LADDER_RULES).toContain(need);
    for (const need of ["headline", "stops half way"]) expect(ladderReviewPrompt).toContain(need);
    for (const text of [LADDER_RULES, ladderReviewPrompt, coldListenerPrompt]) expect(text).not.toMatch(/joining word|runs? (straight )?into line 1|stop open/);
  });
  // Paper test 2027-01-01: in all five topics the second reader called line 1 familiar, and the edit threw the chosen hook away.
  it("lets the checkers change line 1 only where it is untrue, unclear or gives the answer away", () => {
    expect(ladderReviewPrompt).toContain("report it only where it is untrue, unclear, or gives the answer away");
    expect(ladderReviewPrompt).not.toMatch(/judge its strength|write a stronger one/);
    expect(coldListenerPrompt).toContain("Report line 1 only where");
    expect(coldListenerPrompt).not.toContain("ready to swipe");
    expect(PROMPTS.scriptEdit([{ line: "n05", wrong: "w", show: "s" }])).toContain("Only the lines named above change: every other line stays word for word");
    expect(PROMPTS.shapeFix(["p"], null)).toContain("Change only the lines these problems need changed");
  });
  it("has every new part tied to one already there, by the writer and the editor", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    for (const text of [LADDER_RULES, ladderReviewPrompt]) expect(text).toContain("which part already there moves it or holds it");
  });
  it("keeps a rare harm from sounding common, in the rules, the checks and the suggested hooks", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    const { hookPrompt } = await import("@/server/core/hook-suggest");
    expect(LADDER_RULES).toContain("film/FACTS.md calls rare");
    for (const p of [ladderReviewPrompt, scriptReviewPrompt]) expect(p).toContain("facts.md calls rare");
    expect(hookPrompt({ topic: "ears on a plane", lang: "en", niche: "objects" }).user).toContain("A rare harm to people");
  });
  it("keeps the first line short, unless the owner chose it", () => {
    const text = words(17);
    const lines = [{ id: "n1", text }, { id: "n2", text: "Fix." }, { id: "n3", text: "Two." }, { id: "n4", text: "Fix." }, { id: "n5", text: "Three." }, { id: "n6", text: "Fix." }];
    const turns = { turns: [1, 3, 5].map((k) => ({ line: `n${k}`, problem: "p", fix: "f", fixLine: `n${k + 1}`, leaves: "w" })), payoff: "x" };
    expect(ladderProblems({ turns, lines, lang: "en" }).join(" ")).toContain("first line has 17 spoken words");
    expect(ladderProblems({ turns, lines, lang: "en", hook: { text, formula: "other" } }).join(" ")).not.toContain("first line has");
  });
});

// Research 2026-12-28 (26 films opened, 168 counted): the biggest hits put a home thing to work as the machine in line 1 and let it fail in line 2.
describe("a film that starts from a home thing", () => {
  const ROPEWAY = [
    "If you hang a plastic chair from a clothesline, you have a ropeway.",
    "But the rope bends like a hammock, and your feet hit the trees.",
    "So, you change it for a thick steel rope and pull it tight.",
    "Now it holds you. But halfway across, the chair just stops.",
    "So, you join the rope into a big loop, and a motor turns it.",
    "But the rope never stops, so getting on is like jumping onto a running bus.",
    "So, you hold the chair with a strong clip, like the one that holds your wet clothes.",
    "At the station the clip opens, and the chair slows down while the rope keeps running.",
    "You sit, the clip closes on the rope again, and you fly out.",
    "But high up, the wind pushes you, and the rain soaks you.",
    "So, you put a cabin around your chair, with a door that locks.",
    "And your clothesline is a ropeway.",
  ];
  const lines = (texts: readonly string[]) => texts.map((text, i) => ({ id: `n${i + 1}`, text }));
  const t = (line: number, fix: number) => ({ line: `n${line}`, problem: "p", fix: "f", fixLine: `n${fix}`, leaves: "w" });
  const ropeway = [t(1, 3), t(4, 5), t(6, 7), t(10, 11)];
  const check = (turns: Turns, said = lines(ROPEWAY)) => ladderProblems({ turns: { payoffLine: "n12", ...turns }, lines: said, lang: "en" });

  it("passes a home-thing script whose first turn is line 1", () => {
    expect(check({ start: "plastic chair", turns: ropeway, payoff: "ropeway" })).toEqual([]);
  });
  it("still wants the failure in line 1 when no home thing is named", () => {
    expect(check({ turns: [t(2, 3), t(4, 5), t(6, 7), t(10, 11)], payoff: "ropeway" }).join(" ")).toContain("must already say the first failure");
  });
  it("wants the named thing heard in line 1, and the failure there too", () => {
    expect(check({ start: "ceiling fan", turns: ropeway, payoff: "ropeway" }).join(" ")).toContain('"start"');
    expect(check({ start: "plastic chair", turns: [t(2, 3), t(4, 5), t(6, 7), t(10, 11)], payoff: "ropeway" }).join(" ")).toContain("must already say the first failure");
  });
  it("asks for the whole shape", async () => {
    const { LADDER_RULES } = await import("@/server/mango/ladder-packs");
    for (const need of ['"start"', "by the same physics", "never the same failure twice", "the last picture still shows"]) expect(LADDER_RULES).toContain(need);
    for (const need of ['"start"', "the same failure twice"]) expect(ladderReviewPrompt).toContain(need);
  });
});

// Study of ten Shorts of one channel, 2026-12-29: its two biggest hits promise a thing the viewer wants at home, show it working, and let it fail at about 10 s.
describe("a film that opens on something the viewer wants", () => {
  const L = (texts: readonly string[]) => texts.map((text, i) => ({ id: `n${i + 1}`, text }));
  const t = (line: number, fix: number) => ({ line: `n${line}`, problem: "p", fix: "f", fixLine: `n${fix}`, leaves: "w" });
  const TEXTS = ["Put your kitchen waste in a drum, and you've got free cooking gas.", "It burns.", ...Array.from({ length: 9 }, (_, i) => `Line ${i + 3}.`), "Line 12."];
  const film = (over: Partial<Turns> = {}): Turns => ({ want: "free cooking gas", turns: [t(3, 4), t(5, 6), t(7, 8)], payoff: "biogas plant", payoffLine: "n12", ...over });
  const check = (turns: Turns, texts: readonly string[] = TEXTS, more: Partial<Parameters<typeof ladderProblems>[0]> = {}) => ladderProblems({ turns, lines: L(texts), lang: "en", ...more });
  const long = "one two three four five six seven eight nine ten eleven twelve.";

  it("may show it working before the first failure", () => {
    expect(check(film())).toEqual([]);
    expect(check(film({ want: undefined })).join(" ")).toContain("must already say the first failure");
  });
  it("wants the promise heard in line 1, and it is what the viewer gets, not the machine's name", () => {
    expect(check(film({ want: "free electricity" })).join(" ")).toContain('"want"');
    const named = ["Put your kitchen waste in a drum, and you've got a biogas plant.", ...TEXTS.slice(1)];
    expect(check(film({ want: "a biogas plant" }), named).join(" ")).toContain("not the name");
  });
  it("wants it seen working before it fails", () => {
    // A first problem on line 1 is the trouble; the promise is then looked for in its fix.
    expect(check(film({ turns: [t(1, 2), t(5, 6), t(7, 8)] })).join(" ")).toContain("is not heard there");
  });
  it("breaks the promise by about 6 spoken seconds and fixes it by about 12, a chosen hook too", () => {
    const slow = [TEXTS[0]!, long, long, ...TEXTS.slice(3)]; // 13 + 24 words: about 13 s before line 4, over 6
    const late = film({ turns: [t(4, 5), t(6, 7), t(8, 9)] });
    expect(check(late, slow).join(" ")).toContain("within 6 seconds");
    expect(check(late, slow, { hook: { text: TEXTS[0]!, formula: "invention-ladder" } }).join(" ")).toContain("within 6 seconds");
    const slowFix = [TEXTS[0]!, "It burns.", long, long, long, ...TEXTS.slice(5)];
    expect(check(film({ turns: [t(3, 6), t(7, 8), t(9, 10)] }), slowFix).join(" ")).toContain("within 12 seconds");
  });
  it("keeps the promise to one short line, so the But comes in time", () => {
    const promise = "If your gas runs out, put your kitchen waste in a drum, and you've got free cooking gas."; // 18 words
    expect(check(film(), [promise, ...TEXTS.slice(1)]).join(" ")).toContain("first line has 18 spoken words");
  });
  it("lets a puzzle stand before the failure, and lets line 2 keep that opening trouble", () => {
    const kept = [TEXTS[0]!, "The drum still holds the waste, yet nothing cooks.", ...TEXTS.slice(2)];
    const one = check(film({ want: undefined, puzzle: true, turns: [t(2, 3), t(4, 5), t(7, 8)] }), kept).join(" ");
    expect(one).not.toContain("must already say the first failure");
    expect(check(film({ want: undefined, puzzle: true, turns: [t(3, 4), t(5, 6), t(7, 8)] }), kept)).toEqual([]);
    expect(check(film({ want: undefined, puzzle: true, turns: [t(4, 5), t(6, 7), t(8, 9)] }), kept).join(" ")).toContain("by line 3");
  });
  it("refuses a puzzle line 2 that leaves line 1's trouble", () => {
    const left = [TEXTS[0]!, "Your dinner is stuck inside.", ...TEXTS.slice(2)];
    expect(check(film({ want: undefined, puzzle: true, turns: [t(3, 4), t(5, 6), t(7, 8)] }), left).join(" ")).toContain("line 1");
  });
  it("refuses a puzzle line 2 that jumps to a later injury, and a line 3 that restarts with why", () => {
    const washer = ["Your washer is built to spin clothes, yet it shakes its own top off.", "That top is gone, yet the washer still spins.", "Twisted jeans still drip water.", ...TEXTS.slice(3)];
    const hurt = [washer[0]!, "And that flying top has hurt people. One even broke a jaw.", ...washer.slice(2)];
    const restart = [washer[0]!, washer[1]!, "That shaking comes from spinning. Why spin? Because twisted jeans still drip.", ...washer.slice(3)];
    const rewind = [washer[0]!, washer[1]!, "That shaking comes from spinning, and twisted jeans still drip.", ...washer.slice(3)];
    const puzzle = film({ want: undefined, puzzle: true, turns: [t(3, 4), t(5, 6), t(7, 8)] });
    expect(check(puzzle, washer)).toEqual([]);
    expect(check(puzzle, hurt).join(" ")).toContain("injury");
    expect(check(puzzle, restart).join(" ")).toContain("why");
    expect(check(puzzle, rewind).join(" ")).toContain("restart");
  });
  it("still treats a chosen disaster hook as a puzzle, even when line 2 takes longer than five seconds", () => {
    const hook = { text: TEXTS[0]!, formula: "other" as const };
    const slow = [TEXTS[0]!, `drum ${long}`, ...TEXTS.slice(2)];
    expect(check(film({ want: undefined, puzzle: true, turns: [t(3, 4), t(5, 6), t(7, 8)] }), slow, { hook })).toEqual([]);
    expect(check(film({ puzzle: true, turns: [t(2, 3), t(4, 5), t(7, 8)] }), TEXTS, { hook }).join(" ")).toContain('leaves "want" out');
  });
  it("leaves the promise out of a puzzle opening, so line 2 can stay on that trouble", () => {
    expect(check(film({ puzzle: true, turns: [t(2, 3), t(4, 5), t(7, 8)] })).join(" ")).toContain('leaves "want" out');
  });
  it("answers an early question only in the second half", () => {
    const asks = [TEXTS[0]!, "But will it last?", ...TEXTS.slice(2)];
    expect(check(film({ answer: "n4" }), asks).join(" ")).toContain("too early");
    expect(check(film({ answer: "n11" }), asks)).toEqual([]);
  });
  it("shows the writer an example the app accepts, in plain English", async () => {
    const { LADDER_WANT_LINES } = await import("@/server/mango/ladder-packs");
    const turns = [t(1, 2), t(3, 4), t(5, 6), t(7, 8), t(9, 10)];
    expect(check({ want: "free water", turns, payoff: "rainwater tank", payoffLine: "n11" }, LADDER_WANT_LINES)).toEqual([]);
    expect(hardWords(L(LADDER_WANT_LINES), "en", { topic: "rainwater tank" })).toEqual([]);
  });
  it("is told to the writer and to the script editor, who must not turn it back into a failure", () => {
    const rules = ladderBlock("objects");
    for (const need of ['"want"', "for their own life or home", "by about second 9", "by about second 12", "DISASTER, the first choice", 'Leave "want" out', '"puzzle": true only', "If line 1 asks a question", "Line 2 stays on line 1's trouble", "same picture", "by line 3", "not only advice"]) expect(rules).toContain(need);
    expect(rules).not.toContain('"But" (what goes wrong)');
    expect(rules).not.toContain("the chain's first failure on line 2");
    expect(ladderReviewPrompt).toContain('"want"');
    expect(ladderReviewPrompt).toContain("line 2 stays on that same trouble");
    expect(ladderReviewPrompt).toContain("same picture");
    expect(ladderReviewPrompt).not.toContain("check line 2 says the first failure");
    expect(ladderReviewPrompt).not.toContain("never add or stretch a line to fill time");
    expect(ladderReviewPrompt).toContain("fills the length");
  });
  it("does not make the rules longer than they were", () => {
    expect(ladderBlock("objects").split(/\s+/).length).toBeLessThan(2680);
  });
});

// Owner, 2026-12-30: trouble first, the promise within about 4 seconds, then "But" it fails by about second 9.
describe("a film that says its trouble, then the promise", () => {
  const L = (texts: readonly string[]) => texts.map((text, i) => ({ id: `n${i + 1}`, text }));
  const t = (line: number, fix: number) => ({ line: `n${line}`, problem: "p", fix: "f", fixLine: `n${fix}`, leaves: "w" });
  const TEXTS = ["You turn on the tap, and not a drop comes out.", "So, run a pipe from your roof to a drum, for free water.", "But by summer the drum is empty.", "Now you add a bigger drum.", "But mosquitoes come in.", "So, you cover it with a net.", "Now it works."];
  const film = (over: Partial<Turns> = {}): Turns => ({ want: "free water", turns: [t(1, 2), t(3, 4), t(5, 6)], payoff: "rainwater tank", payoffLine: "n7", ...over });
  const check = (turns: Turns, texts: readonly string[] = TEXTS, more: Partial<Parameters<typeof ladderProblems>[0]> = {}) => ladderProblems({ turns, lines: L(texts), lang: "en", ...more });
  const n = (k: number) => `${words(k)}.`;
  const swap = (i: number, text: string) => TEXTS.map((x, k) => (k === i ? text : x));

  // Sewing film 82ec39f1: line 2 named the machine, so the answer was given away at once. Owner picked: keep it out.
  it("keeps the thing's name out of line 1 and the promise", () => {
    const turns = [t(1, 2), t(3, 4), t(5, 6)];
    const named = ["You turn on the tap, and not a drop comes out.", "So, build a water tank on your roof, for free water.", ...TEXTS.slice(2)];
    const check = (texts: readonly string[], over = {}) => ladderProblems({ turns: { want: "free water", turns, payoff: "rainwater harvester", name: "water tank", payoffLine: "n7", ...over }, lines: L(texts), lang: "en" }).join(" ");
    expect(check(named)).toContain('names the thing ("water tank")');
    expect(check(TEXTS)).not.toContain("names the thing");
    expect(check(TEXTS, { name: "drum" })).toContain('names the thing ("drum")');
  });
  it("passes", () => {
    expect(check(film())).toEqual([]);
  });
  it("wants the promise heard in the first fix", () => {
    const out = check(film({ want: "free electricity" }));
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("free electricity");
  });
  it("keeps a trouble opening to 11 words, so the promise can start in time", () => {
    expect(check(film(), swap(0, n(12))).join(" ")).toContain("first line has 12 spoken words");
  });
  it("wants the promise to start within 4 spoken seconds", () => {
    const texts = [TEXTS[0]!, "The dry tap stays in your hand.", ...TEXTS.slice(1)];
    const late = film({ turns: [t(1, 3), t(4, 5), t(6, 7)], payoffLine: "n8" });
    expect(check(late, texts).join(" ")).toContain("within 4 seconds");
  });
  it("wants the promise broken by about second 9", () => {
    const out = check(film(), swap(1, "So, run a long pipe all the way from your roof to a drum, for free water."));
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("within 9 seconds");
  });
  it("reads a trouble line that shares a word with the promise as the trouble", () => {
    const texts = swap(0, "You turn on the tap, and no water comes out.");
    expect(check(film({ want: "water" }), texts)).toEqual([]);
    expect(check(film({ want: "water" }), texts, { hook: { text: texts[0]!, formula: "other" } })).toEqual([]);
  });
  it("lets the failure follow a chosen hook that says none, then the promise", () => {
    const hook = { text: "How does rain stay clean for months?", formula: "the-question" };
    const texts = [hook.text, ...TEXTS];
    const later = film({ turns: [t(2, 3), t(4, 5), t(6, 7)], payoffLine: "n8", answer: "n7" });
    expect(check(later, texts, { hook })).toEqual([]);
  });
  it("needs no promise where there is no honest one", () => {
    expect(check(film({ want: undefined }))).toEqual([]);
  });
  it("takes any length of chosen hook, with the promise straight after it", () => {
    const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen.";
    expect(check(film(), swap(0, text), { hook: { text, formula: "other" } })).toEqual([]);
  });
  it("passes in Tamil, at Tamil pace", () => {
    const ta = [`${words(8, "ஒன்று")}.`, "இலவச தண்ணீர் " + words(8) + ".", ...TEXTS.slice(2)];
    expect(ladderProblems({ turns: film({ want: "இலவச தண்ணீர்" }), lines: L(ta), lang: "ta" })).toEqual([]);
  });
  it("leaves an 18 second film to open on trouble alone", () => {
    expect(ladderProblems({ turns: film({ want: undefined, turns: [t(1, 2), t(3, 4)] }), lines: L(TEXTS), lang: "en", minTurns: 2 })).toEqual([]);
  });
});

describe("problems that fit the length", () => {
  const line = (i: number, k: number) => ({ id: `n${i}`, text: `${words(k)}.` });
  // 14 words a line: about 4 s each at the real English pace.
  const lines = (count: number) => Array.from({ length: count }, (_, i) => line(i + 1, 14));
  const notes = (count: number, seconds: [number, number], turnLines: string[] = []) => lengthNotes({ lines: lines(count), seconds, lang: "en", turnLines }).map((x) => x.wrong).join(" ");

  it("notes two problems more than 22 spoken seconds apart", () => {
    expect(notes(16, [60, 90], ["n1", "n4", "n10"])).toContain("apart");
    expect(notes(16, [60, 90], ["n1", "n4", "n7", "n10", "n13"])).toBe("");
  });
  it("notes a script clearly shorter than the length picked, with 3 seconds of slack", () => {
    expect(notes(11, [60, 90])).toContain("shorter"); // 154 words, about 45 s
    expect(notes(14, [60, 90])).toBe(""); // 196 words, about 58 s
  });
  it("says nothing of a quick-hook film", () => {
    expect(notes(2, [12, 18], ["n1", "n2"])).toBe("");
  });
});

describe("ladder prompts", () => {
  it("asks for a builder, an early failure and linked problems, never signposts, a joke or a quiz", () => {
    const t = ladderBlock("objects");
    for (const need of ["\"You\" are the builder", "Line 1 already says the first failure", "takes at most 11 words", "a moment the viewer has lived", "never a judgement", "what the last fix left weak", "neither is needed", "never invent or stretch one", "with no reliable source is left out", "Then 3 problems", "until the length in input/brief.md is filled", "The last line is a whole sentence", "in the question's own words"]) expect(t).toContain(need);
    expect(t).not.toMatch(/about 40 seconds|If you \[|One dry, plain joke|5 to 8|closing question|takes the damage/);
  });
  it("the 12-18 s ladder keeps two turns and drops the joke and the one-person rule", () => {
    const t = ladderBlock("objects", true);
    expect(t).toContain("exactly 2 turns");
    expect(t).not.toMatch(/joke|one person/);
  });
  it("the objects area starts from the real thing at its simplest, not a made-up one", () => {
    expect(ladderBlock("objects")).toContain("the real thing at its simplest");
    expect(ladderBlock("objects")).not.toContain("a rope over a branch");
  });
  it("asks for word captions in a ladder film only", () => {
    expect(PROMPTS.build(false, "iso-infographic", "ladder")).toContain('id starting "word-" and pass: true');
    expect(PROMPTS.build(false, "iso-infographic", "explain")).not.toContain("word captions");
    expect(PROMPTS.build(false, "iso-infographic")).not.toContain("word captions");
  });
});

describe("home comparisons", () => {
  const at = (seconds: [number, number], shape: "ladder" | "explain" = "ladder") => PROMPTS.treatment("anything-3d", { shape, niche: "objects", seconds });
  it.each([[[30, 60]], [[60, 90]], [[90, 120]], [[120, 150]]] as [[number, number]][])("a ladder of %j seconds explains with comparisons from home", (seconds) => {
    for (const need of ["comparison from home", "HOW IT WORKS", "COMPARISON", "SLOW MOTION", "SEE-THROUGH"]) expect(at(seconds)).toContain(need);
  });
  it("the 12-18 s ladder and the explainer have none", () => {
    expect(at([12, 18])).not.toContain("comparison from home");
    expect(at([60, 90], "explain")).not.toContain("comparison from home");
  });
  it("the drawing run knows the marked shots, and see-through stays banned elsewhere", () => {
    const p = PROMPTS.build(false, "anything-3d");
    expect(p).toContain("marks SEE-THROUGH");
    expect(p).toContain("never a see-through shell that hides the parts");
    expect(p).toContain("marks COMPARISON");
  });
});

describe("tech films are cheap to draw", () => {
  it("have no people, one set and few shots, said after the rules they replace", () => {
    for (const t of [ladderBlock("tech"), ladderBlock("tech", true)]) {
      expect(t).toContain("No people in the picture");
      expect(t).toContain("unless the topic is about a person or the body");
      expect(t).toContain("One set, built once");
      expect(t).toContain("about 8 camera shots");
    }
    const long = ladderBlock("tech");
    expect(long.indexOf("No people in the picture")).toBeGreaterThan(long.indexOf("COMPARISON shots are the one exception"));
  });
  it("leaves the other topic areas as they were", () => {
    for (const n of [undefined, "objects", "science-history", "money"] as const) expect(ladderBlock(n)).not.toContain("No people in the picture");
  });
});
