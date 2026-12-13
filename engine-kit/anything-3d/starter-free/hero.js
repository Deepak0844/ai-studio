// The app's kit people with their baked clips, posed from t alone. The app writes this file fresh before every job; never edit it.
// const P = makePerson(scene, { who: "hero" | "worker" | "farmer" | "grandmother" | "shopkeeper" | "child", outfit: "everyday" | "work" | "rain" (hero only) });
// P.g is the group (feet at its origin, faces +x).
// P.update({ act, at, mood, lean }): act = stand walk run think wave point carry dig hammer sit climb slip shock happy;
// at = seconds into the act; mood = happy worried shocked angry tired. P.ankle() = world position of the nearer ankle.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const load = (f) => new GLTFLoader().loadAsync("./app/models/" + f + ".glb");
const NAMES = ["hero", "worker", "farmer", "grandmother", "shopkeeper", "child"];
const MODELS = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await load("person-" + n)])));
const hero = MODELS.hero; // one skeleton for all: the hero's clips move everyone
const ONCE = new Set(["slip", "shock", "sit"]);

export function makePerson(scene, { who = "hero", outfit = "everyday" } = {}) {
  const root = clone(MODELS[who].scene);
  const g = new THREE.Group(), tilt = new THREE.Group(), turn = new THREE.Group();
  turn.rotation.y = Math.PI / 2; turn.add(root); tilt.add(turn); g.add(tilt); scene.add(g); // the model faces +z, the film walks along +x
  const moods = [], outfits = [];
  root.traverse((o) => {
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
    if (o.name.startsWith("mood_")) moods.push(o);
    if (o.name.startsWith("outfit_")) outfits.push(o);
  });
  if (outfits.some((o) => o.name.startsWith(`outfit_${outfit}_`))) outfits.forEach((o) => (o.visible = o.name.startsWith(`outfit_${outfit}_`)));
  const mixer = new THREE.AnimationMixer(root);
  // Others take the turns of the joints only: the hero's bone lengths would stretch a child or an elder.
  const acts = Object.fromEntries(hero.animations.map((c) => [c.name, mixer.clipAction(who === "hero" ? c : new THREE.AnimationClip(c.name, c.duration, c.tracks.filter((k) => k.name.endsWith(".quaternion"))))]));
  const hands = ["handL", "handR"].map((n) => root.getObjectByName(n));
  const feet = ["footL", "footR"].map((n) => root.getObjectByName(n));
  const P = { g };
  /** World position of the ankle nearer the camera. */
  P.ankle = () => { g.updateMatrixWorld(true); return feet.map((f) => f.getWorldPosition(new THREE.Vector3())).sort((a, b) => b.z - a.z)[0]; };
  P.update = ({ act = "stand", at = 0, mood = "happy", lean = 0 } = {}) => {
    const a = acts[act] || acts.stand, d = a.getClip().duration;
    mixer.stopAllAction(); a.reset().play();
    a.time = ONCE.has(act) ? Math.min(Math.max(at, 0), d - 1e-3) : ((at % d) + d) % d;
    mixer.update(0);
    tilt.rotation.z = lean;
    moods.forEach((o) => (o.visible = o.name.startsWith(`mood_${mood}_`)));
  };
  P.update();
  return P;
}
