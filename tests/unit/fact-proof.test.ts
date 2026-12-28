import { describe, expect, it, vi } from "vitest";
import { hasQuote, htmlToText, pickText } from "@/server/core/page-text";
import { judgeProof, proofInput, proofSources } from "@/server/mango/fact-proof";
import { readPage } from "@/server/net/read-page";

const A = "https://asi.gov.in/t", B = "https://bbc.com/x";
const FACTS = `- The temple was completed about 1010 CE | sourced | ${A} | note
- The king won in Sri Lanka in 993 CE | sourced | ${B} | -
- Granite came from far away | sourced | https://down.example/p | -
- The fleet had 500 ships | sourced | ${A} | -
- Sum of two dates | calculated | | 1010-985
Gaps: none`;

describe("page text", () => {
  const html = `<html><head><title>T</title></head><body><nav>Menu</nav><p>The temple of <a href="/r">Rajaraja</a> was completed in about 1010.<sup>[12]</sup> “Big” temple.</p><script>var x="<p>no</p>"</script></body></html>`;
  it("keeps the words and drops menus and scripts", () => {
    const t = htmlToText(html).text;
    expect(t).toContain("Rajaraja");
    expect(t).not.toMatch(/Menu|var x|</);
  });
  it("finds a quote through tags, note marks and curly quotes, and nothing else", () => {
    const { text } = htmlToText(html);
    expect(hasQuote(text, 'The temple of Rajaraja was completed in about 1010. "Big" temple.')).toBe(true);
    expect(hasQuote(text, "The temple of Rajaraja was completed in about 1011.")).toBe(false);
    expect(hasQuote(text, "The temple of Rajaraja ... about 1010.")).toBe(false);
    expect(hasQuote(text, "in about 1010")).toBe(false);
  });
  it("does not hang on a broken page", () => {
    const t0 = Date.now();
    htmlToText("<p".repeat(300_000));
    htmlToText("<script>".repeat(50_000));
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("does not let a word that is everywhere crowd out the rare one", () => {
    const page = ["Lead.", ...Array(5).fill("Thanjavur temple of Thanjavur."), "The granite came from far."].join("\n");
    expect(pickText(page, ["thanjavur", "temple", "granite"], 40)).toContain("granite");
  });
  it("picks the paragraphs with the words, in page order", () => {
    expect(pickText("Lead.\nNothing here.\nThe navy sailed.", ["navy"], 25)).toBe("Lead.\nThe navy sailed.");
  });
});

describe("readPage", () => {
  const res = (body: string, type = "text/html; charset=utf-8", status = 200) => new Response(body, { status, headers: { "content-type": type } });
  it("reads an html page in indirect mode", async () => {
    const f = vi.fn(async () => res("<p>Hello page</p>"));
    expect((await readPage(A, f))?.text).toContain("Hello page");
    expect(f.mock.calls[0]).toMatchObject([A, expect.anything(), { mode: "indirect" }]);
  });
  it("gives null for a pdf, a refusal, a huge page, an error and plain http", async () => {
    expect(await readPage(A, async () => res("x", "application/pdf"))).toBeNull();
    expect(await readPage(A, async () => res("x", "text/html", 403))).toBeNull();
    expect(await readPage(A, async () => res("x".repeat(4_000_000)))).toBeNull();
    expect(await readPage(A, async () => { throw new Error("timeout"); })).toBeNull();
    const f = vi.fn();
    expect(await readPage("http://a.test", f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

describe("fact proof", () => {
  const pages = new Map([[A, "The temple was completed in about 1010 CE by the king."], [B, "The king conquered only the north of the island in 993."]]);
  const read = async (u: string) => (pages.has(u) ? { title: "", text: pages.get(u)! } : null);
  it("reads only the sourced facts' pages, each once", async () => {
    const spy = vi.fn(read);
    const s = await proofSources(FACTS, spy);
    expect(s.facts).toHaveLength(4);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(proofInput(s)).toContain("Sri Lanka");
  });
  it("confirms only a sentence that is on that fact's page", async () => {
    const s = await proofSources(FACTS, read);
    const said = JSON.stringify([
      { n: 1, verdict: "yes", quote: "The temple was completed in about 1010 CE" },
      { n: 2, verdict: "no", quote: "The king conquered only the north of the island" },
      { n: 3, verdict: "yes", quote: "Granite came from far away indeed" },
      { n: 4, verdict: "yes", quote: "The king conquered only the north of the island" },
    ]);
    expect(judgeProof(s, said).map((r) => r.status)).toEqual(["confirmed", "differs", "unreadable", "not_found"]);
  });
  it("calls everything unchecked when the answer is missing or not a list", async () => {
    const s = await proofSources(FACTS, read);
    expect(judgeProof(s, null).map((r) => r.status)).toEqual(["unchecked", "unchecked", "unreadable", "unchecked"]);
    expect(judgeProof(s, "I could not").map((r) => r.status)).toEqual(["unchecked", "unchecked", "unreadable", "unchecked"]);
  });
});
