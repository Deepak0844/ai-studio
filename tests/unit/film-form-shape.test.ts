import { describe, expect, it } from "vitest";
import { BLENDER_MAX_S, defaultLength, lengthsFor, parseFilmForm, parseFilmRequest, stylesFor } from "@/server/core/film-form";
import { MAX_SECONDS } from "@/server/mango/blender-jobs";
import { briefText, type FilmBrief } from "@/server/mango/prompts";

const asked = { topic: "How a lock works", size: "1080x1920", seconds: [60, 90], lang: "en", channelId: null, requestId: "0198f2a0-0000-7000-8000-000000000001" };
const hook = { text: "If you lock a door with a stick, you have a lock.", formula: "invention-ladder" };

describe("film form: ladder shape", () => {
  it("carries the shape, niche and hook into the brief", () => {
    const r = parseFilmRequest({ ...asked, shape: "ladder", niche: "objects", hook });
    expect(r).toMatchObject({ ok: true, value: { shape: "ladder", niche: "objects", hook } });
  });
  it("a request without them adds only the picture stop every 2D film has", () => {
    const r = parseFilmRequest(asked);
    expect(r).toEqual({ ok: true, value: { ...asked, seconds: [60, 90], checkPictures: true } });
  });
  it("refuses an unknown shape, a 201-character hook, and a hook without the ladder shape", () => {
    expect(parseFilmRequest({ ...asked, shape: "bogus" })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...asked, shape: "ladder", hook: { ...hook, text: "x".repeat(201) } })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...asked, hook })).toEqual({ ok: false, message: "A topic area or a hook needs the ladder shape." });
  });
});

describe("film form: kids story shape", () => {
  it("accepts the story shape and the 15 to 30 second length for it", () => {
    expect(parseFilmRequest({ ...asked, shape: "story", seconds: [15, 30] })).toMatchObject({ ok: true, value: { shape: "story", seconds: [15, 30] } });
  });
  it("refuses 15 to 30 seconds for any other shape, and a hook or niche on a story", () => {
    expect(parseFilmRequest({ ...asked, seconds: [15, 30] })).toEqual({ ok: false, message: "A 15 to 30 second film must be a kids story." });
    expect(parseFilmRequest({ ...asked, shape: "ladder", seconds: [15, 30] })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...asked, shape: "story", niche: "objects" })).toMatchObject({ ok: false });
  });
});

describe("film form fields for the hook", () => {
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ topic: "T", size: "1080x1920", length: "60-90", lang: "en", requestId: asked.requestId, ...o })) f.set(k, v); return f; };
  it("reads the hook fields and ignores a whitespace-only hook", () => {
    expect(parseFilmForm(form({ shape: "ladder", niche: "objects", hookText: hook.text, hookFormula: hook.formula, hookTextEn: "English" }))).toMatchObject({ ok: true, value: { hook: { ...hook, textEn: "English" } } });
    expect(parseFilmForm(form({ hookText: "   ", hookFormula: "x" }))).toMatchObject({ ok: true });
  });
  it("carries the hook's four pictures into the brief, and refuses a plan with one missing", () => {
    const seen = ["A cloth flaps on a fan", "Drops fly off", "It swings wider", "Papers lift"];
    const f = form({ shape: "ladder", hookText: hook.text, hookFormula: hook.formula });
    for (const s of seen) f.append("hookSeen", s);
    const r = parseFilmForm(f);
    expect(r).toMatchObject({ ok: true, value: { hook: { ...hook, seen } } });
    if (r.ok) expect(briefText(r.value)).toContain("at 0 s, A cloth flaps on a fan; at 0.5 s, Drops fly off; at 1.2 s, It swings wider; at 3 s, Papers lift");
    f.append("hookSeen", "one too many");
    expect(parseFilmForm(f)).toMatchObject({ ok: false });
  });
  it("says what is wrong when the hook has no formula", () => {
    expect(parseFilmForm(form({ shape: "ladder", hookText: hook.text, hookFormula: "" }))).toEqual({ ok: false, message: "Pick a hook from the list." });
  });
});

describe("brief text: ladder shape", () => {
  const base: FilmBrief = { topic: "How a lock works", size: "1080x1920", seconds: [60, 90], lang: "en" };
  it("is unchanged for a brief with no shape", () => {
    expect(briefText(base)).not.toMatch(/Script shape|Opening hook/);
  });
  it("asks for the hook, with the topic's search name in the first two lines, when no hook is picked", () => {
    expect(briefText(base)).toContain("common name is said in the first two lines");
    expect(briefText({ ...base, shape: "ladder", niche: "objects", hook })).not.toContain("First narration line:");
  });
  it("names the shape, niche and hook for a ladder", () => {
    const t = briefText({ ...base, shape: "ladder", niche: "objects", hook });
    expect(t).toContain("Script shape: ladder (objects)");
    expect(t).toContain(`Opening hook (use it as the first narration line): ${hook.text}`);
  });
});

