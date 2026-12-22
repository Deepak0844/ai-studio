# Code & Data — Style Prompt

> Code that runs on screen, explained with pictures and charts. A beginner follows the picture, an intermediate viewer follows the code, an expert gets one extra fact in a corner. All three watch the same film.

## 1. Essence, and what it is not

- **Picture first.** Every idea is shown with real things (names in a list, boxes, a queue, files, users) before or beside the code. A beginner must be able to follow from the picture alone, with the sound on.
- **Real code, few lines.** At most 8 lines on screen, in Python or JavaScript, that would really run. The running line glows.
- **Numbers as pictures**: counters, bars, charts, step dots. Never a table of numbers.
- **One idea per shot**, and every move lands on the word that names it (section 6).

Not a code editor recording, not a slide of bullet points, not terminal text scrolling, not stock icons or logos of real products, not a copy of any channel's look.

## 2. Every level in one film

- **Beginner**: the picture tells the whole story. A term (array, loop, index) is named once, on screen, with its picture, and never before it is shown. No unexplained jargon.
- **Intermediate**: the code, with one short plain-English note per line ("open the middle", "too low: keep the right"), and a values panel showing the variables as they change (lo, hi, mid).
- **Advanced**: exactly one expert badge in the film (`B.badge`), small, at the edge, e.g. "20 steps for a million = log₂ n". The film must make full sense without it.

## 3. Colour

- A dark violet board: `#2B2444` → `#141120`, grain and a faint dot grid. Lavender `#CFC6F5` for text and idle things, dim `#7D7499` for secondary text.
- **Meaning colours, used only for their meaning**: lemon `#F7E35A` = active / now, coral `#FF7A6B` = wrong / thrown away, mint `#6EE7B7` = found / done, sky `#7CC7FF` = the expert badge.
- Code colours from the toolkit: keywords pink, functions lemon, numbers orange, strings green, comments dim.

## 4. Type

- Headlines in **Fraunces** 700; notes, labels and captions in **Inter** 600/700; code and values in **JetBrains Mono** 500/700. A Tamil film adds **Noto Sans Tamil** (the sans and serif fall back to it; code stays in English). Fetch them with fetch_font and link the css files in index.html.
- Names in the narration's language. Code, variable names and the values panel stay as written in the code.

## 5. The toolkit (copy code.js, draw.js, cue.js into film/)

`code.js` is pure logic; `draw.js` draws; `cue.js` times. Build the film from these calls; write your own drawing only for what they lack, in the same colours.

- `trace(fn, ...args)` → `{ steps, result }`. **Write the algorithm once in JavaScript, with a `rec({ ...state })` call at each step, and drive every picture from its steps.** Never type the steps by hand: the trace is what makes the picture, the values and the code agree, and it is the check that the code is right. The JavaScript must do exactly what the code on screen says.
- `createBoard(ctx, { lang })` → `B`. `B.frame()` starts every frame.
- `B.codePanel(lines, "python" | "js", activeLine, notes, box, a, hl, o)`: real code, syntax coloured, the active line glowing in `hl` (lemon running, coral wrong way, mint done). `notes` is one short note per line (an array, "" for none; each at most about 30 letters, in Tamil too, or it may not fit): the notes never change, so they stay readable however fast the steps go, and the active one lights up. The panel shrinks the code to fit and puts the notes beside or under their lines by itself. `o.typed` (0..1) types the code in; `o.was = { line: "old text" }` with `o.swap` (0..1) shows a changed line.
- `B.list(items, { active, found, gone(i), crossed(i), tags }, box, a)`: the picture of an array or list. `tags: [{ name: "lo" | "mid" | "hi", row }]` are pointers that never overlap.
- `B.vars({ name: value }, box, a, title)`: the values panel. `B.steps(n, total, box, a, color)`: step dots and "step n".
- Charts that fill the frame, all with growth and value labels and a fixed scale (`niceScale`): `B.bars(rows, box, grow, a, max)` (sideways), `B.columns(rows, box, grow, a, max)` (upright), `B.lineChart(series, box, grow, a, { xLabel, yLabel })`, `B.race(frames, t, box, colors, n)` (a ranking that reorders over time), `B.bigNumber(value, label, box, a, color)` (a counting or halving number).
- `B.icon("file" | "server" | "phone" | "user" | "lock" | "database", x, y, size, color, a)`, `B.glow(x, y, w, h, color, k)`, `B.pill(text, x, y, color, size, a)`, `B.badge(text, box, a)` for the one expert fact.
- `B.headline(text, a)` and `B.caption(line, a)` are the type at the top and bottom. `B.text(...)` is for anything else. `B.L` is the layout: `safe`, `top`, `floor` (keep everything above it, clear of the caption), `tall`.
- `window.TEXTS = (t) => { render(t); return B.texts(); }`.

The demo (`demo/main.js`) shows the technique in one film. Learn it there, never its story, shots or timings.

## 6. Timing: every move on its word

Write film/words.json yourself: `{ "starts": { "<line id>": <line start in film seconds>, ... }, "words": <input/words.json> }`. The starts come from your film/TIMING.md. Then `cue(voice.words, lineId, voice.starts[lineId], "middle")` gives the second the word is said. The match ignores case and punctuation; the 2nd time a word is said is `cue(..., word, 2)`. A word the voice never says throws, so the fault shows in the first still. Start each step on the word that names it, then hold. Never place a move by guessing a time.

## 7. Shots

- Open on the picture and the question (a phone book of a million names: how many tries?). Bring in the code only once the picture has shown the idea.
- An algorithm shot: the list (left), the values panel and step dots, the code panel. One step per spoken beat; a step is picked (lemon), then its verdict lands (coral rows leave, the pointers move).
- A data shot: one chart filling the frame, growing on its words, the key number landing big.
- Tall (1080×1920) is the main frame. Check wide (1920×1080) as well: lay the panels out for each from `B.L.tall`.

## 8. Facts

film/FACTS.md lists every number, claim and complexity shown, with its source or its working (for example, "log₂ 1,000,000 = 19.93, so 20 steps"). A number the trace produced needs no source: say so.

## 9. Before you deliver

- Stills of every shot, tall and wide: code inside its panel, nothing under the caption, charts filling the frame.
- readcheck passes for both sizes. Spoken captions, live values and half-typed code are marked `pass` by the toolkit; every other text must stay on screen long enough to read (about 1.5 s plus 1 s per 15 letters). A note that changes with every step cannot meet that: use the per-line notes.
- film/CREDITS lists your fonts' credits.
