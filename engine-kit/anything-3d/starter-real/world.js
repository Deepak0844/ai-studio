// The open 3D world of the Realistic 3D look, written over before every drawing job. One unit is one metre.
//   import { makeWorld, flight, around } from "./app/world.js";
//   const world = makeWorld(scene, { time: "dusk", ground: "grass" });  // time: "day" | "dusk" | "night"
//                                  // ground: "grass" | "paving" | "floor" | "sand" | "snow" | "water" | any colour number
//   ...build the place the topic happens in: the ready things below, your own shapes, your Sculta models...
//   world.bake();                  // once, after everything that never moves is added: joins it so frames draw fast
//   const fly = flight(camera, [{ t: 0, ...around(wholeThing, camera, { yaw: 0.6, lift: 0.4, fill: 0.9 }) }, { t: 5, ...around(part, camera) }], { world });
//   in render(t): fly(t);          // then place labels, then renderer.render(scene, camera)
// Ready things (each takes metres; `into` is the group to add to, left out it joins the still world):
//   world.box(w, h, d, colour, x, y, z, into)   world.cyl(topR, bottomR, h, colour, x, y, z, into)
//   world.tree(x, z, size)   world.lamp(x, z)   world.car(x, z, colour, yaw) -> a group you may move
//   world.road(x, z, length, yaw)   world.town({ clear: 16 })  // buildings all round, none within `clear` metres
//   world.room({ x, y, z, w, d, h, wall, floor }) -> group   // a home or workshop cut open: back and left wall, floor
//   world.sofa(colour, into)   world.table(w, d, h, into)     // stand on y = 0 of their group
//   world.signal(x, y, z, colour, radius) -> { update(t, strength) }   // waves in the air: radio, sound, heat
// A colour is a number (0x3f7a80); world.mat(colour, roughness, extra) gives the material for your own shapes.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { photo } from "./look.js";
import { pathAt } from "./flight.js";

const TIMES = {
  day: { sky: ["#3f7fd6", "#a9d2f5", "#e8f4ff"], fog: 0xd5e7f7, sun: [0xfff2dc, 2.4], fill: [0xcfe0ff, 0x6b5b45, 0.8], windows: 0 },
  dusk: { sky: ["#2a4a8c", "#8f8fc4", "#f5b48a"], fog: 0xc99a9a, sun: [0xffdcb4, 2.2], fill: [0xcfe0ff, 0x5a4636, 0.7], windows: 0.9 },
  night: { sky: ["#070b1e", "#141d44", "#33406e"], fog: 0x2a3358, sun: [0x9db8ff, 1.1], fill: [0x5b6fb0, 0x1a1420, 0.6], windows: 1.4 },
};
const GROUNDS = { grass: 0x57744c, paving: 0x8d877f, floor: 0x8a6a4a, sand: 0xd9bf8c, snow: 0xe9eef5, water: 0x2d6f8e };

