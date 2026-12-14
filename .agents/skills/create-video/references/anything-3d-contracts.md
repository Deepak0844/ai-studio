# Anything in 3D (`anything-3d`) Contracts & Gotchas

Reference for building free-form Three.js 3D videos with `engine-kit/anything-3d/` and `engine-kit/mango/core/render/`. It follows what the app itself does in `src/server/mango/anything-renderer.ts`.

---

## 1. Pick a kit, then stage `<filmDir>/app/`

| Kit | Guide to read | Use it when |
|---|---|---|
| **3, free drawing (default, what the app uses for new films)** | `engine-kit/anything-3d/GUIDE-free.md` | You write the whole scene: your own shapes, materials, light, scenery. |
| 2, real-look kit | `engine-kit/anything-3d/GUIDE.md` | You want ready sets (`studio`, `room`, `outdoor`, `surround`), kit materials, cut-aways and liquids. |

Run from the repo root before writing `index.html`:

```sh
bash .agents/skills/create-video/scripts/prepare_anything3d_app.sh <filmDir>      # kit 3
bash .agents/skills/create-video/scripts/prepare_anything3d_app.sh <filmDir> 2    # kit 2
```

`app/` is rewritten on every run: never edit files inside it.

**Kit 3** stages:
- `app/captions.js`: `drawCaption(t)`. Also sets `window.APP_CAPTIONS = true` and a default `window.TEXTS`.
- `app/hero.js`: `makePerson(scene, { who, outfit })` (its top comment lines are the API).
- `app/models/person-{hero,worker,farmer,grandmother,shopkeeper,child}.glb`

**Kit 2** stages:
- `app/captions.js` (as above)
- `app/real.js`: `stage`, `mat`, `shapes`, `add`, `people`, `fitShadows`, `filmLight`, `loadSubject`, `V`, `THREE`
- `app/sets.js`: `studio`, `room`, `outdoor`, `surround`, `widen`, `palettes`
- `app/parts.js`: `wheel`, `lamp`, `grille`, `panelLines`
- `app/action.js`: `cutaway`, `wetMass`, `lumps`, `pour`, `liquid`, `flow`, `spin`
- `app/labels.js`: `label(id, words)`
- `app/kit/assets/`: `sky.hdr` and the metal, wood and concrete textures
- `app/models/` and `app/catalog.json`: the cartoon-world library GLBs (preview sheets in `engine-kit/cartoon-world/sheets/`)

### Import map in `index.html`

```html
<script type="importmap">
{
  "imports": {
    "three": "/node_modules/three/build/three.module.js",
    "three/addons/": "/node_modules/three/examples/jsm/"
  }
}
</script>
```

---

## 2. Kit 3 rules (free drawing)

- One page. `window.render(t)` draws the exact scene at t from t alone: no timers, no state kept between frames.
- Build each scene as its own `THREE.Group` and show the one t belongs to. Fade between scenes.
- Set up the light yourself: `renderer.shadowMap`, a warm sun with soft shadows, a hemisphere fill, `ACESFilmicToneMapping`, light fog. Make textures with a canvas in code.
- Size the renderer and camera from `innerWidth` / `innerHeight`, never a fixed 1080×1920, so 720p films are not cropped.
- People come only from `makePerson` in `app/hero.js`: `P.update({ act, at, mood })`, then `P.reach(limb, target, pole)` so hands and feet touch what they hold or stand on. For a walk, `at` = metres walked / 1.2. Never build a person from spheres and boxes, and no close faces.
- Animals, plants and organs: a licensed model (section 5), a cut-away or a close detail. Never a body made of spheres.

## 3. Kit 2 API (`./app/real.js` & `./app/sets.js`)

