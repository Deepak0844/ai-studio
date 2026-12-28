import { describe, expect, it } from "vitest";
import { callToAction, hardWords, lineProblems } from "@/server/mango/script-lines";
import { TAMIL_EXAMPLES, tamilNotes, tamilSpoken } from "@/server/mango/tamil-lines";

const L = (lines: string[]) => lines.map((text, i) => ({ id: `n${i + 1}`, text }));
const notes = (...lines: string[]) => tamilNotes(L(lines)).map((n) => `${n.line}: ${n.wrong}`).join("\n");

describe("tamilNotes", () => {
  it("finds book Tamil and says the everyday word", () => {
    expect(notes("அந்த உலோகம் உருகி, அழுத்தம் குறையும்.")).toMatch(/n1: book Tamil.*அழுத்தம்" \(say pressure\).*உலோகம்" \(say metal\)/);
    expect(notes("அது சுத்துகிறது.")).toContain("spoken ending");
    expect(notes("உருளைக்கிழங்கு வேகுது.", "Current போனா fan நிக்கும்.")).toBe("");
  });
  it("finds English words in Tamil letters, once for the whole script", () => {
    const found = notes("பாட்டிலுக்கு வெளிய தண்ணி ஏன் வருது?", "ஃபேன் சுத்துது, டேங்க் நிறையுது.", "சோ, ப்ராப்ளம் முடிஞ்சுது.");
    for (const word of ["பாட்டிலுக்கு", "ஃபேன்", "டேங்க்", "சோ", "ப்ராப்ளம்"]) expect(found).toContain(word);
    expect(found.split("\n")).toHaveLength(1);
  });
  it("leaves Tamil words that look alike", () => {
    expect(notes("பக்கத்துல ஒரு டப்பா, டக்குனு எடுத்து கரண்டியால கலக்குங்க.", "கார்த்திக் காரமா சாப்பிட்டான்.")).toBe("");
  });
  it("finds a sentence that is too long, not a line of two short ones", () => {
    const five = "நீங்க இப்போ மெதுவா கீழ பாருங்க";
    expect(notes(`${five} அப்புறம் ${five}.`)).toContain("a sentence of 11 words");
    expect(notes(`${five}. அப்புறம் ${five}.`)).toBe("");
  });
  it("finds a script that joins everything on அதனால", () => {
    expect(notes(...Array.from({ length: 4 }, () => "அதனால மூடிய போடுங்க."))).toContain("4 lines start with அதனால or So");
    expect(notes(...Array.from({ length: 3 }, () => "அதனால மூடிய போடுங்க."))).toBe("");
  });
  it("finds a viewer called both நீ and நீங்க, but lets a character say நீ", () => {
    expect(notes("நீ கீழ போயிடுவ.", "நீங்க என்ன பண்ணுவீங்க?")).toContain("நீ in one line and நீங்க in another");
    expect(notes("ராஜா சொன்னாரு, \"நீ யாரு?\"", "நீங்க என்ன பண்ணுவீங்க?")).toBe("");
  });
  it("leaves the owner's own opening line", () => {
    expect(tamilNotes(L(["உலோகம் உருகுது."]), { hook: "உலோகம் உருகுது." })).toEqual([]);
  });
  it("reaches the script editor through hardWords", () => {
    expect(hardWords(L(["உலோகம் உருகுது."]), "ta", { topic: "x" })).toHaveLength(1);
  });
});

it("gives the voice டேட்டா for data, and leaves every other word", () => {
  expect(tamilSpoken("Server down ஆனா, databaseல இருந்து dataவ எடுக்க முடியாது.")).toBe("Server down ஆனா, டேட்டாபேஸ்ல இருந்து டேட்டாவ எடுக்க முடியாது.");
  expect(tamilSpoken("metadata bottleக்கு")).toBe("metadata bottleக்கு");
});

describe("the Tamil examples", () => {
  const lines = L(TAMIL_EXAMPLES.split("\n").filter((l) => /\p{Script=Tamil}/u.test(l)));
  it("follow every rule the app holds a script to", () => {
    expect(lines.length).toBeGreaterThan(15);
    expect(tamilNotes(lines)).toEqual([]);
    expect(lineProblems(lines, "ta", true)).toEqual([]);
  });
});

it("asking to like, share or follow is found in English letters too", () => {
  for (const text of ["Like பண்ணுங்க!", "உங்க friendsக்கு share பண்ணுங்க", "Subscribe பண்ணுங்க", "லைக் பண்ணுங்க"]) expect(callToAction(L([text]))).toBe(text);
  expect(callToAction(L(["Current போனா என்ன பண்ணுங்க?"]))).toBeUndefined();
});
