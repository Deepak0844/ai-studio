import { describe, expect, it } from "vitest";
import { FILM_STYLES, matchesLook, parseFilmRequest, STYLE_SUITS, stylePoster, stylesFor, suitsShape, filmStyle, hasLookGate, isFlat, is3d, isBlender, isCartoonWorld, isOpen3d, isReal3d, isCutaway3d, checksItsLook, longLook } from "@/server/core/film-form";
import { existsSync } from "node:fs";
import { isAnimiStyle } from "@/server/animi/jobs";
import { briefText, PROMPTS } from "@/server/mango/prompts";

const asked = { topic: "How a lock works", size: "1080x1920", seconds: [60, 90], lang: "en", channelId: null, requestId: "0198f2a0-0000-7000-8000-000000000001" };

describe("film styles in the form", () => {
  it("lists the ten picture styles after the first three, in a stable order", () => {
    expect(FILM_STYLES.map((s) => s.id)).toEqual(["iso-infographic", "whiteboard", "blender-3d", "cartoon-world", "anything-3d", "realistic-3d", "cartoon-3d", "cutaway-3d", "scifi-toon", "isometric-picture-book", "rubber-hose", "crayon-book", "risograph", "urban-sketch", "watercolor", "sketchnote", "stick-explainer", "flat-space-explainer", "cel-anime-80s", "midcentury-toon", "crayon-world", "impasto", "colored-pencil", "paper-lantern", "paper-popup", "shadow-puppet", "ink-wash", "papercut-red", "brick-toy", "tilt-shift", "pixel-rpg", "hd-2d", "chalkboard", "history-map", "code-data", "clay", "papercraft", "tin", "felt", "cardboard", "wood", "crochet", "fabric"]);
  });
  it("accepts every listed style and refuses an unknown one", () => {
    for (const s of FILM_STYLES) expect(parseFilmRequest({ ...asked, style: s.id, ...(isAnimiStyle(s.id) && { pictureBudgetInr: 600 }) }), s.id).toMatchObject({ ok: true });
    expect(parseFilmRequest({ ...asked, style: "bogus" })).toMatchObject({ ok: false });
  });
  it("every 2D style tells the drawing run where its code is, and the brief names its label", () => {
    for (const s of FILM_STYLES.filter((x) => !is3d(x.id))) {
      expect(PROMPTS.build(false, s.id as never), s.id).toContain("ref/style/demo");
      expect(briefText({ topic: "T", size: "1080x1920", seconds: [30, 60], lang: "en", style: s.id }).split("\n")[0], s.id).toBe(`Style: ${s.label}`);
    }
  });
  it("the two studio looks are told to copy their toolkit and fetch their fonts", () => {
    const map = PROMPTS.look("history-map");
    for (const f of ["map.js", "draw.js", "cue.js", "world-50m.json", "world-110m.json", "copy_from_ref", "Source Sans 3", "Fraunces", "film/CREDITS"]) expect(map, f).toContain(f);
    const code = PROMPTS.look("code-data");
    for (const f of ["code.js", "draw.js", "cue.js", "copy_from_ref", "JetBrains Mono", "Inter", "Fraunces", "trace("]) expect(code, f).toContain(f);
  });
  it("Code & Data suits a ladder script", () => {
    expect(suitsShape("code-data", "ladder")).toBe(true);
  });
  it("the ten new styles are told to copy the demo's own code and fetch fonts", () => {
    for (const id of ["scifi-toon", "isometric-picture-book", "rubber-hose", "crayon-book", "risograph", "urban-sketch", "watercolor", "sketchnote", "stick-explainer", "flat-space-explainer"] as const) {
      const p = PROMPTS.look(id);
      expect(p, id).toContain("copy them with copy_from_ref into film/");
      expect(p, id).toContain("fetch_font");
    }
  });
});

describe("which styles suit a script type (a hint)", () => {
  it("only names real styles", () => {
    const ids = new Set<string>(FILM_STYLES.map((s) => s.id));
    for (const k of Object.keys(STYLE_SUITS)) expect(ids.has(k), k).toBe(true);
  });
  it("an explainer suits every style and keeps the list order", () => {
    expect(stylesFor("explain").map((s) => s.id)).toEqual(FILM_STYLES.map((s) => s.id));
    for (const s of FILM_STYLES) expect(suitsShape(s.id, "explain")).toBe(true);
  });
  it("a story lists crayon, rubber hose and toon first; a ladder lists the flat and iso styles first; nothing is removed", () => {
    const story = stylesFor("story");
    expect(story.slice(0, 7).map((s) => s.id).sort()).toEqual(["clay", "crayon-book", "crochet", "fabric", "felt", "rubber-hose", "scifi-toon"]);
    expect(story.filter((s) => s.suits)).toHaveLength(7);
    const ladder = stylesFor("ladder");
    expect(ladder.filter((s) => s.suits).map((s) => s.id)).toEqual(expect.arrayContaining(["whiteboard", "sketchnote", "stick-explainer", "flat-space-explainer", "iso-infographic"]));
    expect(ladder[0]!.suits).toBe(true);
    for (const list of [story, ladder]) expect(list.map((s) => s.id).sort()).toEqual(FILM_STYLES.map((s) => s.id).sort());
  });
  it("a style with no character does not suit a story, and an unknown style suits nothing but an explainer", () => {
    expect(suitsShape("flat-space-explainer", "story")).toBe(false);
    expect(suitsShape("risograph", "ladder")).toBe(false);
    expect(suitsShape("bogus", "ladder")).toBe(false);
    expect(suitsShape("bogus", "explain")).toBe(true);
  });
});

