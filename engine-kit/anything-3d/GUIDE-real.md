# Realistic 3D

A film that looks like a well-lit 3D animation of the real world: real proportions, real materials, lifelike people. Never a toy: no plain primary-colour blocks, no ball heads, no stick limbs, no object that is a bare box standing in for a thing.

You have a free hand. Write any code. Install anything you need in your box (pip, npm). Build models with any tool. Choose your own shots, lighting and effects. Start every film from `ref/style/demo/index.html`: keep its set-up (the real room behind, the wooden surface, lights, materials, the framing) and build your subject into it. Change the surface or the room only when the story happens somewhere else; the page contract must always stay.

## People
- `./app/people.js` gives four lifelike people with full skeletons, fingers and faces. Its top lines say how to pose them. Use them whenever the story has a person; never build one from shapes. Different roles get different people.
- People touch what they use: hands on handles, feet on steps. Pose every frame from t: `stand()` first, then the rest.

## Build the subject with Sculta
- The thing the film is about, and every object a shot is about, is modelled with Sculta: a bottle, a lock, a motor, an escalator step. Do not make them from Three.js primitives. This is what gives the film its look, so it is not optional.
- In your box: `npm install sculta-3d`, then read `node_modules/sculta-3d/SKILL.md`, and `npx sculta-3d --help` and `npx sculta-3d spec --topic scene`. Build with `npx sculta-3d eval --scene -o parts.glb parts.sculta`, look at it with `--render preview.png`, bring the GLB into film/assets/ with box_get, and move its named parts in the page. Sculta is Z up; the GLB is Y up.
- Give each part its own name, so it can move, be cut open and get its own material in the page.
- Three.js code is for what is not an object: lights, materials, water, mist, particles, ropes, labels, and plain walls and floors far behind.
- Sculta does not take a list inside a list: write two unions instead.
- find_model and get_model are only for other real things around the subject. A model you download any other way is not allowed.

## Build it the way the real one is made
- Before modelling, settle how the real thing is put together: its proportions, what is hollow, which part is inside which, what belongs to this object and what belongs to the thing it connects to, and how many there are of anything the voice counts.
- Never move a part, add one or make one solid to make it easier to see. To show the inside, look into its opening or cut it away.
- When two things fit together, model both, each with its own side of the fit.

## The look: a photograph, not a toy
- Behind the subject is a real place, softly blurred, that also gives the reflections: a CC0 sky or room photo (.hdr) downloaded in your box, brought in with box_get and listed in assets.json. Never a flat colour, a drawn tile wall or a world of simple shapes.
- Each surface behaves like its material. Glass and clear plastic use `transmission` and `thickness`, never plain `opacity`; anything inside them shows only with `depthWrite: false`. Metal, wood, stone and cloth have their own roughness and grain.
- What the line is about is visible at a glance without words: cold, hot, wet, heavy, fast. Choose the light, colour and signs that say it.
- What cannot be seen (vapour, air, sound, current) is soft mist, fine particles or a glow, not balls or beads on sticks.
- Small repeated things (drops, grains, leaves) are many, fine and varied, never a few large identical shapes.
- Set dressing that would look like a toy is left out.
- Build what each topic needs; nothing is ready made for it.

## The frame
- One subject, and what it connects to, large and sharp: it fills most of the width, and a viewer on a phone sees what it is at once.
- A simple setting: the surface it rests on and the softly blurred real photo behind. Nothing else unless the line needs it.
- Keep the background darker and quieter than the subject, so the edges and colours of the subject stand out. Never a washed-out or near-white background.
- At most two short labels on screen at once.

## Materials and light
- MeshPhysicalMaterial: roughness, metalness, clearcoat, sheen for cloth. Make wear and grain with canvas textures (map, bumpMap). Bevel hard edges.
- Soft key light with shadows, a fill, an environment map for reflections, filmic tone mapping. The blurred room gives the depth; gentle bloom on lamps only.
- Keep `mend()` from the demo and call it on everything you load: one zero-length normal blanks the whole frame.
- Every frame is drawn without a graphics card at times: keep it under a few hundred thousand triangles, and at most three lights that cast shadows.

## The world and the mechanics
- A real place around the subject, never an empty colour. Change the place when the story's time or place changes.
- Movement follows the real rule: steps on one closed loop, wheels turn by the distance rolled, gears by their tooth ratio. A number on screen matches the spoken one.

## Screen text and camera
- Captions are the app's (`drawCaption`). Never draw your own subtitles. Short part labels where the voice names them, returned from `window.TEXTS(t)`, never over each other, the subject or the captions.
- Wide, medium and close views; the camera keeps moving and reaches what the voice says.

## Look before you finish
Draw stills and contact sheets and fix every one of these: a blank or frozen frame, a cropped head or subject, hands or feet off what they hold or stand on, an arm bent the wrong way, parts floating or passing through each other, a flat toy-like surface, an empty background.

## Seen on a phone (found in review of a finished film; fix these before you stop)
- Loop: the last second glides the camera back to the first shot's framing and fades chips, labels and rings, so the first and last frames look alike. Rings, labels and the caption ease in from nothing at the start.
- Nothing empty over the picture: no caption bar or label box without text. Labels sit below the captions and never touch a caption box; a pointer never crosses the subject.
- A "one cubic metre" cube, ruler or box is thin, light and see-through, fully in frame below the captions, never thick dark bars.
- A cut-away is seen side-on with soft glows, never flat translucent rectangles head-on.
- A closing choices card reveals the answer: the right chip grows, glows and gets a tick, the others dim.