- **`stage({ bg = "sky", floor, cam, look, fov = 30, exposure, envIntensity, sunI, rot })`**: renderer sized to the window, HDR sky for light and reflections, filmic tone mapping, a sun with 2048 soft shadows, and the camera. `cam` is required. Keep `bg: "sky"` unless you pass a hex colour with `studio()` or a `floor`.
- **Sets:** `studio(scene, { palette, floor: "wood" })`, `room(scene, { palette })` (its window shows the real sky), `outdoor(scene, { palette })`. Palettes: `warm`, `cool`, `fresh`, `site`.
- **`await surround(scene, { place, around, clear, at, camera })`**: fills the place round the subject. Places: `site`, `street`, `farm`, `home`, `factory`.
- **`widen(scene, r = 30)`**: widens the sun's shadow box for scenes wider than ±8 m. `fitShadows(scene, subject)` fits it to the subject.
- **`filmLight(renderer, scene, camera)`**: call `light.render({ focus })` in `window.render(t)` instead of `renderer.render`.
- **`mat.*`**: `paint`, `chrome`, `steel`, `brushed`, `plastic`, `rubber`, `wood`, `stone`, `glass`, `wet`, `emissive`. Prefer these to `new THREE.MeshStandardMaterial`.
- **`shapes.*`**: `rbox`, `lathe`, `tube`, `extrude`, `airfoilWing` (all bevelled).
- **`people.*`**: `hands`, `silhouette`, `far` (no faces).

---

## 4. Contracts that bite in both kits

### A. Captions sit in the upper half
- `app/captions.js` draws English one word at a time at `top: 18%`, and Tamil as the spoken line at `top: 8%`.
- Keep the upper half free of large dark shapes and put part labels beside their part, never over the caption.
- Never draw your own subtitles.

### B. `readcheck.mjs` and `window.TEXTS(t)`
- Return `[{ id, text, x0, y0, x1, y1 }]` (viewport pixels) for every label or readout on screen at t.
- A page that imports `app/captions.js` and shows no labels of its own passes: `window.APP_CAPTIONS` tells readcheck so.
- Exit code `2` (`NOT CHECKED`) means `window.TEXTS` or `window.DUR` is missing, or the page didn't load `captions.js`.
- Each label must stay fully in frame for at least max(1.5, chars / 15 + 1.5) s (chars / 4.5 + 1.5 for CJK). Use `pass: true` only for text that merely passes by.

### C. `events.json` and cutting off the last line
- The page exposes `window.DUR` (seconds, ≤ 600) and `window.EV`: one `{ type: "line", id, t }` for every id in `lines.json`, plus sound events.
- After `core/render/events.mjs`, run `spokenCaptions()` (`src/server/mango/spoken-captions.ts`). It turns `events.json` into `{ dur, ev: <sounds>, lines: { [id]: startSec } }` and writes `words.json` and `cues.json`.
- Check that every line ends by `window.DUR - 0.15`, or `mux.sh -shortest` cuts off the final words.

### D. Kit 2 only: the app's `kitBypass` check
- A kit 2 page that builds most of its materials by hand (`raw >= 6 && raw > kit * 2`) is sent back once to be redrawn.
- A page that uses `stage({ bg: "#hex" })` without a set or floor is sent back too.
- Kit 3 pages are not checked this way.

### E. Memory
- Under SwiftShader or tight container RAM, render with `--workers 2` to `video.mjs`. On macOS, `browser.mjs` uses `MANGO_ANGLE=metal` by default.

---

## 5. Models (licensed only)

- Use only **CC0, CC BY or public domain** models (NASA, Poly Haven, Sketchfab CC0/CC BY). Record each in `<filmDir>/CREDITS` and `<filmDir>/assets.json`: licence, source URL, author.
- Never use non-commercial, editorial or "standard" licensed models, or models ripped from games: a monetised channel is commercial use.
- Poly Haven: search `https://api.polyhaven.com/assets?t=models`, read `https://api.polyhaven.com/files/<id>` (`gltf["1k"]["gltf"]`), and download the `.gltf`, `.bin` and `textures/*` into `<filmDir>/assets/<id>/`, keeping their relative paths.
- Loading: scale the model to its real size, stand it on the ground (lowest point of its bounding box at y = 0), and set `castShadow = receiveShadow = true` on every mesh. Check it with stills from the front, side and back.
- Hide or paint over any visible logo or brand name.