describe("the look search", () => {
  const find = (q: string) => FILM_STYLES.filter((s) => matchesLook(s, q)).map((s) => s.id);
  it("an empty search matches every look", () => {
    expect(find("")).toHaveLength(FILM_STYLES.length);
    expect(find("   ")).toHaveLength(FILM_STYLES.length);
  });
  it("matches words in the name or the description, ignoring case, and every word typed must be found", () => {
    expect(find("CARTOON")).toEqual(["blender-3d", "cartoon-world", "cartoon-3d", "scifi-toon", "rubber-hose", "midcentury-toon"]);
    expect(find("picture book")).toEqual(expect.arrayContaining(["crayon-book", "isometric-picture-book"]));
    expect(find("3d")).toEqual(["blender-3d", "cartoon-world", "anything-3d", "realistic-3d", "cartoon-3d", "cutaway-3d", "crayon-world"]);
    expect(find("blender")).toEqual(["blender-3d", "cartoon-world"]); // its note compares itself with Blender
    expect(find("sketch")).toEqual(expect.arrayContaining(["urban-sketch", "sketchnote"]));
    expect(find("cartoon zzzz")).toEqual([]);
  });
  it("every look has a short description and a sample frame that exists", () => {
    for (const s of FILM_STYLES) {
      expect(s.note.length, s.id).toBeGreaterThan(5);
      expect(existsSync(`public${stylePoster(s.id)}`), s.id).toBe(true);
    }
  });
});


describe("the two 3D looks", () => {
  it("are told apart: one drawn by Blender, one in the browser, both 3D", () => {
    expect(filmStyle("cartoon-world")).toMatchObject({ label: "3D Cartoon World (Mango)", note: "People and places, tall only, quicker than Blender" });
    expect([isBlender("blender-3d"), isBlender("cartoon-world"), isBlender("whiteboard")]).toEqual([true, false, false]);
    expect([isCartoonWorld("cartoon-world"), isCartoonWorld("blender-3d"), isCartoonWorld(undefined)]).toEqual([true, false, false]);
    expect([is3d("blender-3d"), is3d("cartoon-world"), is3d("whiteboard"), is3d(undefined)]).toEqual([true, true, false, false]);
    expect(suitsShape("cartoon-world", "ladder")).toBe(true);
    expect(suitsShape("cartoon-world", "story")).toBe(false);
  });
  it("stop at test pictures: Blender always, the cartoon world only when asked", () => {
    expect(hasLookGate({ style: "blender-3d" })).toBe(true);
    expect(hasLookGate({ style: "cartoon-world" })).toBe(false);
    expect(hasLookGate({ style: "cartoon-world", checkPictures: true })).toBe(true);
    expect(hasLookGate({ style: "clay", checkPictures: true })).toBe(false);
    expect(hasLookGate(undefined)).toBe(false);
  });
});

describe("the flat 2D looks", () => {
  const drawnFlat = FILM_STYLES.map((s) => s.id).filter((id) => isFlat(id));

  it("are the 29 looks drawn as a page, never 3D or stop-motion", () => {
    expect(drawnFlat).toHaveLength(29);
    expect(drawnFlat).toEqual(expect.arrayContaining(["iso-infographic", "whiteboard", "crayon-book", "history-map", "code-data"]));
    for (const id of ["blender-3d", "cartoon-world", "anything-3d", "realistic-3d", "cartoon-3d", "cutaway-3d", "clay", "papercraft", "tin", "felt", "cardboard", "wood", "crochet", "fabric"]) expect(isFlat(id), id).toBe(false);
  });
  it("stop at pictures when the film was started with them; an older film goes on without", () => {
    for (const style of drawnFlat) {
      expect(hasLookGate({ style, checkPictures: true }), style).toBe(true);
      expect(hasLookGate({ style }), style).toBe(false);
    }
  });
  it("a new film always asks for the pictures, and 3D and stop-motion are asked as before", () => {
    const asks = (o: object) => { const r = parseFilmRequest({ ...asked, ...o }); if (!r.ok) throw new Error(r.message); return r.value.checkPictures; };
    for (const style of drawnFlat) expect(asks({ style }), style).toBe(true);
    expect(asks({})).toBe(true); // no look given is the isometric one
    expect(asks({ style: "whiteboard", checkPictures: false })).toBe(true);
    expect(asks({ style: "cutaway-3d" })).toBeUndefined();
    expect(asks({ style: "clay", pictureBudgetInr: 600 })).toBeUndefined();
  });
});

