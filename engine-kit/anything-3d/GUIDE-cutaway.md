# Cutaway 3D

A bright, smooth 3D explainer that shows how something works by opening it up: rounded painted shapes and metal, the real place soft behind, a few labels with a line to the part, one gauge. Clean and clear, not a photograph and not a cartoon with outlines.

You have a free hand. Write any code and choose your own shots. Start every film from `ref/style/demo/index.html`: keep its set-up and page contract, and build your topic's own subject and place into it. Its gears and workshop are an example, not the look.

## The nine rules
1. Choose the place from the topic. A table only when the thing is used on a table.
2. Cut open or see through the thing that is being explained.
3. One colour per part, used in every shot.
4. Every part is visibly fixed to something. Nothing hangs from its wires.
5. A large or long thing gets a wide shot first, then a close-up of the part being explained.
6. Keep true proportions. Keep the camera upright.
7. At most three labels and one gauge on screen. Labels in the film's language. Show a gauge only when the voice speaks of a value that changes (heat, pressure, speed), and move it with what is seen to change. Otherwise show none.
8. Start with something familiar, show it failing, then add one part at a time.
9. Use plain Three.js. Use Sculta only for a shape that comes out wrong that way, and name which in film/TREATMENT.md.

## The kit
`./app/kit.js` gives the look; its top lines list every call. Use it for the backdrop, materials, shapes, labels, gauge, camera and drawing. It holds no subject and no place.
- Put the place into `far` (it is drawn soft, behind). Give it three depths: near the subject, the middle, far away.
- The subject goes into `scene`, sharp. Build it with the kit's shapes and plain Three.js.
- To cut something open, leave the front off or give the shell `mats.ghost` and `outline()`.
- What cannot be seen (current, air, heat) is a glowing line, moving dots or `arrow()`.
- A short headline (up to 5 words, in the film's language) at the top of each main shot, with `headline()`, as the starter does.
- Words on screen are the kit's `headline()`, `label()` and `gauge()` only. Labels are kept in the frame and above the captions.
- Every frame follows from t alone.

## One file per shot
`film/look.js` is the look; `film/shots/<id>.js` is one shot each; `film/index.html` only joins them with `./app/stage.js`, as the demo does. A shot file has `place(s)` returning `{ camera, headline, animate? }`: build into `s.group` (the place behind into `s.far`), take colours from `s.look`, and never call `f.headline` yourself. `./app/parts/` holds ready parts (`parts/index.json` lists them); `./app/moves.js` holds the named moves.

## People
`./app/hero.js` gives ready people; its top lines say how. Use them when the story has a person; never build one from shapes.

## Look before you finish
Draw stills and look at each one. Fix every clash `window.CLASHES()` reports, every label that points at empty space, and every part that floats.