describe("film form: quick hook length", () => {
  it("accepts 12 to 18 seconds for an explainer or a ladder", () => {
    expect(parseFilmRequest({ ...asked, seconds: [12, 18] })).toMatchObject({ ok: true, value: { seconds: [12, 18] } });
    expect(parseFilmRequest({ ...asked, shape: "ladder", seconds: [12, 18] })).toMatchObject({ ok: true });
  });
  it("refuses it for a kids story", () => {
    expect(parseFilmRequest({ ...asked, shape: "story", seconds: [12, 18] })).toEqual({ ok: false, message: "A 12 to 18 second film cannot be a kids story." });
  });
});

describe("film form: show me test pictures first", () => {
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ topic: "T", size: "1080x1920", length: "60-90", lang: "en", requestId: asked.requestId, ...o })) f.set(k, v); return f; };
  it("is read for the browser cartoon world", () => {
    expect(parseFilmForm(form({ style: "cartoon-world", checkPictures: "on" }))).toMatchObject({ ok: true, value: { checkPictures: true } });
    expect(parseFilmRequest({ ...asked, style: "cartoon-world", checkPictures: true })).toMatchObject({ ok: true, value: { checkPictures: true } });
  });
  it("is saved as nothing when the box is off, and for Blender, which always stops", () => {
    for (const r of [parseFilmForm(form({ style: "cartoon-world" })), parseFilmRequest({ ...asked, style: "blender-3d", checkPictures: true }), parseFilmRequest({ ...asked, style: "cartoon-world", checkPictures: false })]) {
      if (!r.ok) throw new Error(r.message);
      expect("checkPictures" in r.value).toBe(false);
    }
  });
});

describe("film form: an extra language", () => {
  const cw = { ...asked, style: "cartoon-world", size: "720x1280" };
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ topic: "T", size: "720x1280", length: "60-90", lang: "en", style: "cartoon-world", requestId: asked.requestId, ...o })) f.set(k, v); return f; };
  it("carries one other language and its channel", () => {
    expect(parseFilmRequest({ ...cw, also: [{ lang: "ta", channelId: "UC1" }] })).toMatchObject({ ok: true, value: { also: [{ lang: "ta", channelId: "UC1" }] } });
  });
  it("a request without it, or with an empty list, is exactly what it was before", () => {
    expect(parseFilmRequest({ ...cw, also: [] })).toEqual(parseFilmRequest(cw));
    expect(parseFilmRequest(cw)).not.toHaveProperty("value.also");
  });
  it("refuses the main language again, a second extra language, and another style", () => {
    expect(parseFilmRequest({ ...cw, also: [{ lang: "en", channelId: null }] })).toEqual({ ok: false, message: "Pick the other language for the extra film." });
    expect(parseFilmRequest({ ...cw, also: [{ lang: "ta", channelId: null }, { lang: "ta", channelId: null }] })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...asked, also: [{ lang: "ta", channelId: null }] })).toEqual({ ok: false, message: "An extra language is only available for 3D Cartoon World and Anything in 3D films yet." });
  });
  it("Anything in 3D can ask for the other language too", () => {
    expect(parseFilmRequest({ ...cw, style: "anything-3d", also: [{ lang: "ta", channelId: null }] })).toMatchObject({ ok: true, value: { style: "anything-3d", also: [{ lang: "ta", channelId: null }] } });
  });
  it("reads the hidden field of the form, and says plainly when it is not valid", () => {
    expect(parseFilmForm(form({ also: JSON.stringify([{ lang: "ta", channelId: null }]) }))).toMatchObject({ ok: true, value: { also: [{ lang: "ta", channelId: null }] } });
    expect(parseFilmForm(form({ also: "{nope" }))).toEqual({ ok: false, message: "The extra language did not arrive. Reload the page and try again." });
    expect(parseFilmForm(form({}))).not.toHaveProperty("value.also");
  });
});

