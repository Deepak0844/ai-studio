# History Map — Style Prompt

> History told on a real map: real coastlines, kingdoms that grow out of their capitals, routes and fleets that move on the words that name them, a date that lands, and a timeline that says where we are. Any place, any era.

## 1. Essence, and what it is not

- **A flat atlas, alive.** Paper-textured land on a deep sea, a pale glow along every coast, a faint 10° grid. The camera pans and zooms by latitude and longitude; the map never tilts or turns into a globe.
- **The coastline is real** (Natural Earth, in `world-50m.json` and `world-110m.json`). Kingdoms are drawn by you, as rough shapes trimmed to that coastline.
- **One idea per shot**: a kingdom grows, a route draws, a fleet crosses, a city is struck. Everything else holds still.
- **Every move lands on its spoken word** (section 6).

Not a 3D globe, not soldier or character figures, not a satellite photo, not real flags or coats of arms (sides get simple drawn badges), not a copy of any channel's look.

## 2. Colour

- Sea `#2A6F8F` → `#1B4E68` (a radial gradient), land `#EFE5CF` with grain, coast ink `#6E5D44`, shelf glow `rgba(127,182,201,.55)`.
- **One colour per side, for the whole film**, from `C.sides` (red `#C8442F`, indigo `#4E5FA8`, green, ochre, violet, teal). Never reuse a side's colour for anything else.
- Gold `#F2B630` is for dates, the timeline, crowns, coins and the reach of an event. White is for names and routes of trade.

## 3. Type

- Headlines in **Fraunces** 700/800; names, notes and captions in **Source Sans 3** 600/700. A Tamil film adds **Noto Sans Tamil** (both families fall back to it). Fetch them with fetch_font and link the css files in index.html.
- Place names follow the film's language. When the old name differs from today's, put the modern one in brackets: "Kadaram (Kedah)", "Constantinople (Istanbul)".
- Region names in spaced capitals ("BAY OF BENGAL"); city names beside a dot.

## 4. The toolkit (copy map.js, draw.js, cue.js, world-50m.json, world-110m.json into film/)

`map.js` is pure maths; `draw.js` draws; `cue.js` times. Build the film from these calls; write your own drawing only for what they lack, in the same colours and line weights.

- `createMap(ctx, { data50, data110, lat0, lang })` → `M`. `lat0` is the film's own latitude (the middle of its region).
- `M.frame({ lon, lat, span }, kingdoms)` starts every frame. `span` = degrees across the frame's short side. `kingdoms`: `[{ poly: [[lon, lat], ...], from: [lon, lat], grow: 0..1, color }]`, each growing out of its capital and drawn under the coastline.
- `ease(viewA, viewB, t0, t1, t)` moves the camera. Start a move on a word.
- `road([[lon, lat], ...], lat0)` makes a smooth sea or land road. `M.route(road, f0, f1, { color, width, dash, head, glow })` draws it. Keep sea roads off the land: add waypoints around capes.
- `M.ship`, `M.fleet(road, f, n, color, pop)`, `M.army(road, f, color)`, `M.burst(lon, lat, r, k)`, `M.crown`, `M.coin`, `M.fort(x, y, s, color, shut)`, `M.badge(x, y, r, color, letter)`.
- `M.city(name, lon, lat, { side, a, priority })` and `M.region(name, lon, lat, { a, size, color, priority })` queue names. `M.labels()` draws those that fit, so names never overlap or fall under the caption. A name that is cut is a sign to move the camera, not to force the name.
- `M.legend([{ color, text, letter }], a)` names each side. `M.timeline([{ year, label }], now, [y0, y1], a)` is the bar above the caption. `M.dateStamp("1025 CE", a, k)` lands a date. `M.note()` writes "Borders approximate" whenever a kingdom is on screen.
- `M.headline(text, a)` and `M.caption(line, a)` are the type at the top and bottom. `M.text(...)` is for anything else.
- `window.TEXTS = (t) => { render(t); return M.texts(); }`.

The demo (`demo/main.js`) shows all of it in one film. Learn the technique there, never its story, shots or timings.

## 5. Shots and camera

- Open wide enough to place the story on the globe, then go in. One push per idea, started by its word, about 0.9 to 1.5 s long.
- Each kingdom grows over about 1 s from its capital. A route draws in 0.9 to 1.5 s. A fleet crosses in 1.5 s and then holds.
- The legend appears once the second side matters. The timeline is on from the first date and never jumps backwards.
- Tall (1080×1920) is the main frame. Check wide (1920×1080) as well: the toolkit's layout works in both.

## 6. Timing: every move on its word

Write film/words.json yourself: `{ "starts": { "<line id>": <line start in film seconds>, ... }, "words": <input/words.json> }`. The starts come from your film/TIMING.md. Then `cue(voice.words, lineId, voice.starts[lineId], "Kadaram")` gives the second the word is said. The match ignores case and punctuation; the 2nd time a word is said is `cue(..., word, 2)`. A word the voice never says throws, so the fault shows in the first still. Start each move on its word, then hold. Never place a move by guessing a time.

## 7. Facts

- film/FACTS.md lists every date, place, ruler, number and distance shown, with its source. Each one goes through the facts step before any drawing.
- Old borders are approximate. Draw them simply, never sharper than the sources allow, and the note says so on screen.
- A distance is straight-line unless the source gives the sailing or marching distance. Say which one in FACTS.md.
- Use c. ("about") for uncertain dates, both on screen and in the narration.

## 8. Before you deliver

- Stills of every shot, tall and wide: names readable, nothing under the caption, legend and timeline clear.
- readcheck passes for both sizes. Spoken captions are marked `pass` by the toolkit; every other text must stay on screen long enough to read.
- film/CREDITS includes the lines of ref/style/CREDITS (the map data) and your fonts' credits.
