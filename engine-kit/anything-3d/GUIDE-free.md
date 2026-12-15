# Anything in 3D

You write the whole 3D page yourself, from nothing, in Three.js: your own shapes, materials, lighting, scenery, movement and on-screen readouts. There is no ready kit and no ready set. Do not ask for any. The one ready thing is the kit people: when the story needs a person, use `makePerson` from `./app/hero.js` (its top lines say how) and never build a person from shapes. A real object may come in as a model through find_model and get_model; everything around it is yours to write.

## One world, one function
- One page. `window.render(t)` draws the exact scene at time t from t alone: no timers, no stored state between frames.
- Build each scene of the film as its own `THREE.Group` (or its own place in one world) and show the one t belongs to. Fade between scenes.
- Set `renderer.shadowMap`, a warm sun with soft shadows, a hemisphere fill, filmic tone mapping and light fog. Make textures you need with a canvas in code.

## A full world around the subject
- Never a subject on an empty colour. Build the surroundings the story happens in: sky, hills, ground with grass or paving, trees, buildings, a yard, a construction site, props.
- Change the place when the story's time or place changes. Far things are simple; the subject is detailed.
- Keep scenery out of the line between the camera and the subject.

## Mechanics that are right
- Compute movement from the real rule: a load rises by how much rope is pulled, a wheel turns by the distance rolled, gears turn by their tooth ratio, a crane's jib, trolley and hook move as separate parts.
- A number shown on screen matches the spoken number and what the picture does.
- Draw ropes and cables as tubes through computed points, so they sag, wrap and tighten.
- People come from `makePerson`. Pose them from t with `P.update({ act, at })`, then `P.reach(limb, target, pole)` so hands stay on the rope or handle and feet on what they stand on. Time a walk by the ground covered (`at` = metres / 1.2) so feet do not slide. No close faces.

## Screen text
- Captions are the app's (`drawCaption`). Never draw your own subtitles.
- Add readouts (force, height, weight, count) and short part labels where the voice names them. Never overlap each other, the subject or the caption box. Return them from `window.TEXTS(t)`.

## Camera
- Wide, medium and close views; the camera moves to reach what the voice says.

## Look before you finish
Draw stills and contact sheets and fix every one of these: overlapping labels, something standing in front of the camera, parts pointing the wrong way, the subject cropped or tiny, floating objects, hands off the rope, an empty-looking background.

## Seen on a phone (found in review of a finished film; fix these before you stop)
- Loop: the last second glides the camera back to the first shot's framing and fades chips, labels and rings, so the first and last frames look alike. Rings, labels and the caption ease in from nothing at the start.
- Nothing empty over the picture: no caption bar or label box without text. Labels sit below the captions and never touch a caption box; a pointer never crosses the subject.
- A "one cubic metre" cube, ruler or box is thin, light and see-through, fully in frame below the captions, never thick dark bars.
- A cut-away is seen side-on with soft glows, never flat translucent rectangles head-on.
- A closing choices card reveals the answer: the right chip grows, glows and gets a tick, the others dim.
