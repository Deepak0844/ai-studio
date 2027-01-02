import { wordCount, type Lang } from "@/server/core/lang";
import { tamilNotes } from "./tamil-lines";
import type { FilmLine } from "./voice";

// Checks on the spoken lines that every explainer, ladder and retold version shares. The AI drifts on these three: long
// written sentences, "But… So…" on every line (it reads as a template), and asking viewers to subscribe.

/** The most spoken words in one line. Tamil words carry more, so its lines hold fewer. */
export const LINE_MAX_WORDS = { en: 14, ta: 11 } as const;
/**
 * A ladder tells each turn in whole sentences ("So you drop a steel cone in and give it a quarter turn"), so one line may run longer and the
 * average is held. The owner's skybridge reel runs to 26 words, 13.7 on average; he found that too hard to follow (2026-12-27), so ours stay shorter. The ropeway script he approved on 2026-12-28 holds 13.0.
 */
export const LADDER_LINE_WORDS = { en: 18, ta: 15 } as const;
export const LADDER_AVERAGE_WORDS = { en: 12, ta: 10 } as const;
/** The opening line alone stays short: our openings that held viewers best through 5 seconds say it in 11 to 16 words. */
export const LADDER_FIRST_WORDS = { en: 16, ta: 12 } as const;
/** A suggested ladder opening's most words: what is said in 4 seconds, so the promise can follow in time (2026-12-30). */
export const LADDER_HOOK_WORDS = { en: 11, ta: 8 } as const;
/** Words over the average asked for that still pass: a film is not lost over a tenth of a word. */
const AVERAGE_SLACK = 1;
/** But and So join a ladder's turns, so their share is not held: a long run of them is what reads as a template. */
export const LADDER_OPENER_RUN = 3;
/** The share of lines that may open with But or So. */
export const OPENER_SHARE = 0.4;
/** Below this many lines the opener share is not checked: two "So" lines in a short script are fine. */
export const OPENER_MIN_LINES = 8;

export const forLang = (words: { en: number; ta: number }, lang: Lang): number => (lang === "en" ? words.en : words.ta);
const fold = (s: string): string => s.normalize("NFC").trim();

const OPENER_EN = /^(but|so)\b/i;
const OPENER_TA = /^(ஆனா|ஆனால்|அதனால|அதனால்|சோ|so)(?=[\s,.!?…]|$)/iu;

/** English and Tamil call-to-action phrases. One closing question for the comments is allowed; asking to subscribe, like or follow is not. */
const CTA = [
  /\bsubscribe\b/i,
  /\bfollow (me |us )?for (more|part|updates)\b/i,
  /\blike (and|&) (subscribe|share|follow)\b/i,
  /\bhit the bell\b/i,
  /\bsmash the like\b/i,
  /சப்ஸ்க்ரைப்/u,
  /(?:லைக்|ஃபாலோ|ஷேர்|\blike|\bfollow|\bshare) பண்ணுங்க/iu,
];

