# Cutaway 3D

A bright, smooth 3D explainer that shows how something works by opening it up: rounded painted shapes and metal, the real place soft behind, a label with a line to the part, a gauge only where a value changes. Clean and clear, not a photograph and not a cartoon with outlines.

The storyboard fixes the shots; build each one as it says. Start every film from `ref/style/demo/index.html`: keep its set-up and page contract, and build your topic's own subject and place into it. Its gears and workshop are an example, not the look.

## What the owner wants
- A viewer with the sound off understands every line from the picture alone.
- The look is smooth, colourful 3D that opens the thing up: cutaways, one label at a time with a line to the part, a gauge only where a spoken value changes.
- Objects look like the real thing as it is in Indian homes and streets, in true proportions (a ceiling fan: 3 painted metal blades, tapered and twisted, never flat planks).
- Every shot stands in a real place where the thing is found or used: never bare ground, an empty sky or a plain backdrop.
- Anything that moves in life moves in 3D. A card is only for charts, numbers, rules and comparisons, never in place of motion.
- No person in the background unless the shot needs one.
- Nothing hangs from its wires or floats, except what hangs in the air on purpose (a cloud, a falling flake): its object is free in the storyboard.

## Styling (two-tier hierarchy: sharp hero, soft simple background)
**Fill the frame.** The hero subject is large: at least 45% of the width or 30% of the height (the app measures this), and more where the shot allows. Seen from a little above or to one side, never flat from the front. Empty sky or bare floor is at most a quarter of the frame.

**Tier 1 — Hero mechanism (high detail, only what explains the physics):**
- every edge rounded or bevelled (`f.box` radius; `ExtrudeGeometry` with `bevelEnabled`);
- turned shapes (domes, cups, hubs) as `LatheGeometry` profiles, not plain cylinders and balls;
- joins that show: chrome screws, hex bolts, brass rings and collars, brackets, rims, solid cut-face caps on cutaways;
- repeated detail where it is real: coil windings as many thin copper tori, stacked stator laminations, gear teeth, tread blocks, contacts, ribs, slots;
- wires and pipes as coloured tubes on a curve, plugged into a real fitting.

**Tier 2 — Context, people and background (simple and soft):**
In `far`: a room wall, cabin, refinery silhouette or seabed at three depths, in warm mid colours, softly blurred (`look.js` `blur`, default `3`; raise to `5–6` only for tight macro close-ups, lower toward `0` when the place needs to read sharper) so the hero pops cleanly. Keep background vehicles, buildings, trees and props simple low-poly — never waste detail on them, and never build glossy sphere-on-stick trees or a plain gradient with bare floor.

**Full-bleed world & medium immersion (no floating slabs):**
- **Edge-to-edge ground:** extend terrain, geological strata, floors, sand, and water past the left, right, and bottom of the frame — never set a cutaway diorama block in the middle of a large empty flat grey slab.
- **Integrate structures into the terrain:** buildings, stations, poles, and mounts rest on foundation pads/aprons, underground cable vaults, landscaping, or smooth S-curve/bezier slopes — never perched like a detached box on a flat cliff edge.
- **Show the real surrounding medium:** underwater, underground, sky, and outdoor scenes must look immersed in that medium (for underwater: rippled sandy seabed with caustic dapples, deep-blue gradient backdrop, diagonal volumetric light rays, subtle haze, basalt rocks/kelp, and floating bubbles around the subject) — never put the subject on a plain grey tabletop.

**Materials, side by side (real-world colours).** Choose each hero object's primary colour from **what it actually is in real life** (e.g., brushed steel/cream/navy appliance, utility-olive or slate transformer, yellow excavator, red fire pump, dark-charcoal anvil, warm wood furniture). Mix at least three materials on each hero: glossy paint, chrome, brass or copper, dark rubber, wood or cloth (a `CanvasTexture` for grain). Grey is only for metal/concrete. Never a whole object in one colour.

