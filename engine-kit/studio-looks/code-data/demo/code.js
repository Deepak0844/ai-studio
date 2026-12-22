// Code & Data: the logic behind the board. Pure: no page, no canvas.

const KW = {
  python: new Set(["def", "return", "if", "elif", "else", "while", "for", "in", "not", "and", "or", "is", "True", "False", "None", "import", "from", "class", "break", "continue", "pass", "lambda", "with", "as", "try", "except", "yield"]),
  js: new Set(["const", "let", "var", "function", "return", "if", "else", "while", "for", "of", "in", "new", "class", "true", "false", "null", "undefined", "import", "from", "export", "break", "continue", "async", "await", "try", "catch", "typeof"]),
};
const OPS = /^(===|!==|==|!=|<=|>=|=>|\/\/|\*\*|\+=|-=|&&|\|\|)/;

/** One line of Python or JavaScript as coloured pieces: kw, fn, name, num, str, comment, punct or space. Joined, they give the line back. */
export function tokenize(line, lang = "python") {
  const out = [], kw = KW[lang] ?? KW.python, commentRe = lang === "js" ? /^\/\/.*/ : /^#.*/;
  let s = line, m;
  while (s.length) {
    if ((m = s.match(/^\s+/))) out.push({ text: m[0], kind: "space" });
    else if ((m = s.match(commentRe))) out.push({ text: m[0], kind: "comment" });
    else if ((m = s.match(/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/))) out.push({ text: m[0], kind: "str" });
    else if ((m = s.match(/^\d+(\.\d+)?/))) out.push({ text: m[0], kind: "num" });
    else if ((m = s.match(/^[A-Za-z_]\w*/))) {
      const rest = s.slice(m[0].length).trimStart();
      out.push({ text: m[0], kind: kw.has(m[0]) ? "kw" : rest.startsWith("(") ? "fn" : "name" });
    } else if ((m = s.match(OPS))) out.push({ text: m[0], kind: "punct" });
    else out.push({ text: (m = [s[0]])[0], kind: "punct" });
    s = s.slice(m[0].length);
  }
  return out;
}

/**
 * Runs the film's algorithm and keeps every step it reports: fn(rec, ...args) calls rec(state) at each step. The film shows
 * these steps, so what is on screen is what the code really does. Each state is copied when it is recorded.
 */
export function trace(fn, ...args) {
  const steps = [];
  const result = fn((state) => steps.push(structuredClone(state)), ...args);
  return { steps, result };
}

/** Pointer tags (lo, mid, hi) on list rows: tags on the same row sit side by side. Returns each tag with its offset dx. */
export function layoutTags(tags, widths, gap = 6) {
  const used = new Map();
  return tags.map((t) => {
    const dx = used.get(t.row) ?? 0;
    used.set(t.row, dx + (widths[t.name] ?? 60) + gap);
    return { ...t, dx };
  });
}

/** A chart's top value and its ticks: about five even steps of 1, 2, 2.5 or 5 times a power of ten. */
export function niceScale(max) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / 5, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw);
  const top = Math.ceil(max / step - 1e-9) * step, ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { top, ticks };
}

/** The type size at which text fits maxWidth, never below 60% of size. measure(text, size) gives a width. */
export function fitText(measure, text, size, maxWidth) {
  let s = size;
  while (measure(text, s) > maxWidth && s > size * 0.6) s -= 1;
  return s;
}
