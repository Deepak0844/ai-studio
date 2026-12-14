# Realistic 3D

A film that looks like a well-lit 3D animation of the real world: real proportions, real materials, lifelike people. Never a toy: no plain primary-colour blocks, no ball heads, no stick limbs, no object that is a bare box standing in for a thing.

You have a free hand. Write any code. Install anything you need in your box (pip, npm). Build models with any tool. Choose your own shots, lighting and effects. `ref/style/demo/index.html` is a working start you may keep, change or throw away; only the page contract in it must stay.

## People
- `./app/people.js` gives four lifelike people with full skeletons, fingers and faces. Its top lines say how to pose them. Use them whenever the story has a person; never build one from shapes. Different roles get different people.
- People touch what they use: hands on handles, feet on steps. Pose every frame from t: `stand()` first, then the rest.

## Models
- The app gives no ready models. For a machine or product, build it part by part so it can be cut open and each part can move. Sculta is a fast way to do that in your box: `npm install sculta-3d`, then `npx sculta-3d --help` and `npx sculta-3d spec --topic scene`, and read `node_modules/sculta-3d/SKILL.md`. Build with `npx sculta-3d eval --scene -o parts.glb parts.sculta`, bring the GLB into the film with box_get, and move its named parts in the page. Sculta is Z up; the GLB is Y up.
- Sculta does not take a list inside a list: write two unions instead.
- Real-world objects may also come from find_model and get_model. A model you download any other way is not allowed.

## Materials and light
- MeshPhysicalMaterial: roughness, metalness, clearcoat, sheen for cloth. Make wear and grain with canvas textures (map, bumpMap). Bevel hard edges.
- Soft key light with shadows, a fill, an environment map for reflections, filmic tone mapping. Depth of field on close shots, gentle bloom on lamps only.
- Keep `mend()` from the demo and call it on everything you load: one zero-length normal blanks the whole frame.
- Every frame is drawn without a graphics card at times: keep it under a few hundred thousand triangles, and at most three lights that cast shadows.

## The world and the mechanics
- A full place around the subject, never an empty colour. Change the place when the story's time or place changes.
- Movement follows the real rule: steps on one closed loop, wheels turn by the distance rolled, gears by their tooth ratio. A number on screen matches the spoken one.

## Screen text and camera
- Captions are the app's (`drawCaption`). Never draw your own subtitles. Short part labels where the voice names them, returned from `window.TEXTS(t)`, never over each other, the subject or the captions.
- Wide, medium and close views; the camera keeps moving and reaches what the voice says.

## Look before you finish
Draw stills and contact sheets and fix every one of these: a blank or frozen frame, a cropped head or subject, hands or feet off what they hold or stand on, an arm bent the wrong way, parts floating or passing through each other, a flat toy-like surface, an empty background.
