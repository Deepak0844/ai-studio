import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/videos/new/actions", () => ({ startFilmAction: vi.fn(), suggestHooksAction: vi.fn(), suggestStoryIdeasAction: vi.fn() }));
import { NewFilmForm } from "@/app/(app)/videos/new/new-film-form";

const locked = { style: "cutaway-3d", shape: "explain", lang: "en", size: "1080x1920" } as never;
const page = (model: "sonnet" | "opus" | null, limitInr: number) =>
  renderToStaticMarkup(<NewFilmForm requestId="r" limitInr={limitInr} model={model} rate={92.85} channels={[]} voices={{ defaultName: null, profiles: [], note: null }} series={{ genre: null, locked }} />);

describe("the New video form", () => {
  it("warns above Start film when the film is likely to pass its limit, and only then", () => {
    const html = page("opus", 500);
    expect(html).toContain("film-cost-warning");
    expect(html.indexOf("film-cost-warning")).toBeLessThan(html.indexOf("Start film"));
    expect(page("opus", 5000)).not.toContain("film-cost-warning");
    expect(page(null, 500)).not.toContain("film-cost-warning");
  });
});
