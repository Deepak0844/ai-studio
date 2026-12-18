# Realistic 3D

A film that looks like a well-lit 3D animation of the real world: real proportions, real materials, lifelike people. Never a toy: no plain primary-colour blocks, no ball heads, no stick limbs, no object that is a bare box standing in for a thing.

You have a free hand. Write any code. Install anything you need in your box (pip, npm). Build models with any tool. Choose your own shots, lighting and effects. Start every film from `ref/style/demo/index.html`: keep its camera, headline, tags and page contract, and replace its world with the one your topic happens in. The demo's home and table are an example, not the look.

## People
- `./app/people.js` gives four lifelike people with full skeletons, fingers and faces. Its top lines say how to pose them. Use them whenever the story has a person; never build one from shapes. Different roles get different people.
- People touch what they use: hands on handles, feet on steps. Pose every frame from t: `stand()` first, then the rest.

## Build the subject with Sculta
- The thing the film is about, and every object a shot is about, is modelled with Sculta: a bottle, a lock, a motor, an escalator step. Do not make them from Three.js primitives. This is what gives the film its look, so it is not optional.
- In your box: `npm install sculta-3d`, then read `node_modules/sculta-3d/SKILL.md`, and `npx sculta-3d --help` and `npx sculta-3d spec --topic scene`. Build with `npx sculta-3d eval --scene -o parts.glb parts.sculta`, look at it with `--render preview.png`, bring the GLB into film/assets/ with box_get, and move its named parts in the page. Sculta is Z up; the GLB is Y up.
- Give each part its own name, so it can move, be cut open and get its own material in the page.
- Three.js code is for what is not an object: lights, materials, water, mist, particles, ropes, labels, and the setting far behind (walls, floors, furniture, sky).
- Sculta does not take a list inside a list: write two unions instead.
- find_model and get_model are only for other real things around the subject. A model you download any other way is not allowed.

## Build it the way the real one is made
- Before modelling, settle how the real thing is put together: its proportions, what is hollow, which part is inside which, what belongs to this object and what belongs to the thing it connects to, and how many there are of anything the voice counts.
- Never move a part, add one or make one solid to make it easier to see. To show the inside, look into its opening or cut it away.
- When two things fit together, model both, each with its own side of the fit.

## Design this film's own world first
Every film looks different, whatever the topic: a machine, food, the body, money, history, software, nature, space. Before drawing, decide these from the topic and the script, and write them into film/TREATMENT.md:
- **The place** where this really happens: a street, a farm, a factory floor, the sea bed, inside a pipe, inside the body, inside a chip, orbit. A home only when the topic is at home. For a topic with no place of its own (interest on a loan, how memory works), build one that stands for it and can be walked through: a town where the money moves, a warehouse of shelves.
- **The journey of scale:** the widest view that sets the scene, the thing, the smallest detail that explains it, and how the camera travels between them.
- **The signature moment:** one view the viewer has not seen, that makes the explanation click: a wall taken away, a ride along the pipe, something unseen made visible as it crosses from one place to another.
- **The mood:** time of day, ground, and 3 or 4 main colours taken from the topic. Not the colours and layout of the last film or of the demo.

Then build it as one open, continuous 3D world with things near and far that the camera moves through. Never a backdrop behind a prop, never one isometric corner view all film. Show who or what the line is about where it is: a neighbour means a second home, a queue means people waiting, millions means a whole city.

## The picture changes with the story
One world is not one view. Something new comes on screen every 2 to 4 seconds, and each step of the explanation gets the kind of picture that shows it best. Mark each shot in film/TREATMENT.md with its kind:
- **The world:** where it happens, wide or close.
- **Inside:** a wall, a shell or a skin taken away, or the camera going in: the pump, the artery, the chip.
- **The unseen made visible:** air as moving dots, force as arrows, signal as rings, heat as glow, money as coins.
- **Like something you know:** one short visit to another place that does the very same thing (treading water for lift), then back.
- **A test:** the real experiment staged plainly in the world.
- **A flat card:** a rule, a comparison, a chart or a step to take (next section).
- **The big number:** large in the upper part of the frame at the moment the voice says it, a unit beside it; a countdown or a counter that runs when time or amount matters. Only numbers from FACTS.md.

The colour and light of the world **changes with the story**: calm for the opening, darker or hotter when the problem bites, clear again for the fix. The part that matters is the one bright colour in that shot.
The first frame shows the thing with a headline whose key words are in that bright colour; the last frames come back to the same view, changed by what was learned.

## 3D or a flat card
Choose for each step by what the viewer has to see, and write the choice in film/TREATMENT.md:
- **3D** for where something is, what it looks like inside and how it moves: waves crossing a wall, a message leaving one person and reaching another, a pump pushing.
- **A flat card** for what has no shape: a rule (with the key it opens, without it it does not), before and after, right and wrong, numbers side by side, the setting to press. A phone screen or a chart drawn small inside the 3D world cannot be read: put it on a card.
- The card lies over the same world, blurred and darkened, with `makeCard()` from `./app/card.js` (the demo does): the film stays one piece. It fades in, stays as long as the line that needs it, and goes. Never a plain full screen.
- One idea on a card, drawn large: the same things and colours the 3D shot showed, arrows from cause to result, `tick` and `cross` for right and wrong.

