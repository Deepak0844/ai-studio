import { describe, expect, it } from "vitest";
import { mapToScript } from "@/server/core/alignment";
import { soundKey, tamilWordProblem } from "@/server/core/tamil-check";

// Texts of real takes (2026-12-28): the line sent to the voice, and what speech-to-text heard.
const COOKER = "ஆனா அவ்ளோ அழுத்தம், மெல்லிசான பாத்திரத்த நெளிச்சு உருவத்தயே மாத்திடும்.";
const COOKER_HEARD = "ஆனா அவ்வளவு அழுத்தம் மெல்லிசான பாத்ரத்தை நிழிச்சு உருவத்தையே மாத்திடும்.";
const SEARCH = "நீங்க தேடுற name அதுக்கு முன்னாடி வருமா?";

describe("soundKey", () => {
  it("is the same for an English word in English and in Tamil letters", () => {
    for (const [en, ta] of [["server", "சர்வர்"], ["binary", "பைனரி"], ["check", "செக்"], ["gas", "கேஸ்"], ["phone", "ஃபோன்"]] as const) expect(soundKey(en)).toBe(soundKey(ta));
  });
});

describe("tamilWordProblem", () => {
  it("passes a good take, however speech-to-text spells it", () => {
    expect(tamilWordProblem([COOKER], COOKER_HEARD)).toBeNull();
    expect(tamilWordProblem(["ஒவ்வொரு stepலயும் பாதி பாதியா கொறையும்."], "ஒவ்வொரு ஸ்டெப்லையும் பாதி பாதியா குறையும்")).toBeNull();
  });
  it("catches words the voice skipped", () => {
    expect(tamilWordProblem([SEARCH], "அதுக்கு முன்னாடி வருமா")).toMatch(/^wrong words/);
  });
  it("catches words the voice added, and another line", () => {
    expect(tamilWordProblem(["சோ, நேரா நடுவுல போங்க."], "சோ நேரா நடுவுல போங்க நீங்க தேடுற நேம்")).toMatch(/^wrong words/);
    expect(tamilWordProblem([COOKER], "பாட்டிலுக்கு வெளிய தண்ணி ஏன் வருது")).toMatch(/^wrong words/);
  });
  it("says so when nothing was heard", () => expect(tamilWordProblem([COOKER], " ")).toBe("no words were heard"));
  it("does not take a number heard as digits for a skipped word", () => {
    expect(tamilWordProblem(["தண்ணி சூடு நூறு இல்ல, கிட்டத்தட்ட நூத்தி இருவது டிகிரி வரைக்கும் போகும்."], "தண்ணிசூடு நூறு இல்ல. கிட்டத்தட்ட 120 டிகிரி வரைக்கும் போகும்.")).toBeNull();
  });
});

describe("mapToScript with Tamil", () => {
  it("puts an English word's time on the script's spelling, past a word that was not heard", () => {
    const heard = [["சர்வர்", 0, 0.4], ["ஆனா", 0.8, 1], ["டேட்டா", 1, 1.4], ["வராது", 1.4, 1.8]].map(([word, startS, endS]) => ({ word: String(word), startS: Number(startS), endS: Number(endS), p: 1 }));
    const { words } = mapToScript(["server", "down", "ஆனா,", "data", "வராது."], heard, 1.8);
    expect(words.map((w) => w.word)).toEqual(["server", "down", "ஆனா,", "data", "வராது."]);
    expect(words[0]!.startS).toBe(0);
    expect(words[3]!.startS).toBe(1);
  });
});
