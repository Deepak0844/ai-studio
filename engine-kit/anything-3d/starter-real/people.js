// Lifelike people (Microsoft Rocketbox, MIT), posed from t alone. The app writes this file fresh before every job; never edit it.
// import { makePerson } from "./app/people.js";
// const P = await makePerson(scene, { who: "woman1" | "woman2" | "man1" | "man2" });   // about 1.7 m tall, faces +z
// In render(t), pose every frame from t. stand() first (it clears the last pose), then the rest:
//   P.stand(x, y, z, yaw, lean)   feet at (x,y,z); yaw turns about up (0 faces +z, PI/2 faces +x); lean > 0 tips backwards
//   P.hang(s, swing)              arm relaxed by the side, s = "L" | "R"; swing in metres, forward and back
//   P.arm(s, wrist, fingers, palm, curl)  wrist at a world point; fingers and palm are world directions; curl 0 open .. 1.2 fist
//   P.walk(metres, amount)        legs for the ground covered so far, so feet do not slide
//   P.leg(s, ankle, knee)         ankle on a world point, the knee bending toward the knee direction (default: forward)
//   P.turn(bone, axis, angle)     turn one bone about a world axis: Spine1, Neck, Head, Pelvis ...
//   P.mood({ smile, frown, squint, shut, wide, open })   each 0..1
// P.g is the group. P.where(bone) is a bone's world position, e.g. "L_Hand", "R_Foot", "Head". P.dir(v) turns a
// direction from the person's own frame (x = their left, z = their front) to the world.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const wp = (b) => b.getWorldPosition(V());
function spin(b, q) {
  const world = b.getWorldQuaternion(Q()), parent = b.parent.getWorldQuaternion(Q());
  b.quaternion.copy(parent.invert().multiply(q.clone().multiply(world)));
  b.updateMatrixWorld(true);
}
const aim = (b, child, dir) => spin(b, Q().setFromUnitVectors(wp(child).sub(wp(b)).normalize(), dir.clone().normalize()));
/** Where the middle joint of a two-bone limb goes so its end reaches the target. */
function bend(root, mid, end, target, pole) {
  const from = wp(root), a = from.distanceTo(wp(mid)), b = wp(mid).distanceTo(wp(end));
  const d = target.clone().sub(from), len = Math.min(Math.max(d.length(), 0.05), a + b - 0.003);
  d.normalize();
  const along = (a * a - b * b + len * len) / (2 * len), off = Math.sqrt(Math.max(0, a * a - along * along));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  const joint = from.clone().addScaledVector(d, along).addScaledVector(side, off);
  aim(root, mid, joint.sub(from));
  aim(mid, end, from.addScaledVector(d, len).sub(wp(mid)));
}
const MOODS = { smile: ["MouthSmileLeft", "MouthSmileRight"], frown: ["BrowDownLeft", "BrowDownRight", "MouthFrownLeft", "MouthFrownRight"], squint: ["EyeSquintLeft", "EyeSquintRight"], shut: ["EyeBlinkLeft", "EyeBlinkRight"], wide: ["EyeWideLeft", "EyeWideRight", "BrowInnerUp"], open: ["JawOpen"] };

