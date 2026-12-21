// The ready places behind a shot. The app copies the places the storyboard names; they load before any shot is built.
//   import { backdrop } from "../app/places.js";
//   backdrop("home", far, { at: [0, -2, 0], size: 1 });   // at: where the place's standing spot goes (under your subject)
// size: your units for one metre. turn: radians about up. places/index.json says what is where in each place.
import * as THREE from "three";
import { Models } from "./places/models.js";
import names from "./places/list.js";

const here = (p) => new URL(`./places/${p}`, import.meta.url).href;
const read = async (p) => {
  const r = await fetch(here(p));
  if (!r.ok) throw new Error(`app/places/${p} is missing`);
  return r.json();
};

const index = names.length ? await read("index.json") : {};
const models = new Models();
const built = new Map();
for (const name of names) {
  const info = await read(`${name}.json`);
  models.surfaces = info.surfaces;
  const over = Object.values(info.lights)[0]?.materials ?? {}; // the first light: the daytime one
  const root = new THREE.Group();
  root.add(models.finish((await models.load(here(`${name}.glb`))).scene.clone(true), null, 0, over));
  // a place's list is in the Blender kit's coordinates (z up); here y is up
  for (const p of info.puts) {
    const thing = models.finish((await models.load(here(`models/${p.name}.glb`))).scene.clone(true), p.paint, 0);
    thing.position.set(p.at[0], p.at[2], -p.at[1]);
    thing.rotation.y = (p.turn * Math.PI) / 180;
    thing.scale.set(p.flip ? -p.scale : p.scale, p.scale, p.scale);
    root.add(thing);
  }
  root.traverse((o) => { o.castShadow = false; }); // behind and blurred: its shadows cost much and show little
  built.set(name, root);
}

export function backdrop(name, parent, { at = [0, 0, 0], size = 1, turn = 0 } = {}) {
  const place = built.get(name);
  if (!place) throw new Error(`The place "${name}" was not copied: it must be a shot's "place" in the storyboard. Copied: ${names.join(", ") || "none"}.`);
  const group = new THREE.Group(), inner = place.clone(true), stand = index[name].stand;
  inner.position.set(-stand[0], -stand[1], -stand[2]);
  // the film has one sky colour; a place that is not under it (space, under water) brings its own round itself
  const { sky } = index[name];
  if (sky) inner.add(new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), new THREE.MeshBasicMaterial({ color: sky, side: THREE.BackSide })));
  group.add(inner);
  group.position.set(...at);
  group.scale.setScalar(size);
  group.rotation.y = turn;
  parent.add(group);
  return group;
}