describe("film form: long lengths", () => {
  const ids = (style: string, shape: "explain" | "ladder" | "story") => lengthsFor(style, shape).map((l) => l.id);

  it("3D looks offer up to 150 s", () => {
    expect(ids("whiteboard", "explain")).toEqual(["30-60", "60-90", "12-18", "90-120", "120-150"]);
    for (const [style, shape] of [["cartoon-world", "ladder"], ["realistic-3d", "explain"], ["anything-3d", "ladder"]] as const) expect(ids(style, shape)).toEqual(expect.arrayContaining(["90-120", "120-150"]));
    expect(ids("clay", "explain")).toEqual(["30-60", "60-90", "12-18"]);
    expect(ids("whiteboard", "story")).toEqual(["30-60", "60-90", "15-30"]);
  });
  it("the schema accepts a 150 s Cartoon World ladder and still refuses a long stop-motion or kids story film", () => {
    for (const seconds of [[90, 120], [120, 150]]) {
      for (const style of ["whiteboard", "anything-3d", "cartoon-world"]) expect(parseFilmRequest({ ...asked, style, shape: "ladder", seconds }), style).toMatchObject({ ok: true, value: { seconds } });
    }
    const long = { ...asked, seconds: [120, 150] };
    expect(parseFilmRequest({ ...long, style: "clay", pictureBudgetInr: 600 })).toEqual({ ok: false, message: "Films over 90 seconds are not available for stop-motion." });
    expect(parseFilmRequest({ ...long, shape: "story" })).toEqual({ ok: false, message: "A kids story is at most 90 seconds." });
  });
  it("a Blender film stops at 120 s, the most its render job takes", () => {
    expect(ids("blender-3d", "ladder")).toContain("90-120");
    expect(ids("blender-3d", "ladder")).not.toContain("120-150");
    expect(parseFilmRequest({ ...asked, style: "blender-3d", seconds: [120, 150] })).toEqual({ ok: false, message: "A Blender film is at most 120 seconds." });
    expect(defaultLength("ta", "ladder", "blender-3d", "1080x1920")).toBe("30-60");
    expect(BLENDER_MAX_S).toBe(MAX_SECONDS);
  });
  it("defaultLength: 30 to 60 for a tall explainer or ladder, the long slots for a wide one", () => {
    expect(defaultLength("ta", "ladder", "cartoon-world", "1080x1920")).toBe("30-60");
    expect(defaultLength("en", "explain", "anything-3d", "720x1280")).toBe("30-60");
    expect(defaultLength("ta", "ladder", "whiteboard", "1920x1080")).toBe("120-150");
    expect(defaultLength("en", "explain", "whiteboard", "1280x720")).toBe("90-120");
    expect(defaultLength("en", "riddle", "cartoon-world", "1080x1920")).toBe("60-90");
    expect(defaultLength("en", "story", "whiteboard", "1920x1080")).toBe("60-90");
  });
});

describe("film form: Series tease", () => {
  it("tease is allowed on explain and ladder only", () => {
    expect(parseFilmRequest({ ...asked, shape: "ladder", tease: true })).toMatchObject({ ok: true, value: { tease: true } });
    expect(parseFilmRequest({ ...asked, tease: true })).toMatchObject({ ok: true, value: { tease: true } });
    expect(parseFilmRequest({ ...asked, shape: "riddle", tease: true })).toEqual({ ok: false, message: "A series tease needs an explainer or ladder." });
  });
  it("the form's Series box sets tease", () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ topic: "How a lock works", size: "1080x1920", length: "60-90", lang: "en", requestId: asked.requestId, shape: "ladder", tease: "1" })) f.set(k, v);
    const r = parseFilmForm(f);
    expect(r).toMatchObject({ ok: true, value: { tease: true } });
    f.delete("tease");
    expect(parseFilmForm(f)).toMatchObject({ ok: true });
    expect((parseFilmForm(f) as { value: FilmBrief }).value).not.toHaveProperty("tease");
  });
  it("the brief tells the writer to tease the next part", () => {
    const b: FilmBrief = { topic: "t", size: "1080x1920", seconds: [60, 90], lang: "en", shape: "ladder" };
    const line = "End with one line that teases the next part of the same topic as a question the viewer now has. Do not make or promise a date for it.";
    expect(briefText({ ...b, tease: true })).toContain(line);
    expect(briefText(b)).not.toContain(line);
  });
});

describe("film form: algorithm shape", () => {
  const algo = { ...asked, topic: "Binary search", shape: "algorithm", style: "cutaway-3d", seconds: [30, 60] };
  it("is a Cutaway 3D film of 30 to 90 seconds", () => {
    expect(parseFilmRequest(algo)).toMatchObject({ ok: true, value: { shape: "algorithm" } });
    expect(parseFilmRequest({ ...algo, seconds: [60, 90] })).toMatchObject({ ok: true });
    expect(parseFilmRequest({ ...algo, style: "whiteboard" })).toEqual({ ok: false, message: "An algorithm film needs the Cutaway 3D look." });
    for (const seconds of [[12, 18], [90, 120]]) expect(parseFilmRequest({ ...algo, seconds })).toEqual({ ok: false, message: "An algorithm film is 30 to 90 seconds." });
  });
  it("takes no hook, topic area or series tease", () => {
    for (const more of [{ hook }, { niche: "tech" }, { tease: true }]) expect(parseFilmRequest({ ...algo, ...more })).toMatchObject({ ok: false });
  });
  it("suits Cutaway 3D only, 30 to 60 seconds at first", () => {
    expect(stylesFor("algorithm").filter((s) => s.suits).map((s) => s.id)).toEqual(["cutaway-3d"]);
    expect(lengthsFor("cutaway-3d", "algorithm").map((l) => l.id)).toEqual(["30-60", "60-90"]);
    expect(defaultLength("en", "algorithm", "cutaway-3d", "1080x1920")).toBe("30-60");
  });
});