export function makeWorld(scene, { time = "dusk", ground = "grass" } = {}) {
  const look = TIMES[time] ?? TIMES.dusk;
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const picture = (w, h, draw) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  scene.background = picture(8, 512, (g) => {
    const k = g.createLinearGradient(0, 0, 0, 512);
    look.sky.forEach((colour, i) => k.addColorStop([0, 0.14, 0.3][i], colour));
    g.fillStyle = k;
    g.fillRect(0, 0, 8, 512);
  });
  scene.fog = new THREE.Fog(look.fog, 40, 130);
  scene.environment = photo;
  scene.environmentIntensity = 0.5;
  scene.environmentRotation.y = 1.9;
  const sun = new THREE.DirectionalLight(...look.sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  scene.add(sun, sun.target, new THREE.HemisphereLight(...look.fill));

  const still = new THREE.Group();
  scene.add(still);
  const mats = new Map();
  const mat = (color, roughness = 0.65, extra = {}) => {
    const key = `${color}|${roughness}|${JSON.stringify(extra)}`;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
    return mats.get(key);
  };
  const add = (geometry, material, x, y, z, into = still) => {
    const o = new THREE.Mesh(geometry, material);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    o.userData.kit = true; // made here: bake() may join it
    into.add(o);
    return o;
  };
  const skin = (c) => (typeof c === "number" ? mat(c) : c);
  const box = (w, h, d, c, x, y, z, into) => add(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.06, w / 3, h / 3, d / 3)), skin(c), x, y, z, into);
  const cyl = (top, bottom, h, c, x, y, z, into) => add(new THREE.CylinderGeometry(top, bottom, h, 24), skin(c), x, y, z, into);
  const group = (x, y, z, yaw = 0, into = still) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    into.add(g);
    return g;
  };

  const floor = add(new THREE.PlaneGeometry(600, 600), mat(GROUNDS[ground] ?? ground, ground === "water" ? 0.2 : 0.95), 0, -0.02, 0, scene);
  floor.rotation.x = -Math.PI / 2;

  function tree(x, z, size = 1) {
    cyl(0.14 * size, 0.2 * size, 1.4 * size, 0x6b4630, x, 0.7 * size, z);
    for (let i = 0; i < 5; i++) add(new THREE.IcosahedronGeometry((0.6 + rnd() * 0.25) * size, 1), mat([0x4f7f3a, 0x66964a, 0x7aa655][i % 3], 0.85), x + (rnd() - 0.5) * size, (1.8 + rnd() * 0.7) * size, z + (rnd() - 0.5) * size);
  }
  function lamp(x, z) {
    cyl(0.06, 0.09, 3.4, 0x23252b, x, 1.7, z);
    add(new THREE.SphereGeometry(0.2, 16, 12), mat(0xfff0c0, 0.4, { emissive: 0xffd27a, emissiveIntensity: 0.4 + look.windows }), x, 3.5, z);
  }
  function car(x, z, colour = 0xd4452f, yaw = 0) {
    const g = group(x, 0, z, yaw, scene), paint = mat(colour, 0.25, { metalness: 0.3 });
    box(4, 0.7, 1.8, paint, 0, 0.7, 0, g);
    box(2.2, 0.65, 1.65, paint, -0.2, 1.3, 0, g);
    box(2.24, 0.4, 1.68, mat(0x1b2733, 0.1, { metalness: 0.7 }), -0.2, 1.36, 0, g);
    for (const dx of [-1.3, 1.3]) for (const dz of [-0.92, 0.92]) cyl(0.38, 0.38, 0.28, 0x1c1d22, dx, 0.38, dz, g).rotation.x = Math.PI / 2;
    bake(g);
    return g;
  }
  function road(x, z, length = 120, yaw = 0, width = 6) {
    const g = group(x, 0, z, yaw);
    box(length, 0.04, width + 3, 0xb7ada0, 0, 0, 0, g);
    box(length, 0.04, width, 0x34333a, 0, 0.015, 0, g);
    for (let i = -length / 2; i < length / 2; i += 4) box(1.8, 0.02, 0.16, 0xf2e3b0, i, 0.045, 0, g);
  }
  const lit = () => picture(64, 128, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 64, 128);
    for (let i = 4; i < 60; i += 12) for (let j = 4; j < 124; j += 13) if (rnd() < 0.4) { g.fillStyle = "#ffd58a"; g.fillRect(i, j, 6, 8); }
  });
  function town({ clear = 18, reach = 75 } = {}) {
    const faces = [lit(), lit(), lit()];
    const paints = [0xc99a8a, 0xc9b287, 0x9fb0a8, 0xa9a4bd, 0xd0a68c, 0x8f9fb8].map((c, i) => mat(c, 0.85, { emissive: 0xffffff, emissiveMap: faces[i % 3], emissiveIntensity: look.windows }));
    for (let x = -reach; x <= reach; x += 9) for (let z = -reach; z <= reach * 0.3; z += 9) {
      if (Math.hypot(x, z) < clear || (z > -clear && x > 0)) continue; // the side the camera usually looks from stays open
      const h = 4 + rnd() * (Math.hypot(x, z) > 40 ? 16 : 8), w = 5 + rnd() * 2, paint = paints[Math.floor(rnd() * paints.length)];
      box(w, h, w, paint, x + rnd() * 2, h / 2, z + rnd() * 2);
    }
  }
  function room({ x = 0, y = 0, z = 0, w = 6, d = 5, h = 2.9, wall = 0xd08a68, floor: boards = 0x9a6b45 } = {}) {
    const g = group(x, y, z);
    box(w, 0.2, d, boards, 0, -0.1, 0, g);
    box(w, h, 0.18, wall, 0, h / 2, -d / 2 - 0.09, g);
    box(0.18, h, d + 0.18, wall, -w / 2 - 0.09, h / 2, -0.09, g);
    box(1.3, 1.1, 0.06, mat(0xbfe0ff, 0.1, { emissive: 0x8fb8ff, emissiveIntensity: 0.5 }), w * 0.1, h * 0.58, -d / 2 + 0.02, g); // window
    box(1.46, 0.09, 0.1, 0xf2eee6, w * 0.1, h * 0.58 - 0.6, -d / 2 + 0.04, g);
    return g;
  }
  function sofa(colour = 0x2f4d8f, into) {
    const g = group(0, 0, 0, 0, into), cloth = mat(colour, 0.95);
    box(2.2, 0.32, 0.9, cloth, 0, 0.3, 0, g);
    box(2.2, 0.6, 0.26, cloth, 0, 0.7, -0.34, g);
    for (const x of [-1.12, 1.12]) box(0.24, 0.55, 0.92, cloth, x, 0.42, 0, g);
    for (const x of [-0.52, 0.52]) box(0.98, 0.16, 0.66, cloth, x, 0.53, 0.08, g);
    return g;
  }
  function table(w = 1.2, d = 0.7, h = 0.75, into) {
    const g = group(0, 0, 0, 0, into), timber = mat(0x8a5a32, 0.45);
    box(w, 0.06, d, timber, 0, h - 0.03, 0, g);
    for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) cyl(0.035, 0.025, h - 0.06, 0x23252b, x, (h - 0.06) / 2, z, g);
    return g;
  }
  function signal(x, y, z, colour = 0x3fdcff, radius = 3, into = scene) {
    const g = group(x, y, z, 0, into);
    const rings = [0.25, 0.55, 1].map((k, i) => {
      const shell = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.BackSide, toneMapped: false });
      const line = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.8 - i * 0.18, depthWrite: false, toneMapped: false });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(radius * k, 40, 24), shell), ring = new THREE.Mesh(new THREE.TorusGeometry(radius * k, radius * 0.006, 6, 96), line);
      ring.rotation.x = Math.PI / 2;
      g.add(ball, ring);
      return { ball, ring, shell, line, base: line.opacity, k };
    });
    return {
      group: g,
      update(t, strength = 1) {
        for (const r of rings) {
          const beat = (t * 0.45 + r.k) % 1, size = 0.86 + beat * 0.28;
          r.ball.scale.setScalar(size);
          r.ring.scale.setScalar(size);
          r.line.opacity = r.base * (1 - 0.6 * beat) * strength;
          r.shell.opacity = 0.09 * (1 - 0.5 * beat) * strength;
        }
      },
    };
  }

  // Joins the kit's own meshes that share a material, group by group, so each group keeps its place and size (around() can
  // still frame it). Your models, people and anything in a group marked userData.moves are left alone.
  function bake(root = still) {
    if (root.userData.moves) return;
    const by = new Map();
    for (const o of [...root.children]) {
      if (!o.userData.kit || !o.isMesh || o.children.length || o.material.transparent) { if (o.isGroup) bake(o); continue; }
      o.updateMatrix();
      const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geometry.applyMatrix4(o.matrix);
      (by.get(o.material) ?? by.set(o.material, []).get(o.material)).push(geometry);
      o.removeFromParent();
    }
    for (const [material, parts] of by) add(mergeGeometries(parts), material, 0, 0, 0, root);
  }

  // Keeps the sharp shadows where the camera is looking, near or far.
  function focus(at, dist) {
    const half = Math.min(40, Math.max(1.5, dist * 0.55));
    sun.target.position.copy(at);
    sun.position.set(0.5, 0.75, 0.6).multiplyScalar(half * 3).add(at);
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.1, far: half * 7 });
    sun.shadow.camera.updateProjectionMatrix();
    scene.fog.near = 40 + dist;
    scene.fog.far = 130 + dist;
  }
  focus(new THREE.Vector3(), 30);

  return { mat, box, cyl, group, tree, lamp, car, road, town, room, sofa, table, signal, bake, focus, random: rnd };
}

