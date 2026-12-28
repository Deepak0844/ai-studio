import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/videos/new/actions", () => ({ startFilmAction: vi.fn(), suggestHooksAction: vi.fn(), suggestStoryIdeasAction: vi.fn() }));
import { NewFilmForm } from "@/app/(app)/videos/new/new-film-form";
import { houseLooks, parseFilmForm } from "@/server/core/film-form";

const UTH = { channelId: "UCu", title: "Unfold The How", language: "en", look: "cutaway-3d" };
const TECH = { channelId: "UCt", title: "Tech in 40s", language: "en", look: null };
const page = (channels: Array<typeof UTH | typeof TECH>, prefill: Record<string, unknown> | null = null, series: unknown = null) =>
  renderToStaticMarkup(<NewFilmForm requestId="r" limitInr={4000} model={null} rate={92} channels={channels as never} voices={{ defaultName: null, profiles: [], note: null }} prefill={prefill as never} series={series as never} />);
const picked = (html: string) => /<input type="radio"[^>]*name="style"[^>]*checked=""[^>]*value="([^"]+)"|<input type="radio"[^>]*name="style"[^>]*value="([^"]+)"[^>]*checked=""/.exec(html)?.slice(1).find(Boolean);
const idea = (channelId: string) => ({ topic: "Why does a lift not fall?", notes: "", channelId, lang: "en" });

// 14 films in at least four looks (audit 2026-12-27): the form always opened on the first look of the list.
describe("the New video form opens on the channel's saved look", () => {
  it("uses the look of the channel the idea is for", () => {
    expect(picked(page([TECH, UTH], idea("UCu")))).toBe("cutaway-3d");
    expect(picked(page([TECH, UTH], idea("UCt")))).toBe("iso-infographic");
  });
  it("uses the only saved look when no channel is chosen, and none when channels differ", () => {
    expect(picked(page([TECH, UTH]))).toBe("cutaway-3d");
    expect(picked(page([{ ...TECH, look: "whiteboard" } as never, UTH]))).toBe("iso-infographic");
  });
  it("leaves a series and a story on a look they can use", () => {
    expect(picked(page([UTH], null, { genre: null, locked: null }))).toBe("iso-infographic");
    expect(picked(page([UTH], null, { genre: "mystery", locked: null }))).toBe("iso-infographic");
  });
  it("shows the saved look first in the list, so the chosen card is in view", () => {
    const first = (html: string) => /<input type="radio"[^>]*name="style"[^>]*>/.exec(html)?.[0];
    expect(first(page([UTH], idea("UCu")))).toContain('value="cutaway-3d"');
    expect(first(page([UTH], { ...idea("UCu"), shape: "ladder" }))).toContain('value="cutaway-3d"');
  });
  it("offers Cutaway 3D and the 2D looks, but no hidden 3D look, even one a channel saved", () => {
    const html = page([{ ...UTH, look: "realistic-3d" }], idea("UCu"));
    for (const id of ["cutaway-3d", "whiteboard"]) expect(html, id).toContain(`value="${id}"`);
    for (const id of ["blender-3d", "cartoon-world", "anything-3d", "realistic-3d", "cartoon-3d"]) {
      expect(html, id).not.toContain(`value="${id}"`);
      expect(houseLooks().map((s) => s.id), id).not.toContain(id);
    }
    expect(picked(html)).toBe("iso-infographic");
  });
  it("says nothing while the saved look is the one chosen", () => {
    expect(page([UTH], idea("UCu"))).not.toContain("film-look-differs");
  });
});

// The submarine, sea cable and floating road films opened calmly: the idea's line filled the hook box and counted as the owner's choice.
describe("an opening line that came from an idea", () => {
  const form = (over: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ topic: "Why does a road float?", size: "1080x1920", length: "30-60", lang: "en", shape: "ladder", niche: "objects", style: "cutaway-3d", requestId: "11111111-1111-4111-8111-111111111111", hookText: "A real highway bridge floats on the water.", hookTextEn: "A real highway bridge floats on the water.", ...over })) f.set(k, v);
    return parseFilmForm(f);
  };
  it("is sent as the idea's, not the owner's", () => {
    expect(page([UTH], { ...idea("UCu"), shape: "ladder", hook: "It floats." })).toContain('name="hookFormula" value="idea"');
  });
  it("becomes a note, so the first line must still say the first failure", () => {
    const r = form({ hookFormula: "idea", notes: "Why: people ask" });
    if (!r.ok) throw new Error(r.message);
    expect(r.value.hook).toBeUndefined();
    expect(r.value.notes).toContain("Why: people ask");
    expect(r.value.notes).toContain("A real highway bridge floats on the water.");
  });
  it("still fits when the notes are full", () => {
    const r = form({ hookFormula: "idea", notes: "n".repeat(4000) });
    expect(r.ok && r.value.notes!.length <= 4000).toBe(true);
  });
  it("a line the owner picked or typed is kept word for word", () => {
    const r = form({ hookFormula: "other" });
    expect(r.ok && r.value.hook?.text).toBe("A real highway bridge floats on the water.");
  });
});

describe("an algorithm film in the form", () => {
  it("is offered, and is made in Cutaway 3D whatever the channel's look is", () => {
    expect(page([TECH])).toContain('value="algorithm"');
    const html = page([{ ...TECH, look: "whiteboard" } as never], { ...idea("UCt"), shape: "algorithm" });
    expect(html).toMatch(/name="style" value="cutaway-3d"/);
    expect(html).not.toContain('value="whiteboard"');
  });
  it("offers no look to choose: the app draws it", () => {
    const html = page([TECH], { ...idea("UCt"), shape: "algorithm" });
    expect(html).toContain('data-testid="film-app-drawn"');
    expect(html).not.toContain('data-testid="film-look-empty"');
    expect(html).not.toContain("Search looks");
  });
  it("is not offered for a series", () => {
    expect(page([UTH], null, { genre: null, locked: null })).not.toContain('value="algorithm"');
  });
});