export async function makePerson(scene, { who = "woman1" } = {}) {
  const model = (await new GLTFLoader().loadAsync(`./app/models/${who}.glb`)).scene;
  model.scale.setScalar(0.01);
  const g = new THREE.Group();
  g.add(model);
  scene.add(g);
  const bone = {}, faces = [];
  model.traverse((o) => {
    if (o.isBone) bone[o.name.replace(/^Bip01_?/, "")] ??= o;
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      o.material.map.anisotropy = 8;
      if (o.morphTargetDictionary) faces.push(o);
    }
  });
  g.updateMatrixWorld(true);
  const rest = new Map(Object.values(bone).map((b) => [b, b.quaternion.clone()]));
  const s1 = (s) => (s === "L" ? 1 : -1);
  const P = { g, bone };
  P.dir = (v) => v.clone().applyQuaternion(g.quaternion);
  P.where = (name) => { g.updateMatrixWorld(true); return wp(bone[name]); };
  P.turn = (name, axis, angle) => spin(bone[name], Q().setFromAxisAngle(axis.clone().normalize(), angle));
  P.stand = (x, y, z, yaw = 0, lean = 0) => {
    for (const [b, q] of rest) b.quaternion.copy(q);
    g.position.set(x, y, z);
    g.quaternion.setFromAxisAngle(V(Math.cos(yaw), 0, -Math.sin(yaw)), -lean).multiply(Q().setFromAxisAngle(V(0, 1, 0), yaw));
    g.updateMatrixWorld(true);
    P.mood({});
  };
  P.leg = (s, ankle, knee) => bend(bone[`${s}_Thigh`], bone[`${s}_Calf`], bone[`${s}_Foot`], ankle, knee ?? P.dir(V(0, 0, 1)));
  P.walk = (metres, amount = 1) => {
    const x = P.dir(V(1, 0, 0));
    for (const s of ["L", "R"]) {
      const at = metres * 4.4 + (s === "L" ? 0 : Math.PI);
      P.turn(`${s}_Thigh`, x, -0.42 * Math.sin(at) * amount);
      P.turn(`${s}_Calf`, x, 0.7 * Math.max(0, Math.cos(at)) * amount);
    }
  };
  P.arm = (s, wrist, fingers, palm, curl = 0.25) => {
    const F = bone[`${s}_Forearm`], H = bone[`${s}_Hand`], middle = bone[`${s}_Finger2`];
    bend(bone[`${s}_UpperArm`], F, H, wrist, P.dir(V(s1(s), -0.8, 0.15)));
    aim(H, middle, fingers);
    const axis = wp(middle).sub(wp(H)).normalize();
    const want = palm.clone().addScaledVector(axis, -palm.dot(axis)).normalize();
    const need = () => {
      const n = wp(bone[`${s}_Finger4`]).sub(wp(bone[`${s}_Finger1`])).cross(axis).multiplyScalar(s1(s));
      n.addScaledVector(axis, -n.dot(axis)).normalize();
      return Math.atan2(n.clone().cross(want).dot(axis), n.dot(want));
    };
    // half the turn in the forearm, about its own axis, so the wrist does not twist like a rag
    const fore = wp(H).sub(wp(F)).normalize();
    spin(F, Q().setFromAxisAngle(fore, need() * 0.5 * Math.sign(axis.dot(fore) || 1)));
    aim(H, middle, fingers);
    spin(H, Q().setFromAxisAngle(axis, need()));
    for (const i of [1, 2, 3, 4]) {
      for (const [a, b] of [[`${i}`, `${i}1`], [`${i}1`, `${i}2`]]) {
        const seg = bone[`${s}_Finger${a}`], dir = wp(bone[`${s}_Finger${b}`]).sub(wp(seg)).normalize();
        spin(seg, Q().setFromAxisAngle(dir.cross(want).normalize(), curl));
      }
    }
  };
  P.hang = (s, swing = 0) => {
    const at = P.where(`${s}_UpperArm`).add(P.dir(V(s1(s) * 0.07, -0.52, 0.04 + swing)));
    P.arm(s, at, P.dir(V(0, -1, 0.1)), P.dir(V(-s1(s), 0, 0)), 0.25);
  };
  P.mood = (o) => {
    for (const [key, names] of Object.entries(MOODS)) {
      for (const m of faces) {
        for (const [name, i] of Object.entries(m.morphTargetDictionary)) if (names.some((n) => name.endsWith(n))) m.morphTargetInfluences[i] = o[key] ?? 0;
      }
    }
  };
  P.stand(0, 0, 0);
  return P;
}