**Engineering cleanliness (applies to every topic):**
- **Coils, radiators, piping & heat exchangers:** always straight parallel tubes joined by crisp 180° semicircular U-bends (`f.serpentine`), clamped with real brackets/manifolds — never floppy spline zig-zags or crossing diagonal bars. Use realistic density (e.g., **8–14 runs** on a main coil, never 3).
- **Airflow machines:** include the real **fan** (circular shroud, central hub, 4–6 angled blades) blowing air past the coils, not just floating arrows.
- **Every pipe and wire seats cleanly** into a real collar, flange, or fitting — never ending in thin air or clipping through a solid wall.
- **Anything unseen** is drawn with `./app/effects.js`: `flow` (air, current, data), `ribbon` (sound, signal), `glow` (power, heat), `liquid`.

**What moves is big (mute-first rule).** Every shot must visibly change from start (`u = 0.15`) to end (`u = 0.90`) so a viewer with the sound off follows cause and effect immediately:
- Turning: a sleek yellow curved arrow along the path.
- Electricity, heat, air, pressure, water, gas: a crisp tube, dashed flux/airflow arrow, translucent pressure chamber, or glowing balls (radius at least 1/40 of the object) travelling along it; energised parts shift colour clearly.
A tiny colour nudge or thin line alone is not seen.

**Words.** Short headline at the top; **one label at a time** (only an algorithm race has two), each with a thin white line and dot ending on the part; a compact arc gauge in the top-right when a value changes. Nothing covers the hero subject.

## The nine rules
1. Choose the place from the topic. A table only when the thing is used on a table.
2. Cut open or see through the thing that is being explained.
3. One colour per part, used in every shot.
4. Every part is visibly fixed to something. Nothing hangs from its wires.
5. A large or long thing gets a wide shot first, then a close-up of the part being explained.
6. Keep true proportions. Keep the camera upright.
7. One label at a time (only an algorithm race has two) and at most one gauge on screen. Labels in the film's language. **No gauge is the default:** show a gauge **only** when the voice speaks of a measured value that actually changes on screen (heat, pressure, speed, voltage) and moving it teaches the viewer something they cannot see directly. Never add a decorative gauge (`Depth`, `Heat`, etc.) just to fill the corner.
8. Start with something familiar, show it failing, then add one part at a time.
9. Use plain Three.js. Use Sculta only for a shape that comes out wrong that way, and name which in film/TREATMENT.md.