/** Story words the AI likes and a listener who learned English at school may not know, each with the plain word (owner, 2026-12-27). */
const HARD_WORDS: ReadonlyArray<[RegExp, string]> = [
  [/\bshov(e|es|ed|ing)\b/i, "push"],
  [/\byank(s|ed|ing)?\b/i, "pull"],
  [/\btug(s|ged|ging)?\b(?! of)/i, "pull"],
  [/\btwirl(s|ed|ing)?\b/i, "spin"],
  [/\bpinch(es|ed|ing)?\b(?! of)/i, "press or hold"],
  [/(?<!traffic )\bjam(s|med|ming)?\b/i, "lock, stop or get stuck"],
  [/\bslam(s|med|ming)?\b/i, "hit"],
  [/\bsnap(s|ped|ping)?\b/i, "break"],
  [/\bchok(e|es|ed|ing)\b/i, "block"],
  [/\bclog(s|ged|ging)?\b/i, "block"],
  [/\bstiffen(s|ed|ing)?\b/i, "get hard"],
  [/\b(plunge|plummet)(s|d|ed|ing)?\b/i, "fall"],
  [/\btoppl(e|es|ed|ing)\b/i, "fall over"],
  [/\b(hurl|fling)(s|ed|ing)?\b|\bflung\b/i, "throw"],
  [/\b(hoist|haul)(s|ed|ing)?\b/i, "lift or pull"],
  [/\bnudg(e|es|ed|ing)\b/i, "push a little"],
  [/\blurch(es|ed|ing)?\b|\bjolt(s|ed|ing)?\b/i, "shake or move suddenly"],
  [/\bgush(es|ed|ing)?\b/i, "rush out"],
  [/\bseep(s|ed|ing)?\b/i, "leak slowly"],
  [/\b(enormous|immense)\b/i, "very big"],
  [/\bwithst(and|ands|ood)\b/i, "take"],
  [/\bsturdy\b/i, "strong"],
  [/\bflimsy\b/i, "weak"],
  [/\bhefty\b/i, "heavy"],
  [/\bpricey\b/i, "costly"],
  [/\bbeneath\b/i, "under"],
  [/\brapidly\b/i, "fast"],
  [/\b(utili[sz]e|utili[sz]es|utili[sz]ed)\b/i, "use"],
  [/\btherefore\b/i, "so"],
];
/** "Down goes the piston", "down it goes": written order, not how a person says it. */
const BACK_TO_FRONT = /(?:^|[.!?…,]\s*)(?:(?:but|so|and)\s+)?(?:up|down|in|out|off|away|back)\s+(?:(?:it|they|he|she|you)\s+(?:go|goes|come|comes|fall|falls|fly|flies)|(?:goes|comes|falls|flies)\s+(?:the|a|an|your|its))\b/i;

/** Lines a listener with school English may not follow, one finding a line, in the script editor's own form. Only a request for
 *  that edit, never a failed film. The topic's own word and the owner's opening line stay. */
export function hardWords(lines: readonly FilmLine[], lang: Lang, o: { topic: string; hook?: string }): Array<{ line: string; wrong: string; show: string }> {
  if (lang === "ta") return tamilNotes(lines, o);
  if (lang !== "en") return [];
  const kept = o.hook ? fold(o.hook) : "";
  return lines.flatMap((l) => {
    if (kept.includes(fold(l.text))) return [];
    const said = HARD_WORDS.flatMap(([re, plain]) => { const m = re.exec(l.text); return m && !re.test(o.topic) ? [`"${m[0]}" (say ${plain})`] : []; });
    const order = BACK_TO_FRONT.test(l.text);
    if (!said.length && !order) return [];
    return [{
      line: l.id,
      wrong: [...(said.length ? [`hard English for a viewer who learned it at school: ${said.join(", ")}`] : []), ...(order ? ["the words are not in normal order"] : [])].join("; "),
      show: "the same line in the plainest words, who then does what. A word that is the real name of a part stays",
    }];
  });
}

/** Under this many words a line on average, an English ladder sounds chopped (skybridge film 398c78d4 had 8.1; the example has 10.8). */
export const LADDER_FLOW_WORDS = 9;
/** Below this many lines the average says little. */
const FLOW_MIN_LINES = 8;
/** The words a last line stops on when it is left half said. */
const JOINING = /\b(when|whenever|if|because|until|while|unless|before|after|once|where|that|as|like|and|but|since|every time)[^\p{L}.!?]*$/iu;

/** The last line stops half way. Films written before 2027-01-01 did so on purpose, for line 1 to finish it on replay: their join takes no pause. */
export function endsOpen(lines: readonly FilmLine[]): boolean {
  const text = fold(lines.at(-1)?.text ?? "");
  return /(\.\.\.|…)$/.test(text) || JOINING.test(text);
}

