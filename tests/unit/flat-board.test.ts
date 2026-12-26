import { describe, expect, it } from "vitest";
import { FLAT_MAX_SHOTS, flatLimits, flatLineStarts, flatNotes, flatPictures, flatProblems, flatTimes, parseFlatBoard } from "@/server/mango/flat-board";
import { parseStoryboard } from "@/server/mango/storyboard";

const cast = [{ name: "Pip", what: "a small round sparrow", colors: "brown, cream belly", keeps: "one bent tail feather" }];
const shot = (id: string, lines: string[], o: object = {}) => ({ id, lines, kind: "scene", framing: "wide", where: "a garden wall", shows: "Pip on the wall", start: "Pip looks up", action: "a drop falls", end: "Pip is wet", why: "rain falls from the cloud", cast: ["Pip"], word: "drop", headline: "", labels: ["Rain"], learns: "rain makes Pip wet", ...o });
const board = (shots: object[], o: object = {}) => JSON.stringify({ form: "flat", topic: "rain", cast, shots, ...o });
const good = board([shot("s01", ["n01"]), shot("s02", ["n02", "n03"])]);
const ids = ["n01", "n02", "n03"];

describe("reading a 2D storyboard", () => {
  it("reads one, and is never taken for a Cutaway one", () => {
    const b = parseFlatBoard(good)!;
    expect(b).toMatchObject({ form: "flat", topic: "rain", cast });
    expect(b.shots.map((s) => s.lines)).toEqual([["n01"], ["n02", "n03"]]);
    expect(b).not.toHaveProperty("faults");
    expect(parseStoryboard(good)).toBeNull();
    const cutaway = JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, shots: [{ id: "s01", line: "n01", type: "cutaway", place: "sea", shows: "x", moves: ["flow"], causes: "y", parts: [], headline: "", labels: [], learns: "z" }] });
    expect(parseStoryboard(cutaway)).not.toBeNull();
    expect(parseFlatBoard(cutaway)).toBeNull();
  });
  it("leaves out a wrong or empty optional field with a note, and never loses the storyboard over it", () => {
    const b = parseFlatBoard(board([shot("s01", ["n01"], { framing: "bird's eye", feeling: null, jump: "", word: "two words", labels: null, cast: ["Pip", "Rex"] })]))!;
    expect(b.shots[0]).not.toHaveProperty("framing");
    expect(b.shots[0]).not.toHaveProperty("feeling");
    expect(b.shots[0]).not.toHaveProperty("jump");
    expect(b.shots[0]).toMatchObject({ labels: [], cast: ["Pip"] });
    expect(b.faults).toEqual([expect.stringMatching(/^s01 framing is "bird's eye"/), expect.stringMatching(/^s01 word is "two words"/), expect.stringMatching(/^s01 names Rex, who is not in the cast/)]);
    // stored and read again, the notes are still there, once
    expect(parseFlatBoard(JSON.stringify(b))!.faults).toEqual(b.faults);
  });
  it("takes one line given as text, colours given as a list, and only the first labels", () => {
    const b = parseFlatBoard(board([shot("s01", [], { lines: "n01", labels: ["a", "b", "c", "d"] })], { cast: [{ ...cast[0], colors: ["brown", "cream"] }] }))!;
    expect(b.shots[0]).toMatchObject({ lines: ["n01"], labels: ["a", "b", "c"] });
    expect(b.cast[0]!.colors).toBe("brown, cream");
  });
});

describe("what the app checks free", () => {
  it("passes a right one", () => { expect(flatProblems(good, ids)).toEqual([]); });
  it("says why a file cannot be read", () => {
    expect(flatProblems(null, ids)[0]).toMatch(/film\/STORYBOARD.json cannot be read: the file is missing/);
    expect(flatProblems("{", ids)[0]).toMatch(/not valid JSON/);
    expect(flatProblems(board([{ id: "s01", lines: ["n01"] }]), ids)[0]).toMatch(/shots\.0\.shows/);
  });
  it("wants every line in exactly one shot, in order", () => {
    const says = (shots: object[]) => flatProblems(board(shots), ids).join(" ");
    expect(says([shot("s01", ["n01"]), shot("s02", ["n02"])])).toMatch(/line n03 has no shot/);
    expect(says([shot("s01", ["n01", "n02"]), shot("s02", ["n02", "n03"])])).toMatch(/line n02 is in 2 shots/);
    expect(says([shot("s01", ["n02"]), shot("s02", ["n01", "n03"])])).toMatch(/not in the order of film\/lines\.json/);
    expect(says([shot("s01", ["n01", "n02", "n03"]), shot("s02", ["n09"])])).toMatch(/s02 names line n09, which is not in film\/lines\.json/);
  });
  it("holds a shot to 3 lines, a film to its most shots, and each name to one shot", () => {
    const four = ["n01", "n02", "n03", "n04"];
    expect(flatProblems(board([shot("s01", four)]), four).join()).toMatch(/s01 holds 4 lines: at most 3/);
    const many = Array.from({ length: FLAT_MAX_SHOTS + 1 }, (_, i) => String(i + 1).padStart(2, "0"));
    expect(flatProblems(board(many.map((n) => shot(`s${n}`, [`n${n}`]))), many.map((n) => `n${n}`)).join()).toMatch(/25 shots: at most 24/);
    expect(flatProblems(board([shot("s01", ["n01"]), shot("s01", ["n02", "n03"])]), ids).join()).toMatch(/two shots are called s01/);
  });
  it("never lets a riddle's answer be read, or its line start, before it is spoken", () => {
    const riddle = { reveal: "n03", answer: "ice" };
    const says = (shots: object[]) => flatProblems(board(shots), ids, { riddle }).join(" ");
    expect(says([shot("s01", ["n01"], { headline: "Is it ICE?" }), shot("s02", ["n02"]), shot("s03", ["n03"], { headline: "Ice" })])).toMatch(/s01 writes the answer \("ice"\) before line n03/);
    expect(says([shot("s01", ["n01"], { labels: ["A nice price"] }), shot("s02", ["n02"]), shot("s03", ["n03"])])).toBe(""); // a word inside a word is not it
    expect(says([shot("s01", ["n01"]), shot("s02", ["n02", "n03"])])).toMatch(/s02 holds the answer line n03 with a line before it/);
  });
});