/** The view that fits `object` in the frame between the headline and the captions. fill: share of the width it takes. */
export function around(object, camera, { yaw = 0.6, lift = 0.3, fill = 0.85 } = {}) {
  const box = new THREE.Box3().setFromObject(object), at = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const wide = Math.abs(Math.cos(yaw)) * size.x + Math.abs(Math.sin(yaw)) * size.z;
  const dist = Math.max(wide / (2 * fill * tan * camera.aspect), size.y / (1.05 * tan)) + Math.max(size.x, size.z) / 2;
  return { at: at.toArray(), dist, yaw, lift };
}

/** fly(t) puts the camera where the views say: a smooth fly, dive and circle. Views: {t, at, dist, yaw, lift}. */
export function flight(camera, views, { world } = {}) {
  const at = new THREE.Vector3();
  return (t) => {
    const v = pathAt(views, t);
    at.fromArray(v.at);
    camera.position.set(Math.sin(v.yaw) * Math.cos(v.lift), Math.sin(v.lift), Math.cos(v.yaw) * Math.cos(v.lift)).multiplyScalar(v.dist).add(at);
    camera.near = Math.max(0.03, v.dist * 0.04);
    camera.far = 400;
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.03, innerWidth, innerHeight); // above the captions
    camera.lookAt(at);
    camera.updateMatrixWorld();
    world?.focus(at, v.dist);
    return v;
  };
}