/** How an English ladder flows, for the script editor like hardWords: a request for an edit, never a failed film. */
export function ladderNotes(lines: readonly FilmLine[], lang: Lang): Array<{ line: string; wrong: string; show: string }> {
  const last = lines.at(-1);
  if (lang !== "en" || !last) return [];
  const average = lines.reduce((n, l) => n + wordCount(l.say ?? l.text), 0) / lines.length;
  return [
    ...(lines.length >= FLOW_MIN_LINES && average < LADDER_FLOW_WORDS ? [{
      line: "the whole script",
      wrong: `it sounds chopped: ${lines.length} lines of ${average.toFixed(1)} words on average`,
      show: `join a small fact to the line that uses it, until the lines hold about ${LADDER_AVERAGE_WORDS.en} words on average (never over ${LADDER_LINE_WORDS.en}). A problem and its fix stay two lines`,
    }] : []),
    ...(endsOpen(lines) ? [{
      line: last.id,
      wrong: "the film's last line stops half way, so the ending sounds cut off",
      show: "a whole sentence that closes the film: the opening's trouble beaten, or one true thing the viewer can now do or notice",
    }] : []),
  ];
}

/** The first narration line that asks the viewer to subscribe, like or follow, or undefined. */
export const callToAction = (lines: readonly FilmLine[]): string | undefined => lines.find((l) => CTA.some((re) => re.test(fold(l.text))))?.text;

/** A ladder's own script only: a language version may not split the main film's lines, and its words are longer or shorter. */
export function averageProblems(lines: readonly FilmLine[], lang: Lang): string[] {
  const average = lines.reduce((n, l) => n + wordCount(l.say ?? l.text), 0) / Math.max(1, lines.length);
  const most = forLang(LADDER_AVERAGE_WORDS, lang);
  return average > most + AVERAGE_SLACK ? [`The lines hold ${average.toFixed(1)} words on average: bring that to ${most} or fewer by splitting or cutting the longest ones.`] : [];
}

/** A lineProblems finding about style, not a broken script: asked for once, then told to the owner, never a lost film. */
export const isStyle = (problem: string): boolean => problem.includes("to start with But or So");

/** The most spoken words a line may hold. */
export const lineMax = (lang: Lang, ladder: boolean): number => forLang(ladder ? LADDER_LINE_WORDS : LINE_MAX_WORDS, lang);

/** A lineProblems finding about a line over its words: a storyboard's fix that leaves one is told to the owner, never a lost film. */
export const isLong = (problem: string): boolean => problem.includes("spoken words: split it");

/** Empty list = the lines pass. */
export function lineProblems(lines: readonly FilmLine[], lang: Lang, ladder = false): string[] {
  const out: string[] = [];
  const max = lineMax(lang, ladder);
  for (const l of lines) {
    const n = wordCount(l.say ?? l.text);
    if (n > max) out.push(`Line ${l.id} has ${n} spoken words: split it or cut it to ${max} or fewer.`);
  }
  const re = lang === "en" ? OPENER_EN : OPENER_TA;
  if (ladder) {
    let run = 0;
    for (const l of lines) {
      run = re.test(fold(l.text)) ? run + 1 : 0;
      if (run === LADDER_OPENER_RUN + 1) out.push(`Line ${l.id} is the ${run}th in a row to start with But or So: let at least one line in every ${LADDER_OPENER_RUN + 1} start another way (what you do, the part's name, a question).`);
    }
  } else if (lines.length >= OPENER_MIN_LINES) {
    const opened = lines.filter((l) => re.test(fold(l.text))).length;
    if (opened > lines.length * OPENER_SHARE) out.push(`${opened} of ${lines.length} lines start with But or So (${lang === "en" ? "But/So" : "ஆனா/அதனால/சோ"}): vary the links (a question, "now", "the same way") so at most ${Math.floor(lines.length * OPENER_SHARE)} do.`);
  }
  const cta = callToAction(lines);
  if (cta) out.push(`The narration has a call to action ("${cta}"): end on the payoff.`);
  return out;
}
