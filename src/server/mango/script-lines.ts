import { wordCount, type Lang } from "@/server/core/lang";
import type { FilmLine } from "./voice";

// Checks on the spoken lines that every explainer, ladder and retold version shares. The AI drifts on these three: long
// written sentences, "But… So…" on every line (it reads as a template), and asking viewers to subscribe.

/** The most spoken words in one line. Tamil words carry more, so its lines hold fewer. */
export const LINE_MAX_WORDS = { en: 14, ta: 11 } as const;
/** The share of lines that may open with But or So. */
export const OPENER_SHARE = 0.4;
/** Below this many lines the opener share is not checked: two "So" lines in a short script are fine. */
export const OPENER_MIN_LINES = 8;

const maxWords = (lang: Lang): number => (lang === "en" ? LINE_MAX_WORDS.en : LINE_MAX_WORDS.ta);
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

/** Empty list = the lines pass. */
export function lineProblems(lines: readonly FilmLine[], lang: Lang): string[] {
  const out: string[] = [];
  const max = maxWords(lang);
  for (const l of lines) {
    const n = wordCount(l.say ?? l.text);
    if (n > max) out.push(`Line ${l.id} has ${n} spoken words: split it or cut it to ${max} or fewer.`);
  }
  if (lines.length >= OPENER_MIN_LINES) {
    const re = lang === "en" ? OPENER_EN : OPENER_TA;
    const opened = lines.filter((l) => re.test(fold(l.text))).length;
    if (opened > lines.length * OPENER_SHARE) out.push(`${opened} of ${lines.length} lines start with But or So (${lang === "en" ? "But/So" : "ஆனா/அதனால/சோ"}): vary the links (a question, "now", "the same way") so at most ${Math.floor(lines.length * OPENER_SHARE)} do.`);
  }
  const cta = callToAction(lines);
  if (cta) out.push(`The narration has a call to action ("${cta}"): end on the payoff.`);
  return out;
}
