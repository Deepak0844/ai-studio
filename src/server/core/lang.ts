// Doc 02 language rules, ported from the old lang.py. Pure: no IO. Speaking rates are planning estimates (words per
// second); Indic words are longer, so fewer fit in a second. The word range scales the English 60-150 (~100) short.

export const LANGS = ["en", "hi", "ta", "te", "ml", "kn"] as const;
export type Lang = (typeof LANGS)[number];

const INFO: Record<Lang, { name: string; script: string; wps: number }> = {
  en: { name: "English", script: "Latin", wps: 2.7 },
  hi: { name: "Hindi", script: "Devanagari", wps: 2.8 },
  ta: { name: "Tamil", script: "Tamil", wps: 2.0 },
  te: { name: "Telugu", script: "Telugu", wps: 2.1 },
  ml: { name: "Malayalam", script: "Malayalam", wps: 1.8 },
  kn: { name: "Kannada", script: "Kannada", wps: 2.1 },
};
const EN_WPS = INFO.en.wps;

export function isLang(x: unknown): x is Lang {
  return typeof x === "string" && (LANGS as readonly string[]).includes(x);
}

/** Spoken words: split on whitespace. A \w-style regex drops Indic combining vowel signs and would miscount. */
export function wordCount(text: string): number {
  return text.split(/\s+/u).filter(Boolean).length;
}

/** Spoken words per second at the language's normal pace. */
export const langName = (lang: Lang): string => INFO[lang].name;
/** Spoken words a Short aims for in English: about 45 s at the usual pace (the old 100 gave about 35 s on the local voice). */
export const SHORT_TARGET_WORDS = 120;
export const speakingRate = (lang: Lang): number => INFO[lang].wps;

export function wordRange(lang: Lang, speakingRate: number = INFO[lang].wps): { min: number; max: number } {
  if (!(speakingRate > 0) || !Number.isFinite(speakingRate)) throw new Error("speakingRate must be a positive number");
  const f = speakingRate / EN_WPS;
  return { min: Math.round(60 * f), max: Math.round(150 * f) };
}

/** Without this the AI writes formal book Tamil, which sounds stiff when a voice reads it. */
export const SPOKEN_TAMIL =
  "Write Tamil as people talk today at home (பேச்சுத் தமிழ்), never formal written Tamil (செந்தமிழ்). " +
  "Use spoken endings: இருந்துச்சு not இருந்தது, போயிட்டாரு not சென்றார், பாத்தான் not பார்த்தான், காலைல not காலையில், வீட்டுக்குள்ள not வீட்டிற்குள். " +
  "People speak Tamil mixed with English (Tanglish), whatever the topic. Keep the English word wherever they really say it in English: technical parts and machines (engine, piston, motor), code (server, list, sort) and everyday words (problem, pressure, current, so), and never use the book word instead (pressure not அழுத்தம், metal not உலோகம், coil not சுருள்). An English action takes பண்ணு or ஆகு: check பண்ணுங்க, sort ஆகி இருக்கு. Use the Tamil word where people really say that one (தண்ணி, காத்து, சூடு). " +
  "Write every English word in English letters with its Tamil ending joined on (bottleக்கு, stepலயும், pressureஐ), never in Tamil letters: the voice reads பாட்டில் as \"in the song\". Every Tamil word, and every Indian name, stays in Tamil letters. " +
  "Short sentences, 5 or 6 words mostly and never over 10. Talk to the viewer as நீங்க in every line. Do not start line after line with அதனால or So. " +
  "This applies to the narration, the captions and the moral.";

/** The same for English: without it the AI writes essay sentences, which sound read out rather than told. */
export const SPOKEN_ENGLISH =
  "Write English as a person tells it aloud to a friend, never as an essay. " +
  "Write simple global English that a viewer in any country follows on the first listen: common words, neutral spelling, no slang, no idioms (not \"piece of cake\", \"hit the road\"), no US-only or UK-only references (states, sports, holidays, brands). Give sizes and distances in metric units (meters, kilometers, kilograms), converted correctly from the sourced figure; add the US unit only if the source is American and the number matters. Where US and UK words differ, pick the plainer word both know. " +
  "Use contractions (it's, don't, they'd) and short everyday words (so, not therefore; use, not utilize). " +
  "The listener lives in India, learned English at school and hears each line once: the plainest word always wins (push, not shove; pull, not yank or tug; break, not snap; hit, not slam; stop, not jam), in normal order, who then does what (\"the piston goes down\", not \"down goes the piston\"). " +
  "Write for anyone, including a child: plain words a 12-year-old knows, no jargon or textbook terms (if a real part name is needed, say it once with what it does, like \"a pump, it pushes the water up\"). " +
  "Keep sentences short and mix their lengths, with one idea in each, and leave no words out to sound clever (\"The thin rope stops, but the lift is still falling\", not \"The thin rope stops, you don't\"). " +
  "Put a comma or a full stop where a speaker would breathe, and \"...\" only for a real pause before a turn. A \"?\" or \"!\" where the speaker would really ask or be surprised, so the voice does not read flat. " +
  "In a story, let the characters speak a short line or two in quotes. " +
  "Read every line aloud in your head: if nobody would say it, rewrite it.";

/** The spoken-style rule a film language is written under; the other languages have none. */
export function spokenRule(lang: Lang): string {
  return lang === "en" ? SPOKEN_ENGLISH : lang === "ta" ? SPOKEN_TAMIL : "";
}

export function draftInstruction(lang: Lang): string {
  if (lang === "en") return SPOKEN_ENGLISH;
  const { name, script } = INFO[lang];
  const { min, max } = wordRange(lang);
  const target = Math.round((SHORT_TARGET_WORDS * INFO[lang].wps) / EN_WPS);
  return (
    `LANGUAGE: write ALL viewer-facing text (narration, on-screen words, the title) in ${name} using the ${script} script. ` +
    `Keep beat ids and file names in English. Aim for about ${target} spoken words (${min}-${max}); ${name} words are longer than English ones. ` +
    `${lang === "ta" ? "" : "Do not transliterate into Latin letters. "}Evidence claim text may be written in English.` +
    (spokenRule(lang) ? ` ${spokenRule(lang)}` : "")
  );
}
