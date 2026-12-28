// The boy of an algorithm film: a rigged character that thinks, points at real places on the thing and cheers when it is done.
// shot.js puts him in for hero: { mood }: never build him yourself, and no other film has him (app/people/LICENSE-SNOW.md).
// His body moves by the library boy's clips, copied bone by bone; his arm, eyes, face and blinks are his own.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const V = (...a) => new THREE.Vector3(...a), Q = () => new THREE.Quaternion();
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const HEIGHT = 1.81; // of the model as it is stored, in metres
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"], FACES = ["smile", "worried", "shocked"];
// Which bone of the library boy each of his follows, in the order they are turned, and the bone each limb points at.
const FROM = { hips: "hips", spine: "spine", ribs: "spine", chest: "chest", neck: "neck", head: "head" }, ORDER = Object.keys(FROM), TIP = {};
for (const s of "LR") {
  for (const n of ["shoulder", "upperarm", "forearm", "hand", "thigh", "shin", "foot"]) { FROM[n + s] = n + s; ORDER.push(n + s); }
  ORDER.push(`toes${s}`);
  Object.assign(TIP, { [`upperarm${s}`]: `forearm${s}`, [`forearm${s}`]: `hand${s}`, [`hand${s}`]: `hand${s}`, [`thigh${s}`]: `shin${s}`, [`shin${s}`]: `foot${s}` });
  for (const f of FINGERS) for (const i of [1, 2, 3]) ORDER.push(f + i + s);
}
/** How far each finger curls. */
const GRIP = { rest: () => 0.06, point: (f, i) => (f === "index" ? -0.13 : f === "thumb" ? 0.35 : i === 1 ? 1 : 1.05) };

/** How much more light his skin gives back, so it looks on screen as it was approved. */
const SKIN = [1.42, 1.3, 1.6];