## The kit
`./app/machine.js` has ready machine parts (laminated core, copper winding, bearing, wires, bolt row, fan blade, propeller, pipe, circuit board, cut shell, glass cover): use them before building the same thing yourself. Its top lines list every call.
`./app/kit.js` gives the look; its top lines list every call. Use it for the backdrop, materials, shapes, labels, gauge, camera and drawing. It holds no subject and no place.
- Put the place into `far` (it is drawn soft behind, controlled by `look.js` `blur`, default `3`). Give it three depths: near the subject, the middle, far away.
- The subject goes into `scene`, sharp. Build it with the kit's shapes and plain Three.js.
- A closed housing is cut with `machine.section(f, housing)`: the stage turns the cut to each shot's camera, with solid cut faces, and what is inside stays whole.
- To cut something open, build it whole and cut it with `machine.section`, never with its front left out. `mats.ghost` is only for what is glass or clear in life; never make a solid part see-through to show what is behind it (the frame check counts it as covering).
- What cannot be seen (current, air, heat) is a glowing line, moving dots or `arrow()`.
- Prefer textured kit materials (`mats.brushed(hex)`, `mats.rubber(hex)`, `mats.texturedPaint(hex)`) over flat plastic paint on hero parts, and use `f.coil(...)`, `f.hexBolt(...)` and `f.liquid(...)` (meniscus + ripples) instead of flat boxes or stacked rings.
- A short headline (up to 5 words, in the film's language) at the top of each main shot, with `headline()`, as the starter does.
- Words on screen are the kit's `headline()`, `label()` and `gauge()` only. Labels are kept in the frame and above the captions.
- Every frame follows from t alone.

## One file per shot
`film/look.js` is the look; `film/shots/<id>.js` is one shot each; `film/index.html` only joins them with `./app/stage.js`, as the demo does. A shot file has `place(s)` returning `{ camera, headline, focus, animate? }` (`focus`: the objects the shot is about): build into `s.group` (the place behind into `s.far`), take colours from `s.look`, and never call `f.headline` yourself. `./app/parts/` holds ready parts (`parts/index.json` lists them); `./app/moves.js` holds the named moves.

When the app has written the shots, each is `shot(s, { ... })` of `./app/shot.js`: the storyboard's place, objects with their states, flows, labels, framing and camera as options, all listed at the top of that file. Change the options; `extra(made, s)` adds what they cannot say, and only a shot they do not fit gets a `place(s)` of its own.

## Objects
Every real thing of a storyboard film is its own file, `film/objects/<name>.js`, built and checked alone before any picture: `make(f, parent)` returns `{ group, parts, set(move, u) }`, parts by their storyboard names, metres, standing on y = 0. Shots import it, place `group` and drive its moves with `set`; they never model it again. `place()` also returns `objects`: the groups that stand on or are fixed to something.

## Drawing curved and living things
Living, soft and curved things are never stacked balls and tubes. Build each part as one smooth closed skin, paint it with a pattern, and light it for what it is. Metres throughout; all of these return a geometry: `new THREE.Mesh(geometry, material)`.
- `shape.loft(f, rows, { round, wall, n })` (`../app/shape.js`): a skin through rows `[x, y, z, rx, ry?, outline?]`, smooth along a bent path, never twisted. `round: [start, end]` gives round ends; `wall: 0.004` makes it a hollow shell that thick (a cup, a pipe, a hull); `n: 4` makes a rounded square; a row's `outline` (`[[u, v], ...]` within -1..1) gives that row any shape and blends into the next.
- `shape.layer(f, profile, { zs })`: an outline `[[radius, height], ...]` spun round the y axis, both ends at radius 0 (a fruit, a bottle, a dome). Nest layers outer first for things made of layers.
- `blob(f, parts, { res })` (`../app/blob.js`): parts that melt into one skin with no seam: `{ chain: [[x, y, z, r], ...] }`, `{ ellipsoid: [c, [rx, ry, rz]] }`, `{ box: [c, [hx, hy, hz], round] }`, `{ cone: [a, b, ra, rb] }`; `k` on a part is how wide it melts into those before it. A chain bends smoothly through its points.
- `fitted(f, { name: { parts, skin, lining } }, rooms, { res })` (`../app/blob.js`): a thing with rooms inside (chambers, sacs, tunnels). It gives one closed skin for each named part, so each can move and be named alone; the same `rooms` run through them all, and a later part sits in a socket in the earlier ones. Never build walls strip by strip, never a flat lid, never a cone for a bag.
  - A room is any `blob` part, smaller than the solid round it: what is left between them is the wall, so its thickness is real. A doorway is a narrow `cone` or `chain` that reaches into both rooms.
  - `pipe([[x, y, z, r], ...], wall)` gives `[tube, bore]`: put `tube` in a part and `bore` in the rooms, its first point inside the room it opens into.
  - What fills a room is its own `blob` of that room's numbers with every radius a little smaller (0.6 mm on a hand-sized thing).
  - Lay the middles of all the rooms and tubes that must show open on one flat plane facing the shots, then cut the group of skins and fillings there: `machine.section(f, whole, { at: [x, y, z] })`, `at` a point on that plane. All that is in front of it is taken away, so a tube built in front of the plane is gone, and one behind it stays closed.
  - Every part that is `grown` from another is a skin of the same `fitted` call, also one that stays closed (leave that one out of the group that is cut), or it looks stuck on. A strip or a patch on a skin is a thin `chain` part in it with its own `color` and `k`. Paint with `pattern(..., { color: skin, vertexColors: true, cut })`, `color` the same as the part's `skin`. A flap or a valve is a thin `shape.loft` across its doorway.
  - A beat, a breath or a gulp is `soft.squeeze` or `soft.swell` on that one skin (`to` 0.88 to 0.94 reads as living); the parts joined to it and what fills it move with it.
- `pattern(f, preset, { color, feature, cut })` (`../app/paint.js`): fine painted detail, never plain plastic. Presets: pores, fibre, wet, spongy, rods, rings, veins, weave, grain. `feature` is one detail's size, about 1/50 of the part's largest side. `cut:` is the preset its cut face shows.
- A cut of a closed part has a true flat face in its cut colour with a thin dark line round it; inner parts show their own faces over outer ones. A closed housing with a whole part inside it (a piston, a gear) shows its inside instead; `fill: true` on the cut forces the flat face, `fill: false` never draws one.
- `f.light("body")` for skin, flesh and soft insides; `f.light("product")` for metal, glass and screens. `mats.xray(hex)` is an outer body you look through to its insides, glowing at its edges (only where a see-through body is the point).
- `device(f, { w, h, d, radius, frame, draw })` (`../app/screen.js`): a phone, a card reader or a ticket machine with a sharp drawn screen; `draw(ui)` uses `ui.title`, `ui.text`, `ui.row`, `ui.button`, `ui.card`, `ui.avatar`, `ui.status`, `ui.bar` (sizes in % of the screen's width; long words shrink to fit). `redraw(draw)` shows the next step.

A fish, as `shape.loft` along x (with the default hint, rx is half the height and ry half the width):
| x | y | rx | ry |
|---|---|---|---|
| -0.15 | 0 | 0.012 | 0.008 |
| -0.10 | 0.004 | 0.045 | 0.022 |
| -0.02 | 0.006 | 0.062 | 0.028 |
| 0.07 | 0.003 | 0.042 | 0.018 |
| 0.13 | 0 | 0.014 | 0.006 |
`shape.loft(f, rows.map(([x, y, rx, ry]) => [x, y, 0, rx, ry]), { round: [true, false] })` with `pattern(f, "wet", { color: "#7d93a6", feature: 0.004 })`; the tail is a second loft `[[0.13, 0, 0, 0.012, 0.003], [0.17, 0, 0, 0.05, 0.002]]` with `round: [false, false]`.

A jug, cut in half to show its wall: `shape.loft(f, rows, { wall: 0.004 })` up the y axis, plus a base `shape.loft(f, [[0, 0, 0, 0.055], [0, 0.004, 0, 0.055]], { round: [false, false] })`, then `machine.section(f, jug)`:
| y | r |
|---|---|
| 0 | 0.055 |
| 0.03 | 0.065 |
| 0.10 | 0.06 |
| 0.16 | 0.04 |
| 0.20 | 0.045 |

A peach, cut in half: three `shape.layer` outlines, outer first, each its own mesh in one group, then `machine.section(f, peach)`:
| layer | profile [radius, height] | paint |
|---|---|---|
| skin | [0, 0] [0.03, 0.004] [0.05, 0.02] [0.058, 0.045] [0.052, 0.075] [0.03, 0.095] [0, 0.1] | `pattern(f, "pores", { color: "#e8845a", feature: 0.0015 })` |
| flesh | the skin's numbers x 0.97 | `pattern(f, "wet", { color: "#f6b26b", feature: 0.003, cut: "fibre" })` |
| stone | [0, 0.03] [0.012, 0.034] [0.02, 0.05] [0.018, 0.068] [0.008, 0.078] [0, 0.08] | `pattern(f, "grain", { color: "#8a4b32", feature: 0.002, cut: "rings" })` |

A clay ocarina with two rooms, a doorway and a mouthpiece, one room full of water, cut in half:
```js
const big = [[-0.022, 0.044, 0], [0.022, 0.024, 0.022]], small = [[0.03, 0.043, 0], [0.02, 0.019, 0.018]];
const [tube, bore] = pipe([[0.035, 0.05, 0, 0.01], [0.055, 0.075, 0, 0.01], [0.078, 0.088, 0, 0.011]], 0.003);
const rooms = [{ ellipsoid: big }, { ellipsoid: small }, { cone: [[-0.01, 0.044, 0], [0.02, 0.043, 0], 0.006, 0.006], k: 0.004 }, bore];
const skins = {
  body: { parts: [{ chain: [[-0.045, 0.04, 0, 0.022], [-0.01, 0.045, 0, 0.034], [0.04, 0.042, 0, 0.026]] }], skin: "#b8693f", lining: "#e6b48c" },
  mouthpiece: { parts: [tube], skin: "#3f7f8c", lining: "#8fc0c6" },
};
const whole = new THREE.Group(), parts = {};
for (const [name, g] of Object.entries(fitted(f, skins, rooms, { res: 160 })))
  whole.add(parts[name] = new THREE.Mesh(g, pattern(f, "grain", { color: skins[name].skin, feature: 0.002, vertexColors: true, cut: "grain" })));
whole.add(parts.water = new THREE.Mesh(blob(f, [{ ellipsoid: [big[0], big[1].map((r) => r - 0.0006)] }]), pattern(f, "wet", { color: "#4f9fd0", feature: 0.003 })));
machine.section(f, whole);
```

A hand, as one `blob(f, parts, { res: 160 })` with `pattern(f, "pores", { color: "#e0a988", feature: 0.002 })` and `f.light("body")`:
| part | numbers |
|---|---|
| palm | `{ box: [[0, 0.05, 0], [0.04, 0.045, 0.012], 0.01] }` |
| fingers | `{ chain: [[x, 0.09, 0, 0.009], [x, 0.13, 0, 0.0085], [x, top, 0, 0.007]], k: 0.006 }` for x -0.027, -0.009, 0.009, 0.027 and top 0.172, 0.18, 0.175, 0.155 |
| thumb | `{ chain: [[0.035, 0.035, 0.008, 0.012], [0.055, 0.06, 0.012, 0.01], [0.066, 0.085, 0.014, 0.009]], k: 0.008 }` |
| thumb base | `{ ellipsoid: [[0.028, 0.03, 0.006], [0.02, 0.025, 0.012]] }` |
| wrist | `{ chain: [[0, -0.03, 0, 0.026], [0, 0.01, 0, 0.03]] }` |

A ticket machine: `device(f, { w: 0.32, h: 0.5, d: 0.06, radius: 0.025, frame: "plastic", draw })` with `draw = (ui) => { ui.title("Choose a ticket"); ui.row("Single", "One trip", 30); ui.row("Return", "There and back", 50); ui.button("Buy", 130); }`, and `f.light("product")`.

## People
`./app/hero.js` gives ready people; its top lines say how. Use them when the story truly has a person interacting with the thing; never build a person from shapes. When a wearable or attachment must sit on a person, **measure the actual mesh bounds** (ear/head/hand/crown coordinates), never guess from a bone offset alone.

## Cards, places and steps
The kit draws these; you only name them, exactly as the storyboard says.
- **Card shot:** `return { camera, card: { layout: "steps", items: ["Noise", "Opposite", "Quiet"] } }`. Layouts: steps, compare, number, graph, example. Build nothing for it but the backdrop.
- **Place:** `import { backdrop } from "../app/places.js";` then `backdrop("home", far, { at: [0, -2, 0], size: 1 })`. `at` is the point under your subject; `size` is your units for one metre. `app/places/index.json` says what is where.
- **Steps:** `return { camera, steps: ["mic", "chip", "speaker"] }`.

## What passes through
A storyboard process (what passes: a liquid, current, a message) runs along paths the objects and places give.
- **Paths:** an object's `make()` returns `paths: { name: [[x, y, z], ...] }` in its own frame, through its parts in order; a place gives them in its `.json`. `app/paths.js` `worldPath` turns them into the shot's frame.
- **Draw it:** `fx.along(f, parent, { process, points })`, look `"flow"`, `"pulse"` or `"ribbon"`; `set(u, amount)` with the shot's flows value. Nothing passing is drawn by hand: the app checks a flow only through `fx.along`.
- **The app checks** that each end sits on a part it passes (or leaves the picture toward the next shot's place), that the path is in the picture, that it runs in the process's order, and that its amount carries across a cut unless the shot's `jump` says time has passed.
- **Soft moves:** a part that changes shape uses `app/soft.js` (squeeze, bend, swell, split, melt); a colour change in a solid part uses `fx.gradient`.
- **On the word:** each shot's main action happens when the voice says the shot's storyboard `word`.

## Very small and very big
Storyboard sizes are real, from a grain of dust to a bridge. The app builds each object, place and shot at a power of ten so it is a few units across (`app/board.js` `scales`), and fits the lights and camera to each shot.
- **Show it at the shot's scale:** `scale.toShot(w.group, scales.objects[name], scales.shots[id])`; `backdrop(..., { size: scales.shots[id] / scales.places[place] })`.
- **A size cue:** beside a subject under 1 mm or over 100 m in life, `scale.sizeCue(f, group, { real, scale })` (a bar with its real length, or `kind: "hair"`), or a person.
- **A zoom between sizes:** a shot's `into` names the part it pushes into after its still; the next shot, inside it, starts wide. Each shot stays one action in one place.
- **The app checks** each object's real size in each shot, the cue, and that the `into` part is in the picture.

## Cutaway detail & physics rules (every topic)
1. **Real tapered silhouettes (no boxy slabs or "tiffin box" cylinders):** Sculpt rounded, contoured, low-profile housings (`LatheGeometry` / `ExtrudeGeometry` with soft bevels and realistic shallow depth) — never boxy stamped slabs or deep straight-walled cylindrical barrels. Build soft pads/cushions with pillowed cross-sections, never fat round `TorusGeometry` donuts.
2. **Solid cross-sections & outward-fading cutaway covers:** Every cut-open housing or chamber needs a dark recessed cavity backing plus a solid bevelled cut-face rim. Prefer removable translucent outer covers that glide outward and fade (`opacity → 0`) instead of opaque hinged slabs jutting sideways out of frame. Place background pipes/ducts strictly behind translucent fluids and glass so nothing z-fights or pokes through.
3. **Clear glass without milky glare:** Keep see-through front covers low-opacity (`~0.12–0.16`) and avoid heavy clearcoat glare across bright interiors or colored fluids; keep `envMapIntensity` low on translucent liquids so colors stay vivid.
4. **Surface grain, flush hardware & real fasteners:** Use `mats.brushed`, `mats.rubber`, `mats.texturedPaint` paired with `f.hexBolt`, `f.screw`, `f.coil` and `f.liquid` (meniscus + ripples instead of flat rectangles and floating spheres). Seat brackets, yokes and pivot pins **flush** into the mating shell wall — never chunky floating bolts or air gaps.
5. **Connected linkages, exact wire paths & true force direction:** Every pin, stem, rod and latch stays physically seated on its partner across the whole move; export internal wire/pipe control points from `objects/<name>.js` so signal pulses ride strictly along the visible conductor. Verify arrows match actual cause-and-effect force direction (e.g., suction pulls toward low pressure, springs press closed).
6. **Sealed separate channels:** Route air, signal, wire and fluid paths through visible collars, bulkhead fittings or recessed walls — never cutting blindly through an opposing passage.
7. **Short, non-crossing labels & breathing room:** Keep leader lines short and outside the main cutaway window; never slash diagonally across the hero mechanism or liquid surface. Pull shots back enough that incoming waves, arrows and full cutaway outlines stay inside the frame edges.

## Look before you finish
Draw stills and look at each one. A `SHOT` line under a still is a fault measured from the page (focus too small, cut off or covered; a label on a hidden thing): fix every one. Fix every clash `window.CLASHES()` reports, every label that points at empty space, and every part that floats. For moving mechanisms, check `u = 0.15`, `0.55` and `0.90` side by side so force/arrow direction, linkages and valve/latch travel match real physics without clipping or detaching.
