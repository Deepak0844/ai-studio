import { wordCount } from "@/server/core/lang";
import type { FilmLine } from "./voice";

// How a Tamil script sounds, for the script editor: a request for an edit, never a failed film. From the study of
// 2026-12-28 (Decrypt Stories, PivotAndPinion, Error Makes Clever, and our own six Tamil films).

const START = "(?<![\\p{L}\\p{M}])", END = "(?![\\p{L}\\p{M}])";
const word = (stem: string) => new RegExp(`${START}(?:${stem})[\\p{L}\\p{M}]*`, "u");
const whole = (w: string) => new RegExp(`${START}(?:${w})${END}`, "u");

/** Written or textbook Tamil, each with what people say. Only words that have no everyday meaning of their own. */
const BOOK_WORDS: ReadonlyArray<[RegExp, string]> = [
  [word("அழுத்தம்|அழுத்தத்"), "pressure"],
  [word("உலோக"), "metal"],
  [word("உருளை(?!க்?கிழங்)"), "cylinder, or what it looks like"],
  [word("சுருள்"), "coil"],
  [word("அடைப்பான்"), "plug or valve"],
  [word("வெப்பநிலை"), "temperature or சூடு"],
  [word("மின்சார"), "current"],
  [word("இயந்திர"), "machine"],
  [word("எரிபொருள்"), "fuel, or petrol, diesel or gas"],
  [word("தொழில்நுட்ப"), "technology"],
  [word("கணினி"), "computer"],
  [word("மின்கல"), "battery"],
  [word("தரவு"), "data"],
  [word("நிரல்"), "code or program"],
  [word("வழிமுறை"), "algorithm or steps"],
  [word("சேவையக"), "server"],
  [word("தடிமன"), "கெட்டியான or thick"],
  [whole("மற்றும்"), "-உம், or அப்புறம்"],
  [whole("எனவே|ஆகையால்|ஆகவே"), "So"],
  [whole("ஆனால்"), "ஆனா"],
  [whole("என்று"), "-னு"],
  [new RegExp(`(?:கிறது|கின்றன|கிறார்கள்)${END}`, "u"), "the spoken ending (-ுது, -றாங்க)"],
  [whole("இருந்தது|உள்ளது|உள்ளன"), "இருந்துச்சு or இருக்கு"],
];

/** English words the AI has written in Tamil letters: the voice then says b as p and g as k (பாட்டில் is also "in the song"). */
const ENGLISH_IN_TAMIL = [
  // Tamil has no word that starts with ஃ, with two consonants, or with ட (but for a few sounds and டப்பா), and no ஃப.
  new RegExp(`${START}(?:ஃ|[க-ஹ]்[க-ஹ]|ட(?!க்|ம|ப்பா|ண்))[\\p{L}\\p{M}]*`, "u"),
  /[\p{L}\p{M}]*ஃப[\p{L}\p{M}]*/u,
  word("பாட்டில|கேஸ|பம்ப|பட்டன|பஸ|பைக|பைப|மோட்டார|மோட்டர|இன்ஜின|பிஸ்டன|சிலிண்டர|வால்வ|குக்கர|பிரஷர|பிரேக|பிளேட|விசில|மிக்சி|கெபாசிட்டர|கரண்ட(?!ி)|சுவிட்ச|வெயிட்ட|லூப|சர்வர|லிஸ்ட|சர்ச|பைனரி|கிச்சன|ரூம|சப்மரின|ஓவர்லோட|கம்ப்யூட்டர|ஆல்கரி|பேட்டரி|ரப்பர|சீலிங|ஜார"),
  whole("சோ"),
];

/** English words the voice says wrong in English letters too, each as it must get them ("data" comes out as தாத்தா, grandfather).
 *  Only the voice gets these; the captions keep the script's word. Add a word only after hearing both spellings. */
const FOR_THE_VOICE: ReadonlyArray<[RegExp, string]> = [
  [/(?<![a-z])database(?![a-z])/giu, "டேட்டாபேஸ்"],
  [/(?<![a-z])data(?![a-z])/giu, "டேட்டா"],
];
/** A Tamil line as the voice gets it. */
export const tamilSpoken = (text: string): string => FOR_THE_VOICE.reduce((t, [re, say]) => t.replace(re, say), text);