/** He is ready to be made: hero and lib are the two loaded models. */
export function coderOf(hero, lib) {
  /** One boy, standing in parent. play(keys, t) poses him from the keys and t alone, whatever was drawn before.
   *  key: { t, act: "think" | "stand" | "happy", mood, look, aim, turn }: look and aim are world points, turn is about up. */
  function makeCoder(parent, { height = 1.62 } = {}) {
    let at = [0, 0, 0], turn = 0, arm = "L";
    const scale = height / HEIGHT, root = new THREE.Group(), body = clone(hero.scene), src = clone(lib.scene), mixer = new THREE.AnimationMixer(src);
    const acts = Object.fromEntries(lib.animations.map((a) => [a.name, mixer.clipAction(a)])), faces = [];
    root.name = "coder";
    root.userData.person = "coder";
    root.add(body);
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !/eye_dots|teeth|gums|tongue/.test(o.name);
      o.receiveShadow = true;
      o.frustumCulled = false;
      // The kit's light takes some of his wheat tone away: the skin alone gets it back.
      if (/^x_skin/.test(o.material.name)) o.material.color.setRGB(...SKIN);
      for (const k of ["map", "normalMap"]) if (o.material[k]) o.material[k].anisotropy = 8;
      if (o.morphTargetDictionary) faces.push(o);
    });

    // Both at rest, in their own space: every later turn is a turn away from this.
    root.updateMatrixWorld(true);
    src.updateMatrixWorld(true);
    const turnOf = (o) => o.getWorldQuaternion(Q()), spotOf = (o) => o.getWorldPosition(V());
    const B = {}, rQ = {}, rP = {}, sQ = {}, sP = {}, lined = {}, holder = {}, curl = {};
    for (const n of ORDER) {
      B[n] = body.getObjectByName(n);
      rQ[n] = turnOf(B[n]);
      rP[n] = spotOf(B[n]);
      if (FROM[n]) { const o = src.getObjectByName(FROM[n]); sQ[n] = turnOf(o); sP[n] = spotOf(o); }
    }
    for (const n of ORDER) {
      let p = B[n].parent;
      while (p && !ORDER.includes(p.name)) p = p.parent;
      holder[n] = p?.name ?? null;
      lined[n] = Q();
      if (!TIP[n]) continue;
      const from = n.startsWith("hand") ? `forearm${n.at(-1)}` : n;
      const his = rP[TIP[n]].clone().sub(rP[from]).normalize(), theirs = spotOf(src.getObjectByName(TIP[n])).sub(spotOf(src.getObjectByName(from))).normalize();
      lined[n].setFromUnitVectors(his, theirs);
    }
    const legs = (rP.thighL.y - rP.footL.y) / (sP.thighL.y - sP.footL.y);
    const hipsTurn = turnOf(B.hips.parent), hipsIn = B.hips.parent.matrixWorld.clone().invert();
    /** The way each palm faces, in the hand's own turn, and the line each finger bends round. */
    const palm = {};
    for (const s of "LR") {
      const along = rP[`middle1${s}`].clone().sub(rP[`hand${s}`]).normalize(), face = rP[`index1${s}`].clone().sub(rP[`pinky1${s}`]).cross(along).normalize();
      if (face.x * (s === "L" ? 1 : -1) > 0) face.negate();
      palm[s] = face.clone().applyQuaternion(rQ[`hand${s}`].clone().invert());
      for (const f of FINGERS) for (const i of [1, 2, 3]) {
        const d = rP[f + Math.min(3, i + 1) + s].clone().sub(rP[f + Math.min(2, i) + s]).normalize();
        curl[f + i + s] = d.cross(face).normalize().applyQuaternion(rQ[f + i + s].clone().invert());
      }
    }

    /** Every bone's own turn for one moment of a clip. */
    let playing = "";
    const poseOf = (clip, time, mood, grip) => {
      if (playing !== clip) { mixer.stopAllAction(); acts[clip].reset().play(); playing = clip; }
      mixer.setTime(time);
      src.updateMatrixWorld(true);
      const world = {}, own = {};
      for (const n of ORDER) {
        const p = holder[n], up = p ? world[p] : hipsTurn;
        if (FROM[n]) {
          world[n] = turnOf(src.getObjectByName(FROM[n])).multiply(sQ[n].clone().invert()).multiply(lined[n]).multiply(rQ[n]);
          own[n] = up.clone().invert().multiply(world[n]);
        } else {
          own[n] = (p ? rQ[p] : hipsTurn).clone().invert().multiply(rQ[n]);
          if (curl[n]) own[n].multiply(Q().setFromAxisAngle(curl[n], GRIP[grip[n.at(-1)] ?? "rest"](n.slice(0, -2), Number(n.at(-2)))));
          world[n] = up.clone().multiply(own[n]);
        }
      }
      return { own, hips: rP.hips.clone().add(spotOf(src.getObjectByName("hips")).sub(sP.hips).multiplyScalar(legs)), face: { [mood === "happy" ? "smile" : mood]: 1 } };
    };
    const between = (a, b, k) => ({ own: Object.fromEntries(ORDER.map((n) => [n, a.own[n].clone().slerp(b.own[n], k)])), hips: a.hips.clone().lerp(b.hips, k), face: Object.fromEntries(FACES.map((m) => [m, mix(a.face[m] ?? 0, b.face[m] ?? 0, k)])) });
    /** Turns a bone, in the world, by the turn that brings one line onto another. */
    const swing = (name, from, to, k) => {
      const o = B[name], up = turnOf(o.parent), now = turnOf(o);
      now.premultiply(Q().slerp(Q().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()), k));
      o.quaternion.copy(up.invert().multiply(now));
      o.updateMatrixWorld(true);
    };
    /** Bends an arm so that its wrist comes to a place, the elbow on its own side. */
    const reach = (s, to, k) => {
      const [u, f, h] = ["upperarm", "forearm", "hand"].map((n) => n + s), a = spotOf(B[u]), elbow = spotOf(B[f]), l1 = elbow.distanceTo(a), l2 = spotOf(B[h]).distanceTo(elbow);
      const way = to.clone().sub(a), d = Math.min(way.length(), (l1 + l2) * 0.995);
      way.normalize();
      const bend = elbow.clone().sub(a);
      bend.addScaledVector(way, -bend.dot(way));
      if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0);
      bend.normalize();
      const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), put = a.clone().addScaledVector(way, l1 * c).addScaledVector(bend, l1 * Math.sqrt(1 - c * c));
      swing(u, elbow.sub(a), put.sub(a), k);
      const e = spotOf(B[f]);
      swing(f, spotOf(B[h]).sub(e), a.addScaledVector(way, d).sub(e), k);
    };
    /** Points the fingers one way and turns the palm another. */
    const lay = (s, dir, face, k) => {
      const h = `hand${s}`, d = dir.clone().normalize(), flat = (v) => v.addScaledVector(d, -v.dot(d)).normalize();
      swing(h, spotOf(B[`middle1${s}`]).sub(spotOf(B[h])), d, k);
      swing(h, flat(palm[s].clone().applyQuaternion(turnOf(B[h]))), flat(face.clone()), k);
    };

    const fresh = () => ({ shown: null, old: null, key: "", since: 0, aim: null, aimK: 0, look: null, lookK: 0, turn: null, chinK: 0 });
    let m = fresh();
    /** One moment on from the one before it. */
    const step = (key, now, dt) => {
      const follow = (v, to, rate) => v + (to - v) * (1 - Math.exp(-rate * dt));
      const { act = "stand", mood = "calm", aim, look } = key, id = `${act}${mood}${!!aim}`;
      if (id !== m.key) Object.assign(m, { old: m.shown, since: now, key: id });
      const k = m.old ? ease((now - m.since) / 0.32) : 1, want = poseOf(act, now % 4, mood, aim ? { [arm]: "point" } : {}), p = k < 1 ? between(m.old, want, k) : want;
      m.shown = p;
      for (const n of ORDER) B[n].quaternion.copy(p.own[n]);
      B.hips.position.copy(p.hips.clone().applyMatrix4(hipsIn));
      const to = key.turn ?? turn;
      m.turn = m.turn === null ? to : follow(m.turn, to, 9);
      root.position.set(...at);
      root.rotation.y = m.turn;
      root.scale.setScalar(scale);
      root.updateMatrixWorld(true);

      // Eyes, head and a little of the chest go to what he looks at.
      m.lookK = follow(m.lookK, look ? 1 : 0, 8);
      if (look) m.look = m.look ? m.look.lerp(V(...look), 1 - Math.exp(-12 * dt)) : V(...look);
      let eye = 0;
      if (m.look && m.lookK > 0.01) {
        const l = root.worldToLocal(m.look.clone()).sub(root.worldToLocal(spotOf(B.head))), yaw = clamp(Math.atan2(l.x, l.z), -1, 1), up = clamp(Math.atan2(l.y, Math.hypot(l.x, l.z)), -0.34, 0.45);
        const sway = (n, y, x) => {
          const o = B[n], above = turnOf(o.parent), mine = turnOf(root), by = mine.clone().multiply(Q().setFromEuler(new THREE.Euler(-x, y, 0, "YXZ"))).multiply(mine.invert());
          o.quaternion.copy(above.invert().multiply(by.multiply(turnOf(o))));
          o.updateMatrixWorld(true);
        };
        sway("chest", yaw * 0.18 * m.lookK, up * 0.08 * m.lookK);
        sway("neck", yaw * 0.25 * m.lookK, up * 0.3 * m.lookK);
        sway("head", yaw * 0.32 * m.lookK, up * 0.45 * m.lookK);
        eye = clamp(yaw * 0.9, -1, 1) * m.lookK;
      }
      // The arm points at a real place.
      m.aimK = follow(m.aimK, aim ? 1 : 0, 9);
      if (aim) m.aim = m.aim ? m.aim.lerp(V(...aim), 1 - Math.exp(-11 * dt)) : V(...aim);
      if (m.aim && m.aimK > 0.01) {
        const [sh, u, f, h] = ["shoulder", "upperarm", "forearm", "hand"].map((n) => n + arm), d = m.aim.clone().sub(spotOf(B[u])).normalize(), line = spotOf(B[u]).sub(spotOf(B[sh]));
        swing(sh, line, line.clone().normalize().lerp(d, 0.22), m.aimK);
        swing(u, spotOf(B[f]).sub(spotOf(B[u])), d.clone().add(V(0, -0.13, 0)), m.aimK);
        swing(f, spotOf(B[h]).sub(spotOf(B[f])), m.aim.clone().sub(spotOf(B[f])), m.aimK);
        swing(h, spotOf(B[`index1${arm}`]).sub(spotOf(B[h])), m.aim.clone().sub(spotOf(B[h])), m.aimK);
      }
      // One hand on the chin while he thinks, the other under its elbow.
      m.chinK = follow(m.chinK, act === "think" ? 1 : 0, act === "think" ? 13 : 9);
      if (m.chinK > 0.01) {
        const s = arm === "L" ? "R" : "L", other = arm, side = s === "L" ? 1 : -1, up = V(0, 1, 0), ahead = V(0, 0, 1).applyAxisAngle(up, m.turn), right = V(1, 0, 0).applyAxisAngle(up, m.turn);
        const tilt = turnOf(B.head).multiply(rQ.head.clone().invert()), chin = spotOf(B.head).add(V(side * 0.026, -0.098, 0.118).multiplyScalar(scale).applyQuaternion(tilt)), dir = V(-side * 0.32, 1, 0.1).applyQuaternion(tilt).normalize();
        reach(s, chin.addScaledVector(dir, -0.112 * scale), m.chinK);
        lay(s, dir, V(-side * 0.25, 0.1, -1).applyQuaternion(tilt), m.chinK);
        reach(other, spotOf(B[`forearm${s}`]).addScaledVector(right, side * -0.075 * scale).addScaledVector(ahead, 0.035 * scale).add(V(0, -0.02 * scale, 0)), m.chinK);
        lay(other, right.clone().multiplyScalar(side).addScaledVector(ahead, 0.2), up.clone().addScaledVector(ahead, -0.5), m.chinK);
      }
      // Feet on the floor; only a jump of joy leaves it, and never goes under it.
      root.updateMatrixWorld(true);
      const low = Math.min(...["footL", "footR", "toesL", "toesR"].map((n) => (spotOf(B[n]).y - at[1]) / scale - rP[n].y));
      if (act !== "happy" || low < 0) { root.position.y = at[1] - low * scale; root.updateMatrixWorld(true); }
      const beat = (now + 0.9) % 2.7, blink = beat < 0.16 ? 1 - Math.abs(beat / 0.08 - 1) : 0;
      for (const { morphTargetDictionary: d, morphTargetInfluences: i } of faces) {
        for (const f of FACES) i[d[f]] = (p.face[f] ?? 0) * (1 - 0.6 * blink);
        i[d.blink] = blink;
        i[d.look] = eye * (1 - blink);
      }
    };
    parent?.add(root);
    return {
      root, bones: B,
      /** Where he stands, the way he faces, and the arm he points with. */
      place(p) { ({ at, turn, arm } = p); },
      // What he does now leans on the moment before, so the last second is played again from a fresh start for every picture.
      play(keys, t) {
        m = fresh();
        for (let k = 30; k >= 0; k--) {
          const now = t - k / 30;
          step(keys.reduce((a, b) => (b.t <= now ? b : a)), now + 100, k === 30 ? 0 : 1 / 30);
        }
      },
    };
  }
  return { makeCoder };
}