describe("the Anything in 3D look", () => {
  const open = { ...asked, style: "anything-3d" };

  it("is its own kind: free-form, not one of the two kit looks", () => {
    expect(filmStyle("anything-3d")).toMatchObject({ label: "Anything in 3D" });
    expect([isOpen3d("anything-3d"), isOpen3d("cartoon-world"), isOpen3d(undefined)]).toEqual([true, false, false]);
    expect(is3d("anything-3d")).toBe(false);
  });
  it("is tall only, up to 150 seconds, and built for the ladder script", () => {
    expect(parseFilmRequest({ ...open, size: "1920x1080" })).toEqual({ ok: false, message: "A 3D film is tall only." });
    expect(longLook("anything-3d")).toBe(false);
    expect(parseFilmRequest({ ...open, seconds: [90, 120] })).toMatchObject({ ok: true, value: { seconds: [90, 120] } });
    expect(parseFilmRequest({ ...open, seconds: [120, 150] })).toMatchObject({ ok: true, value: { seconds: [120, 150] } });
    expect([suitsShape("anything-3d", "ladder"), suitsShape("anything-3d", "story")]).toEqual([true, false]);
  });
  it("stops at test pictures when asked, and keeps that choice", () => {
    expect(hasLookGate({ style: "anything-3d", checkPictures: true })).toBe(true);
    expect(hasLookGate({ style: "anything-3d" })).toBe(false);
    expect(parseFilmRequest({ ...open, checkPictures: true })).toMatchObject({ ok: true, value: { checkPictures: true } });
  });
  it("tells the AI about its terminal, and not that it has none", () => {
    for (const p of [PROMPTS.here("anything-3d"), PROMPTS.treatment("anything-3d"), PROMPTS.look("anything-3d"), PROMPTS.build(false, "anything-3d")]) {
      expect(p).not.toContain("You have no shell");
    }
    expect(PROMPTS.here("anything-3d")).toContain("run(command)");
    expect(PROMPTS.here("anything-3d")).toContain("film/assets.json");
    expect(PROMPTS.here("anything-3d")).toContain("./app/captions.js");
    expect(PROMPTS.build(false, "anything-3d")).not.toContain("film/cues.json");
    expect(PROMPTS.here("whiteboard")).toContain("You have no shell");
  });
});

describe("stop-motion looks in the form", () => {
  const clay = { ...asked, style: "clay" };
  it("need a picture budget in rupees, English narration, and only they have one", () => {
    expect(parseFilmRequest(clay)).toMatchObject({ ok: false, message: expect.stringMatching(/picture budget/) });
    expect(parseFilmRequest({ ...clay, pictureBudgetInr: 600 })).toMatchObject({ ok: true, value: { pictureBudgetInr: 600 } });
    expect(parseFilmRequest({ ...clay, pictureBudgetInr: 50 })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...clay, pictureBudgetInr: 99999 })).toMatchObject({ ok: false });
    expect(parseFilmRequest({ ...clay, pictureBudgetInr: 600, lang: "ta" })).toMatchObject({ ok: false, message: expect.stringMatching(/English only/) });
    expect(parseFilmRequest({ ...asked, style: "watercolor", pictureBudgetInr: 600 })).toMatchObject({ ok: false, message: expect.stringMatching(/Only a stop-motion/) });
  });
  it("Cutaway 3D is an open 3D look that does not model with Sculta first", () => {
    expect([isOpen3d("cutaway-3d"), isReal3d("cutaway-3d"), isCutaway3d("cutaway-3d")]).toEqual([true, false, true]);
    expect(["cutaway-3d", "realistic-3d", "cartoon-3d", "anything-3d"].map(checksItsLook)).toEqual([true, true, false, false]);
    expect(existsSync(`public${stylePoster("cutaway-3d")}`)).toBe(true);
  });
  it("every one has a sample picture in public/film-styles", () => {
    for (const id of ["clay", "papercraft", "tin", "felt", "cardboard", "wood", "crochet", "fabric"]) expect(existsSync(`public${stylePoster(id)}`), id).toBe(true);
  });
});