/** Most words in one spoken sentence: Decrypt Stories' longest is 10. */
export const TAMIL_SENTENCE_WORDS = 10;
/** The most lines that may join on அதனால or So before it reads as a template (our cooker film had 7 in 20 lines). */
export const TAMIL_SO_LINES = 3;
const SO = /^(?:அதனால|அதனால்|சோ|so)(?=[\s,]|$)/iu;
const QUOTED = /["“”'‘’][^"“”]*["“”'‘’]/gu;
const YOU_CLOSE = new RegExp(`${START}(?:நீ|உன்|உன்னோட|உனக்கு|உன்ன)${END}`, "u");
const YOU_POLITE = new RegExp(`${START}(?:நீங்க|உங்க|உங்களோட|உங்களுக்கு|உங்கள)${END}`, "u");

export interface LineNote { line: string; wrong: string; show: string }

/** What does not sound like people talking, one note a line, then the notes on the whole script. The owner's opening line stays. */
export function tamilNotes(lines: readonly FilmLine[], o: { hook?: string } = {}): LineNote[] {
  const hook = o.hook?.normalize("NFC") ?? "";
  const own = lines.map((l) => ({ id: l.id, text: l.text.normalize("NFC").trim() })).filter((l) => !hook.includes(l.text));
  const notes = own.flatMap(({ id, text }): LineNote[] => {
    const wrong: string[] = [];
    const book = BOOK_WORDS.flatMap(([re, plain]) => { const m = re.exec(text); return m ? [`"${m[0]}" (say ${plain})`] : []; });
    if (book.length) wrong.push(`book Tamil nobody says aloud: ${book.join(", ")}`);
    const long = text.split(/(?<=[.?!…])\s+/u).map(wordCount).find((n) => n > TAMIL_SENTENCE_WORDS);
    if (long) wrong.push(`a sentence of ${long} words, hard to follow by ear`);
    return wrong.length ? [{ line: id, wrong: wrong.join("; "), show: `the same line as a person says it to a friend: everyday words, no sentence over ${TAMIL_SENTENCE_WORDS} words. A name, or a Tamil word that only looks like one of these, stays` }] : [];
  });
  const english = [...new Set(own.flatMap((l) => ENGLISH_IN_TAMIL.flatMap((re) => [...l.text.matchAll(new RegExp(re, "gu"))].map((m) => m[0]))))];
  if (english.length) notes.push({ line: "the whole script", wrong: `English words in Tamil letters, which the voice says wrong (பாட்டில் sounds like "in the song"): ${english.slice(0, 30).join(", ")}`, show: 'every English word in English letters, in all lines, with its Tamil ending joined on: "bottleக்கு", "metalல"' });
  const so = own.filter((l) => SO.test(l.text)).length;
  if (so > TAMIL_SO_LINES) notes.push({ line: "the whole script", wrong: `${so} lines start with அதனால or So, so it sounds like a template`, show: `at most ${TAMIL_SO_LINES} of them. Join the others another way: "Fix ரொம்ப simple.", "இதுக்கு என்ன பண்ணலாம்?", "இப்போ", or just say what you do` });
  const said = own.map((l) => l.text.replace(QUOTED, " "));
  if (said.some((t) => YOU_CLOSE.test(t)) && said.some((t) => YOU_POLITE.test(t))) notes.push({ line: "the whole script", wrong: "the viewer is called நீ in one line and நீங்க in another", show: "நீங்க, உங்க and the -ங்க endings in every line" });
  return notes;
}

/** Worked scripts for their sound only, one for each kind of film. Their facts are plain and were checked by sum. Never test the app on these topics. */
export const TAMIL_EXAMPLES = `Examples of the Tamil (different topics; take how they talk, never their words, facts or number of lines):
A machine:
Cooker மூடிய முழுசா அடைச்சுட்டா என்ன ஆகும் தெரியுமா?
உள்ள steam சேர சேர, pressure ஏறிக்கிட்டே போகும்.
சாதா பாத்திரம்னா, அந்த pressureக்கு நெளிஞ்சிடும்.
Fix ரொம்ப simple. கெட்டியான metalல பண்ணிடலாம்.
ஆனா steam வெளிய போக வழியே இல்லையே?
மூடில ஒரு சின்ன ஓட்டை போட்டு, மேல ஒரு weight வைங்க.
Pressure அதிகமானா, அந்த weight மேல எழும்பி steam வெளிய வரும்.
அதான் நீங்க கேக்குற அந்த whistle சத்தம்.
An everyday thing explained:
மண் பானைல தண்ணி எப்படி ஜில்லுனு இருக்கு? Current கூட இல்லையே.
பானைல கண்ணுக்கே தெரியாத குட்டி குட்டி ஓட்டை இருக்கு.
அது வழியா தண்ணி கொஞ்சம் கொஞ்சமா வெளிய கசியும்.
அந்த ஈரம் காத்துல காயும்போது, பானையோட சூட்டையும் எடுத்துட்டு போயிடும்.
வேர்த்த உடம்புல fan காத்து பட்டா ஜில்லுனு இருக்குல்ல? அதே கதைதான்.
Code:
ஆயிரம் பேர் இருக்கற contact listல, ஒரு name எப்படி டக்குனு தேடுவீங்க?
ஒவ்வொண்ணா பாத்தா, ஆயிரம் தடவை check பண்ணணும்.
ஆனா list already sort ஆகி இருக்குல்ல? நேரா நடுவுல போங்க.
நீங்க தேடுற name அதுக்கு முன்னாடி வருமா? பின்னாடி பாதிய தூக்கி போட்டுடுங்க.
ஒவ்வொரு stepலயும் பாதி பாதியா கொறையும்.
பத்தே stepல name கிடைச்சிடும். இதுக்கு பேரு binary search.`;