/** Loads him and the library boy whose clips he moves by. */
export async function loadCoder() {
  const load = (file) => new GLTFLoader().loadAsync(new URL(file, import.meta.url).href);
  return coderOf(await load("./people/coder.glb"), await load("./models/person-hero.glb"));
}

const WIDE = 0.62, DEEP = 0.4; // the room he takes
/** Where he stands by a thing (box: { min, max }), on its floor, so that from the camera he covers none of the spots the steps look at:
 *  beside it, in front of a part nobody looks at, or behind a low one. turn: towards the camera; side: 1 when the spots are to
 *  his left hand, as the camera sees him from the front. */
export function heroSpot({ min, max }, spots, camera, { height = 1.62, fov = 30, aspect = 9 / 16, tall = 0.62, race = false } = {}) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.01, 1000);
  cam.position.set(...camera.pos);
  cam.lookAt(...camera.look);
  cam.updateMatrixWorld(true);
  const flat = (p) => { const n = V(...p).project(cam); return [n.x, n.y]; };
  const area = (points) => { const p = points.map(flat), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const corners = (a, b) => [a[0], b[0]].flatMap((x) => [a[1], b[1]].flatMap((y) => [a[2], b[2]].map((z) => [x, y, z])));
  const size = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]), both = (r, q) => size([Math.max(r[0], q[0]), Math.max(r[1], q[1]), Math.min(r[2], q[2]), Math.min(r[3], q[3])]);
  const thing = area(corners(min, max)), seen = spots.map(flat), middle = (min[0] + max[0]) / 2, w = max[0] - min[0];
  const rows = [["side", (min[2] + max[2]) / 2], ["front", max[2] + 0.55], ["front", max[2] + 1.1], ["front", max[2] + 1.7], ...(max[1] - min[1] < 1.1 ? [["behind", min[2] - 0.55]] : [])];
  // Nearer to the camera he is bigger in the picture: some of the way from the thing to it.
  const way = camera.pos[2] - max[2];
  if (way > 3) for (const part of [0.2, 0.27, 0.34, 0.41, 0.48]) rows.push(["front", max[2] + part * way, part]);
  const xs = Array.from({ length: 17 }, (_, i) => middle + (i / 8 - 1) * (w / 2 + WIDE));
  let best = null;
  for (const [row, z, part = 0] of rows) for (const across of xs) {
    const x = across + part * (camera.pos[0] - across);
    if (row === "side" && Math.abs(x - middle) < w / 2 + WIDE / 2) continue;
    const r = area(corners([x - WIDE / 2, min[1], z - DEEP / 2], [x + WIDE / 2, min[1] + height, z + DEEP / 2])), room = 0.03;
    const covers = row === "behind" ? 0 : seen.filter(([a, b]) => a > r[0] - room && a < r[2] + room && b > r[1] - room && b < r[3] + room).length;
    const out = 1 - both(r, [-0.96, -0.62, 0.96, 0.7]) / size(r);
    // In a race he may stand before some of the many places the slow way passes, as few as can be.
    const cost = (race ? 8 / Math.max(1, seen.length) : 100) * covers + 6 * out + 5 * Math.max(0, tall - (r[3] - r[1])) + (row === "behind" ? 2.5 : 2) * (both(r, thing) / size(r)) + 0.15 * Math.abs(x - middle) / (w / 2 + WIDE);
    if (!best || cost < best.cost - 1e-9) best = { cost, row, at: [x, min[1], z] };
  }
  const { at, row } = best, to = spots.length ? spots.reduce((a, p) => a.map((v, i) => v + p[i] / spots.length), [0, 0, 0]) : [middle, 0, 0];
  const side = flat(to)[0] >= flat([at[0], to[1], at[2]])[0] ? 1 : -1, front = Math.atan2(camera.pos[0] - at[0], camera.pos[2] - at[2]);
  return { at, turn: front, side, row };
}

