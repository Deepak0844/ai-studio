import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/videos/new/actions", () => ({ startFilmAction: vi.fn(), suggestHooksAction: vi.fn(), suggestStoryIdeasAction: vi.fn() }));
import { FilmLook } from "@/app/(app)/queue/film-look";
import { FilmPlan, filmAsk } from "@/app/(app)/queue/film-plan";
import { NewFilmForm } from "@/app/(app)/videos/new/new-film-form";
import { filmScript, storedBoard } from "@/server/mango/content";
import { parseFlatBoard } from "@/server/mango/flat-board";

const text = JSON.stringify({ form: "flat", topic: "rain", cast: [{ name: "Pip", what: "a small sparrow", colors: "brown", keeps: "a bent tail feather" }], shots: [
  { id: "s01", lines: ["n01", "n02"], kind: "scene", framing: "wide", where: "a garden wall", shows: "Pip on the wall", start: "Pip is dry", action: "a drop falls", end: "Pip is wet", why: "rain falls", cast: ["Pip"], word: "drop", feeling: "surprise", headline: "Rain!", labels: ["Cloud"], learns: "rain makes Pip wet" },
  { id: "s02", lines: ["n03"], shows: "<b>Pip</b> under a leaf", jump: "a minute later", framing: "from above" },
] });
const lines = [{ id: "n01", text: "Pip sat still." }, { id: "n02", text: "A drop fell." }, { id: "n03", text: "He hid." }];
const plan = { lines, facts: [], skipped: [], treatment: "# T", storyboard: parseFlatBoard(text)!, boardOpen: [{ line: "s02", wrong: "no rain seen", show: "draw rain" }] };

describe("a 2D film's storyboard on the page", () => {
  const html = renderToStaticMarkup(<FilmPlan c={plan} lang="en" part="storyboard" />);
  it("shows the cast, then each shot with every line said in it", () => {
    for (const t of ["Pip", "a small sparrow", "a bent tail feather", "Pip sat still.", "A drop fell.", "Pip on the wall", "Pip is dry", "a drop falls", "Pip is wet", "rain falls", "surprise", "Rain! · Cloud", "a minute later", "rain makes Pip wet"]) expect(html, t).toContain(t);
    expect(html.indexOf("a small sparrow")).toBeLessThan(html.indexOf("s01"));
  });
  it("shows what the check changed, and what could not be read, and no 3D words", () => {
    expect(html).toContain("no rain seen");
    expect(html).toContain("s02 framing is");
    expect(html).not.toMatch(/Hero objects|3D|World:/);
  });
  it("keeps the AI's text as text", () => { expect(html).toContain("&lt;b&gt;Pip&lt;/b&gt;"); });
  it("is kept with the approved script and read back the same", () => {
    const body = JSON.parse(JSON.stringify(filmScript("T", lines, "# T", "No facts needed.", null, parseFlatBoard(text)))) as { storyboard: unknown };
    expect(storedBoard(body.storyboard)).toEqual(parseFlatBoard(text));
    expect(storedBoard(undefined)).toBeNull();
  });
});

describe("what the owner is told before the pictures", () => {
  it("says approving the plan makes pictures first, only for a film that has them", () => {
    const c = { kind: "film_plan" as const, ...plan, limitInr: 400, usedInr: 10 };
    expect(filmAsk({ ...c, pictures: true })).toMatch(/draws the test pictures/);
    expect(filmAsk(c)).toMatch(/^Approving makes the film from this plan/);
  });
  it("does not claim a redraw when what the check found after a note was left for the owner", () => {
    const html = renderToStaticMarkup(<FilmLook c={{ kind: "film_look", quick: true, objects: [], pictures: ["/a.jpg"], captions: [], check: { checked: true, open: ["s02: no rain"], measured: "clear", picture: "found" }, memory: null, limitInr: 400, usedInr: 10 }} />);
    expect(html).toContain("Still wrong in these pictures");
    expect(html).not.toContain("after one redraw");
  });
  it("shows a wide film's pictures whole, not cut to a tall frame", () => {
    const c = { kind: "film_look" as const, quick: true as const, objects: [], pictures: ["/a.jpg"], captions: ["3 s"], check: null, memory: null, limitInr: 400, usedInr: 10 };
    expect(renderToStaticMarkup(<FilmLook c={c} />)).toContain("aspect-[9/16]");
    const wide = renderToStaticMarkup(<FilmLook c={{ ...c, wide: true }} />);
    expect(wide).toContain("aspect-video");
    expect(wide).not.toContain("aspect-[9/16]");
  });
});

describe("the New video form for a 2D look", () => {
  const form = (style: string) => renderToStaticMarkup(<NewFilmForm requestId="r" limitInr={500} model="opus" rate={92} channels={[]} voices={{ defaultName: null, profiles: [], note: null }} series={{ genre: null, locked: { style, shape: "explain", lang: "en", size: "1080x1920" } as never }} />);
  it("says it stops at the script and at the pictures, with nothing to tick", () => {
    const html = form("whiteboard");
    expect(html).toContain("film-2d-note");
    expect(html).toContain("Frame check");
    expect(html).not.toContain('name="checkPictures"');
  });
  it("says nothing of it for 3D and stop-motion", () => {
    for (const style of ["cutaway-3d", "clay"]) expect(form(style), style).not.toContain("film-2d-note");
    expect(form("clay")).not.toContain("Frame check");
  });
});
