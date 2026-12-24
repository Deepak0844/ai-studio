import { wordCount, type Lang } from "@/server/core/lang";
import type { FilmLine } from "./voice";

// Checks on the spoken lines that every explainer, ladder and retold version shares. The AI drifts on these three: long
// written sentences, "But… So…" on every line (it reads as a template), and asking viewers to subscribe.

/** The most spoken words in one line. Tamil words carry more, so its lines hold fewer. */
export const LINE_MAX_WORDS = { en: 14, ta: 11 } as const;
/** A ladder tells each turn in whole sentences ("So you drop a steel cone in and give it a quarter turn"), so one line may run longer and the average is held. */
export const LADDER_LINE_WORDS = { en: 20, ta: 15 } as const;
export const LADDER_AVERAGE_WORDS = { en: 13, ta: 10 } as const;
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
  /லைக் பண்ணுங்க/u,
  /ஃபாலோ பண்ணுங்க/u,
  /ஷேர் பண்ணுங்க/u,
];

/** The first narration line that asks the viewer to subscribe, like or follow, or undefined. */
export const callToAction = (lines: readonly FilmLine[]): string | undefined => lines.find((l) => CTA.some((re) => re.test(fold(l.text))))?.text;

/** A ladder's own script only: a language version may not split the main film's lines, and its words are longer or shorter. */
export function averageProblems(lines: readonly FilmLine[], lang: Lang): string[] {
  const average = lines.reduce((n, l) => n + wordCount(l.say ?? l.text), 0) / Math.max(1, lines.length);
  const most = forLang(LADDER_AVERAGE_WORDS, lang);
  return average > most + AVERAGE_SLACK ? [`The lines hold ${average.toFixed(1)} words on average: bring that to ${most} or fewer by splitting or cutting the longest ones.`] : [];
}

/** Empty list = the lines pass. */
export function lineProblems(lines: readonly FilmLine[], lang: Lang, ladder = false): string[] {
  const out: string[] = [];
  const max = forLang(ladder ? LADDER_LINE_WORDS : LINE_MAX_WORDS, lang);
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