describe("what goes to the one fix round, never a failed film", () => {
  const lines = ids.map((id) => ({ id, text: "Drop by drop it falls." }));
  const says = (shots: object[], o: object = {}, extra: object = {}) => flatNotes(parseFlatBoard(board(shots, extra))!, lines, o).join(" | ");
  it("has nothing to say about a right one", () => { expect(flatNotes(parseFlatBoard(good)!, lines)).toEqual([]); });
  it("names a shot where nothing is said to change, one framing held three times, and a word nobody says", () => {
    expect(says([shot("s01", ["n01"], { action: "", end: "" }), shot("s02", ["n02", "n03"])])).toMatch(/s01 does not say what changes/);
    expect(says(ids.map((n, i) => shot(`s0${i + 1}`, [n])))).toMatch(/s03 is the third wide shot in a row/);
    expect(says([shot("s01", ["n01"], { word: "thunder" }), shot("s02", ["n02", "n03"])])).toMatch(/s01's word "thunder" is not said in its lines/);
  });
  it("wants a story's main character in the cast", () => {
    expect(says([shot("s01", ids)], { shape: "story" }, { cast: [] })).toMatch(/a story's main character is its first entry/);
    expect(says([shot("s01", ids)], {}, { cast: [] })).not.toMatch(/main character/);
  });
  it("wants a ladder's break and its fix each seen, in shots of their own, and an end that is not only words", () => {
    const turns = { turns: [{ line: "n01", problem: "p", fix: "f", fixLine: "n02" }], payoff: "x" };
    const o = { shape: "ladder", turns };
    expect(says([shot("s01", ["n01", "n02"]), shot("s02", ["n03"])], o)).toMatch(/s01 holds the break \(line n01\) and its fix \(line n02\)/);
    expect(says([shot("s01", ["n01"], { kind: "text" }), shot("s02", ["n02"], { kind: "text" }), shot("s03", ["n03"], { kind: "text" })], o)).toMatch(/s01 shows the break .* s02 shows the fix .* s03 ends the film/);
    expect(says([shot("s01", ["n01"]), shot("s02", ["n02"], { jump: "later" }), shot("s03", ["n03"], { framing: "medium" })], o)).toMatch(/s02 jumps between the break/);
  });
});

describe("when each shot's picture is taken", () => {
  const b = parseFlatBoard(good)!;
  const starts = { n01: 0, n02: 4, n03: 6 };
  it("is the moment the drawing says, inside the shot's own lines", () => {
    expect(flatTimes(b, { s01: 3.2, s02: 8.5 }, starts, 10)).toEqual({ times: [3.2, 8.5], faults: [] });
  });
  it("is near the shot's end, and said, when the drawing gives none or one outside its lines", () => {
    const got = flatTimes(b, { s01: 5 }, starts, 10);
    expect(got.times).toEqual([3.6, 9.4]);
    expect(got.faults).toEqual([expect.stringMatching(/^SHOT s01: .*5 s.*0 to 4 s/), expect.stringMatching(/^SHOT s02: .*no time/)]);
    expect(flatTimes(b, null, starts, 10).times).toEqual([3.6, 9.4]);
  });
  it("reads each line's start from the page, or lays the voice end to end when the page gives none", () => {
    expect(flatLineStarts({ ev: [{ t: 0.5, type: "line", id: "n01" }, { t: 1, type: "pop" }, { t: 4, type: "line", id: "n02" }] }, ["n01", "n02"], { n01: 3, n02: 2 })).toEqual({ starts: { n01: 0.5, n02: 4 }, given: true });
    expect(flatLineStarts({ ev: [{ t: 0, type: "line", id: "n01" }] }, ["n01", "n02"], { n01: 3, n02: 2 })).toEqual({ starts: { n01: 0, n02: 3 }, given: false });
  });
  it("keeps the drawing's own moments when the page gives no line starts, and has the page mended", () => {
    const none = { dur: 12, ev: [] }, voice = { n01: 4, n02: 2, n03: 4 };
    const got = flatPictures(b, { s01: 4.5, s02: 11 }, none, voice);
    expect(got.times).toEqual([4.5, 11]); // the page waits between lines, which the voice alone does not show
    expect(got.faults).toEqual([expect.stringMatching(/^SHOT s01: window\.EV does not give/)]);
    expect(flatPictures(b, { s01: 9, s02: 3 }, none, voice)).toMatchObject({ times: [3.6, 11.2] });
    const said = { dur: 10, ev: ["n01", "n02", "n03"].map((id, i) => ({ type: "line", id, t: [0, 4, 6][i] })) };
    expect(flatPictures(b, { s01: 3.2, s02: 8.5 }, said, voice)).toEqual({ times: [3.2, 8.5], faults: [] });
  });
  it("tells the drawing how long each shot lasts and how much text can be read in it", () => {
    expect(flatLimits(b, { n01: 1, n02: 2, n03: 2.5 })).toEqual([{ id: "s01", lines: ["n01"], seconds: 1, maxChars: 0 }, { id: "s02", lines: ["n02", "n03"], seconds: 4.5, maxChars: 45 }]);
  });
});
