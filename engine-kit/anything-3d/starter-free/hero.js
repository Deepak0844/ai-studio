// The app's kit people with their baked clips, posed from t alone. The app writes this file fresh before every job; never edit it.
// const P = makePerson(scene, { who: "hero" | "worker" | "farmer" | "grandmother" | "shopkeeper" | "child", outfit: "everyday" | "work" | "rain" (hero only) });
// P.g is the group (feet at its origin, faces +x).
// P.update({ act, at, mood, lean }): act = stand walk run think wave point carry dig hammer sit climb slip shock happy;
// at = seconds into the act; mood = happy worried shocked angry tired. P.ankle() = world position of the nearer ankle.
// Walking: an adult's walk clip covers 1.2 m a second, so at = metres walked / 1.2 and the feet do not slide.
// P.where(bone) = world position of a bone, e.g. "upperarmL". P.reach(limb, target, pole), limb = armL armR legL legR:
// after update(), puts that hand or ankle on the world point; the elbow or knee bends toward the pole direction. It returns
// how far short it stops (metres): a point out of reach is never reached by stretching.
// P.press(limb, part, { sole, pole }): after update(), every frame, puts that foot (or hand) flat on the part's face toward it
// (a pedal's pad, a lever's grip), however the part moves; the knee bends forward and up. The stage says when it misses.
// P.sitOn(seat): after update({ act: "sit", ... }), moves the person so they sit on that world point (the middle of the seat's top),
// never sunk into it or hovering: set the turn (P.g.rotation.y) first.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { pressOn, solveLimb } from "./limb.js";

const load = (f) => new GLTFLoader().loadAsync("./app/models/" + f + ".glb");
const NAMES = ["hero", "worker", "farmer", "grandmother", "shopkeeper", "child"];
const MODELS = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await load("person-" + n)])));
const hero = MODELS.hero; // one skeleton for all: the hero's clips move everyone
const ONCE = new Set(["slip", "shock", "sit"]);

export function makePerson(scene, { who = "hero", outfit = "everyday" } = {}) {
  const root = clone(MODELS[who].scene);
  const g = new THREE.Group(), tilt = new THREE.Group(), turn = new THREE.Group();
  turn.rotation.y = Math.PI / 2; turn.add(root); tilt.add(turn); g.add(tilt); scene.add(g); // the model faces +z, the film walks along +x
  g.userData.person = who; // a person beside a subject shows its size (app/scale-check.js)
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
  const bone = (n) => root.getObjectByName(n);
  const CHAINS = { armL: ["upperarmL", "forearmL", "handL"], armR: ["upperarmR", "forearmR", "handR"], legL: ["thighL", "shinL", "footL"], legR: ["thighR", "shinR", "footR"] };
  const at3 = (o) => o.getWorldPosition(new THREE.Vector3());
  const P = { g };
  P.where = (n) => { g.updateMatrixWorld(true); return at3(bone(n)); };
  P.reach = (limb, target, pole = new THREE.Vector3(limb.startsWith("leg") ? 1 : -0.4, limb.startsWith("leg") ? 0 : -1, 0)) => {
    g.updateMatrixWorld(true);
    return solveLimb(THREE, CHAINS[limb].map(bone), target, pole);
  };
  P.press = (limb, part, { sole = 0.07, pole } = {}) => {
    g.updateMatrixWorld(true);
    // the person faces their +x: a knee bends forward and up, an elbow down and back
    const ahead = new THREE.Vector3(1, 0, 0).transformDirection(g.matrixWorld);
    const bend = pole ?? (limb.startsWith("leg") ? ahead.add(new THREE.Vector3(0, 0.6, 0)) : ahead.multiplyScalar(-0.4).add(new THREE.Vector3(0, -1, 0)));
    const { miss } = pressOn(THREE, CHAINS[limb].map(bone), part, { sole, pole: bend });
    g.userData.press = { limb, part: part.name || "its part", miss };
    return miss;
  };
  /** Hip joints sit this far above what the body rests on. shortcut: one figure for every body; measure per model if a child or elder sinks. */
  const SEAT = 0.09;
  P.sitOn = (seat) => {
    g.updateMatrixWorld(true);
    const hip = at3(bone("thighL")).add(at3(bone("thighR"))).multiplyScalar(0.5);
    g.position.add(new THREE.Vector3(seat.x - hip.x, seat.y + SEAT - hip.y, seat.z - hip.z));
    g.updateMatrixWorld(true);
  };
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
