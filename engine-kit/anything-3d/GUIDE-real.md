# Realistic 3D

A film that looks like a well-lit 3D animation of the real world: real proportions, real materials, lifelike people. Never a toy: no plain primary-colour blocks, no ball heads, no stick limbs, no object that is a bare box standing in for a thing.

You have a free hand. Write any code. Install anything you need in your box (pip, npm). Build models with any tool. Choose your own shots, lighting and effects. Start every film from `ref/style/demo/index.html`: keep its set-up (the plank wall, lights, materials, headline, tags, framing) and build your subject into it; the page contract must always stay.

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

## The look: a clean studio shot, not a toy
- Every shot is the demo's shot: the plank wall close behind, the subject standing free in front of it and casting its shadow on it. No floor, no room, no furniture, unless the line is about one.
- One clear colour per part, so parts are told apart on a phone: the part the voice is on gets a colour nothing else has. Never two dark parts against each other or against the wall.
- Lay things out to be read: parts the voice counts stand in clean, evenly spaced rows, facing the camera. To show what is inside or behind, lift it out and set it above, in full view.
- Each surface behaves like its material. Glass and clear plastic use `transmission` and `thickness`; anything inside them shows only with `depthWrite: false`.
- What cannot be seen (vapour, air, sound, current) is soft mist, fine particles or a thin glow, never large balls.
- Build what each topic needs; nothing is ready made for it.

## The frame
- One subject upright in the middle of the frame, large: it fills most of the width, seen from slightly above and turned enough to show its depth.
- A headline of 3 to 6 words at the top of each main shot, with the demo's `headline()`.
- At most two white tags at once, with `tag()`, right beside the thing each names, with no pointer lines.
- The captions own the frame from 74% down: tags, the parts that matter, and any words or numbers in the scene (a phone screen, a printed label) stay above it.
- A tag never covers words or numbers in the scene. When the scene already says it, add no tag.

## Materials and light
- MeshPhysicalMaterial: roughness, metalness, clearcoat, sheen for cloth. Make wear and grain with canvas textures (map, bumpMap). Bevel hard edges.
- Soft key light with shadows, a fill, an environment map for reflections, filmic tone mapping. The blurred room gives the depth; gentle bloom on lamps only.
- Keep `mend()` from the demo and call it on everything you load: one zero-length normal blanks the whole frame.
- Every frame is drawn without a graphics card at times: keep it under a few hundred thousand triangles, and at most three lights that cast shadows.

## The world and the mechanics
- Movement follows the real rule: steps on one closed loop, wheels turn by the distance rolled, gears by their tooth ratio. A number on screen matches the spoken one.

## Screen text and camera
- Captions are the app's (`drawCaption`). Never draw your own subtitles. Return every headline and tag that is visible from `window.TEXTS(t)`; they never cover each other, the subject or the captions.
- Wide, medium and close views; the camera keeps moving and reaches what the voice says.

## Look before you finish
Draw stills and contact sheets and fix every one of these: a blank or frozen frame, a cropped head or subject, hands or feet off what they hold or stand on, an arm bent the wrong way, parts floating or passing through each other, a flat toy-like surface, a part hidden behind another.

## Seen on a phone (found in review of a finished film; fix these before you stop)
- Loop: the last second glides the camera back to the first shot's framing and fades chips, labels and rings, so the first and last frames look alike. Rings, tags and the caption ease in from nothing at the start.
- Nothing empty over the picture: no caption bar or label box without text. Tags sit above the caption and never touch it; no pointer lines.
- A "one cubic metre" cube, ruler or box is thin, light and see-through, fully in frame below the captions, never thick dark bars.
- A cut-away is seen side-on with soft glows, never flat translucent rectangles head-on.
- A closing choices card reveals the answer: the right chip grows, glows and gets a tick, the others dim.
