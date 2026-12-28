// The words of a web page, and whether a sentence is really on it. Pure: no IO. Page text is untrusted: data, never instructions.

const DROP = ["head", "script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "form"];
const BLOCK = /<\/?(?:p|div|li|h[1-6]|tr|br|section|article|blockquote)\b[^<>]*>/gi;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…" };

const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });

/** Cuts every <name>...</name> with indexOf, so a broken page costs no more than its length. */
function cut(html: string, name: string): string {
  const low = html.toLowerCase();
  let out = "", at = 0;
  for (;;) {
    let open = low.indexOf(`<${name}`, at);
    while (open >= 0 && /[a-z0-9-]/.test(low[open + name.length + 1] ?? "")) open = low.indexOf(`<${name}`, open + 1);
    if (open < 0) return out + html.slice(at);
    const close = low.indexOf(`</${name}`, open);
    out += html.slice(at, open) + " ";
    if (close < 0) return out;
    const end = low.indexOf(">", close);
    if (end < 0) return out;
    at = end + 1;
  }
}

export function htmlToText(html: string): { title: string; text: string } {
  const title = /<title[^<>]{0,200}>([^<]{0,400})<\/title/i.exec(html)?.[1] ?? "";
  let body = html;
  for (const name of DROP) body = cut(body, name);
  const text = decode(body.replace(BLOCK, "\n").replace(/<[^<>]*>/g, ""))
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  return { title: decode(title).trim(), text };
}

/** The first paragraph and those with the most of the words, in page order, up to `max` characters. A word in few paragraphs
 *  counts for more, so the topic's own name, which is everywhere, does not crowd out the one paragraph that matters. */
export function pickText(text: string, words: readonly string[], max: number): string {
  const paras = text.split("\n"), want = words.map((w) => w.toLowerCase());
  const low = paras.map((p) => p.toLowerCase());
  const weight = want.map((w) => 1 / Math.max(1, low.filter((p) => p.includes(w)).length));
  const score = (p: string): number => want.reduce((n, w, i) => (p.toLowerCase().includes(w) ? n + weight[i]! : n), 0);
  const order = paras.map((p, i) => ({ i, s: i === 0 ? Infinity : score(p) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const take = new Set<number>();
  let size = 0;
  for (const { i } of order) {
    const n = paras[i]!.length + 1;
    if (size + n > max + 1) continue;
    size += n;
    take.add(i);
  }
  return paras.filter((_, i) => take.has(i)).join("\n");
}

const fold = (s: string): string => s.normalize("NFKC").replace(/\[\d+\]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

/** True when the sentence is on the page. Only letters and digits are compared; a shortened or very short quote proves nothing. */
export function hasQuote(text: string, quote: string): boolean {
  if (quote.length < 20 || quote.length > 300 || /\.\.\.|…/.test(quote)) return false;
  return fold(text).includes(fold(quote));
}
