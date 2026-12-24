# Cutaway 3D

A bright, smooth 3D explainer that shows how something works by opening it up: rounded painted shapes and metal, the real place soft behind, a few labels with a line to the part, one gauge. Clean and clear, not a photograph and not a cartoon with outlines.

The storyboard fixes the shots; build each one as it says. Start every film from `ref/style/demo/index.html`: keep its set-up and page contract, and build your topic's own subject and place into it. Its gears and workshop are an example, not the look.

## What the owner wants
- A viewer with the sound off understands every line from the picture alone.
- The look is smooth, colourful 3D that opens the thing up: cutaways, a few labels with a line to the part, one gauge.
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

**Words.** Short headline at the top; **at most three labels**, each with a thin white line and dot ending on the part; a compact arc gauge in the top-right when a value changes. Nothing covers the hero subject.

## The nine rules
1. Choose the place from the topic. A table only when the thing is used on a table.
2. Cut open or see through the thing that is being explained.
3. One colour per part, used in every shot.
4. Every part is visibly fixed to something. Nothing hangs from its wires.
5. A large or long thing gets a wide shot first, then a close-up of the part being explained.
6. Keep true proportions. Keep the camera upright.
7. At most three labels and at most one gauge on screen. Labels in the film's language. **No gauge is the default:** show a gauge **only** when the voice speaks of a measured value that actually changes on screen (heat, pressure, speed, voltage) and moving it teaches the viewer something they cannot see directly. Never add a decorative gauge (`Depth`, `Heat`, etc.) just to fill the corner.
8. Start with something familiar, show it failing, then add one part at a time.
9. Use plain Three.js. Use Sculta only for a shape that comes out wrong that way, and name which in film/TREATMENT.md.

## The kit
`./app/machine.js` has ready machine parts (laminated core, copper winding, bearing, wires, bolt row, fan blade, propeller, pipe, circuit board, cut shell, glass cover): use them before building the same thing yourself. Its top lines list every call.
`./app/kit.js` gives the look; its top lines list every call. Use it for the backdrop, materials, shapes, labels, gauge, camera and drawing. It holds no subject and no place.
- Put the place into `far` (it is drawn soft behind, controlled by `look.js` `blur`, default `3`). Give it three depths: near the subject, the middle, far away.
- The subject goes into `scene`, sharp. Build it with the kit's shapes and plain Three.js.
- A closed housing is cut with `machine.section(f, housing)`: the stage turns the cut to each shot's camera, with solid cut faces, and what is inside stays whole.
- To cut something open, leave the front off, with clean cut faces. `mats.ghost` is only for what is glass or clear in life; never make a solid part see-through to show what is behind it (the frame check counts it as covering).
- What cannot be seen (current, air, heat) is a glowing line, moving dots or `arrow()`.
- Prefer textured kit materials (`mats.brushed(hex)`, `mats.rubber(hex)`, `mats.texturedPaint(hex)`) over flat plastic paint on hero parts, and use `f.coil(...)`, `f.hexBolt(...)` and `f.liquid(...)` (meniscus + ripples) instead of flat boxes or stacked rings.
- A short headline (up to 5 words, in the film's language) at the top of each main shot, with `headline()`, as the starter does.
- Words on screen are the kit's `headline()`, `label()` and `gauge()` only. Labels are kept in the frame and above the captions.
- Every frame follows from t alone.

## One file per shot
`film/look.js` is the look; `film/shots/<id>.js` is one shot each; `film/index.html` only joins them with `./app/stage.js`, as the demo does. A shot file has `place(s)` returning `{ camera, headline, focus, animate? }` (`focus`: the objects the shot is about): build into `s.group` (the place behind into `s.far`), take colours from `s.look`, and never call `f.headline` yourself. `./app/parts/` holds ready parts (`parts/index.json` lists them); `./app/moves.js` holds the named moves.

## Objects
Every real thing of a storyboard film is its own file, `film/objects/<name>.js`, built and checked alone before any picture: `make(f, parent)` returns `{ group, parts, set(move, u) }`, parts by their storyboard names, metres, standing on y = 0. Shots import it, place `group` and drive its moves with `set`; they never model it again. `place()` also returns `objects`: the groups that stand on or are fixed to something.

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