## Understood with the sound off
The picture explains; the voice and captions only add to it.
- Cover the captions and mute it: a stranger can still say what each step shows. Look at your stills with `?clean` (no captions) and fix every step that needs the words.
- A headline of up to 5 words and at most two short labels. No sentences on screen.
- Direction is an arrow or something travelling. Right and wrong are a tick and a cross. Each person or side keeps one colour all film.
- The thing that matters carries into the next shot (the same message, coin or drop), so the steps read as one chain.

## World and camera
- `./app/world.js` (its top lines say how): `makeWorld` gives sky, ground, sun and haze for day, dusk or night, with ready trees, cars, roads, lamps, a town, cut-open rooms and visible waves; `flight` and `around` move the camera. Use what fits and build everything else yourself: the ready things are only a start, and a world made only of them looks like every other.
- One unit is one metre. **True sizes**: a router is far smaller than a sofa, a sofa than a car. A small thing is shown by taking the camera close, never by making it big.
- The camera flies: wide, dive in, circle the thing, pull back. Each shot has a new angle and height; it eases, and never passes through a wall or under the ground. Get wide views from high and to one side, close views low.
- Something in the world is always moving: the thing that works, and life around it (cars, people, water, smoke).
- Call `world.bake()` once after the still things are added.

## The look
- One clear colour per part, so parts are told apart on a phone: the part the voice is on gets a colour nothing else has. Never two dark parts against each other or against what is behind them.
- Lay things out to be read: parts the voice counts stand in clean, evenly spaced rows, facing the camera. To show what is inside or behind, lift it out and set it above, in full view.
- Each surface behaves like its material. Glass and clear plastic use `transmission` and `thickness`; anything inside them shows only with `depthWrite: false`.
- What cannot be seen (vapour, air, sound, current) is soft mist, fine particles or a thin glow, never large balls.
- Model what makes the real thing look real: seams, vents, switches, screws, contacts, a cord, a rim. Name a trailing lead `cord` or `cable`, so it does not make the subject small in the frame.
- Call `finish(model)` from `./app/look.js` and name each Sculta material so it knows it: chrome, steel (brushed), plastic_red (any name starting plastic), paint, gold, aluminium, rubber, blade, lid_clear.
- The subject itself is yours to build for each topic; nothing is ready made for it.
- `makeSetting` in `./app/look.js` (a soft-blurred kitchen, study or works behind one object) is only for a film that is one object on one table from start to end.

## The frame
- What the line is about is large and in the middle of the frame, turned to show its depth: when the voice is on a thing, it fills most of the width.
- A headline of up to 5 words at the top of each main shot, with the demo's `headline()`.
- At most two white tags at once, with `tag()`, right beside the thing each names, with no pointer lines.
- A diagram may also name each of its parts with `plate()` (the outlets of a tower, the layers of a battery): small, at the part, all inside the frame.
- The captions own the frame from 74% down: tags, the parts that matter, and any words or numbers in the scene (a phone screen, a printed label) stay above it.
- A tag never covers words or numbers in the scene. When the scene already says it, add no tag.

## Materials and light
- MeshPhysicalMaterial: roughness, metalness, clearcoat, sheen for cloth. Make wear and grain with canvas textures (map, bumpMap). Bevel hard edges.
- The world gives the sun, fill, reflections and haze; keep filmic tone mapping. Near and far things give the depth; gentle bloom on lamps only.
- Call `finish()` on everything you load, downloaded models too: it mends zero-length normals, and one of those blanks the whole frame.
- Every frame is drawn without a graphics card at times: keep it under a few hundred thousand triangles, and at most three lights that cast shadows.

## The world and the mechanics
- Movement follows the real rule: steps on one closed loop, wheels turn by the distance rolled, gears by their tooth ratio. A number on screen matches the spoken one.

## Screen text and camera
- Captions are the app's (`drawCaption`). Never draw your own subtitles. Return every headline, tag and plate that is visible from `window.TEXTS(t)` (the demo does); they never cover each other, the subject or the captions.
- Wide, medium and close views; the camera keeps moving and reaches what the voice says.

## Look before you finish
Draw stills and contact sheets and fix every one of these: a blank or frozen frame, a cropped head or subject, hands or feet off what they hold or stand on, an arm bent the wrong way, parts floating or passing through each other, a flat toy-like surface, a part hidden behind another.

## Seen on a phone (found in review of a finished film; fix these before you stop)
- Loop: the last second glides the camera back to the first shot's framing and fades chips, labels and rings, so the first and last frames look alike. Rings, tags and the caption ease in from nothing at the start.
- Nothing empty over the picture: no caption bar or label box without text. Tags sit above the caption and never touch it; no pointer lines.
- A "one cubic metre" cube, ruler or box is thin, light and see-through, fully in frame below the captions, never thick dark bars.
- A cut-away is seen side-on with soft glows, never flat translucent rectangles head-on.
- A closing choices card reveals the answer: the right chip grows, glows and gets a tick, the others dim.
