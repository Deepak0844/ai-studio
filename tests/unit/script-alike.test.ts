import { describe, expect, it } from "vitest";
import { alikeNotes, mostAlike } from "@/server/mango/script-alike";

const SAY: Record<string, string> = { B: "But it slips.", S: "So, you add a hook.", s: "So it holds.", N: "Now it stays.", I: "If you pull a rope, you have a lift.", Y: "You step in.", "?": "Where does it go?", o: "The belt turns." };
/** Lines with the same openings, in order, as a script the app really wrote. */
const script = (kinds: string) => [...kinds].map((k, i) => ({ id: `n${i + 1}`, text: SAY[k]! }));
const past = (topic: string, kinds: string) => ({ topic, lines: script(kinds) });

// Our own scripts of 2026-12-07 to 2026-12-27.
const ESCALATOR = "IIBsBsBsBsoBsoo", MIXER = "IIBsBsBsBsoBsoooo", TUNNEL = "?IBsoBsBsBsBsBsoo", SKYBRIDGE = "YoSNBSBoSoNBSoNo", TOILET = "YSBYBoSoBSoBoSoos", USB = "Y??oosoBsooooN?Noooosooooo";

describe("mostAlike", () => {
  it("finds the earlier film told the same way: the escalator script after the mixer truck", () => {
    expect(mostAlike(script(ESCALATOR), [past("sea tunnel", TUNNEL), past("mixer truck", MIXER)])).toMatchObject({ topic: "mixer truck", pct: 75 });
  });
  it("says nothing for the recent films, which share only the ladder's own beat", () => {
    expect(mostAlike(script(TOILET), [past("skybridge", SKYBRIDGE), past("usb", USB)])).toBeNull();
    expect(mostAlike(script(USB), [past("tunnel", TUNNEL), past("escalator", ESCALATOR)])).toBeNull();
  });
  it("does not call two films alike for plain lines they share", () => {
    expect(mostAlike(script("oooooooooo"), [past("x", "oooooooooo")])).toBeNull();
  });
  it("says nothing with no earlier film, or a script too short to judge", () => {
    expect(mostAlike(script(ESCALATOR), [])).toBeNull();
    expect(mostAlike(script("IBSB"), [past("x", "IBSB")])).toBeNull();
  });
});

describe("alikeNotes", () => {
  it("asks the script editor for another telling, keeping the order of problems and the facts", () => {
    const [n] = alikeNotes(script(ESCALATOR), "en", [past("mixer truck", MIXER)]);
    expect(n!.line).toBe("the whole script");
    expect(n!.wrong).toContain("mixer truck");
    expect(n!.show).toContain("the order of the problems, the fixes and every fact stay");
  });
  it("is for English only: the openings it reads are English words", () => {
    expect(alikeNotes(script(ESCALATOR), "ta", [past("mixer truck", MIXER)])).toEqual([]);
  });
});