/** What he does while steps run: he thinks, points at each looked-at item in its turn (never faster than an arm can), and is
 *  happy only at the end of a run that found or settled something. spot(i): the world point
 *  of what step i looks at, or null. */
export function heroKeys(states, { from, to, span, dur, mood = "calm", turn = 0, side = 1, eye }, spot) {
  const steps = states.length - 1, rest = turn + side * 0.25, busy = turn + side * 0.95, n = to - from;
  const cheers = to >= steps && states[steps].done.size > 0, calm = mood === "happy" && !cheers ? "calm" : mood;
  const at = (i) => (i >= 1 && i <= steps ? spot(i) : null);
  if (n <= 0) return [cheers && mood === "happy" ? { t: 0, act: "happy", mood: "happy", look: eye, turn: turn + side * 0.15 } : { t: 0, act: "think", mood: calm, look: at(Math.min(to + 1, steps)) ?? eye, turn: rest }];
  const keys = [{ t: 0, act: "think", mood: calm, look: at(from + 1) ?? eye, turn: rest }], each = ((span[1] - span[0]) * dur) / n;
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = Math.max(0.05, span[0] * dur + i * each - 0.2), p = at(from + i + 1);
    if (!p || t - last < 0.45) continue;
    keys.push({ t, act: "stand", mood: calm, look: p, aim: p, turn: busy });
    last = t;
  }
  if (cheers) keys.push({ t: span[1] * dur + 0.25, act: "happy", mood: "happy", look: eye, turn: turn + side * 0.15 });
  return keys;
}
