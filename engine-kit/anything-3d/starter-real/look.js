// The settings and materials of the Realistic 3D look, written over before every drawing job.
//   import { photo, makeSetting, finish } from "./app/look.js";
//   scene.environment = photo;                    // reflections and soft light of a real room
//   finish(model);                                // true materials, by the name each Sculta part was given
//   const set = await makeSetting("kitchen", { camera }); scene.add(set.ground);   // "kitchen" | "study" | "industry"
//   in render(t), after the camera has moved: set.draw();
// The page's renderer must be made with { alpha: true } and the scene keeps no background: the setting is drawn on its own
// canvas behind the page, softly blurred. Everything here is seeded, so every frame and every process draws the same.
// Build your subject about 4 wide and 5 tall, standing on y = 0 around the origin, and set the camera before makeSetting.
// A topic none of these suit: build your own setting the same way (copy the shape of the builders below).
import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

export const photo = await new RGBELoader().loadAsync(new URL("./room.hdr", import.meta.url).href);
photo.mapping = THREE.EquirectangularReflectionMapping;

const seeded = (start) => { let s = start; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

function texture(size, draw, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- materials ----

const brushed = texture(512, (g, s) => {
  const rnd = seeded(5);
  g.fillStyle = "#b4b4b4";
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "40,40,40" : "255,255,255"},${0.08 + rnd() * 0.14})`;
    g.fillRect(rnd() * s - 100, rnd() * s, 60 + rnd() * 300, 1);
  }
}, { srgb: false });

const COOL = new THREE.Color(0.86, 0.94, 1.08); // the room photo is warm: keeps metal from turning yellow

// A zero-length normal (bevels, models built by code) turns into a blank frame.
function mend(geometry) {
  const n = geometry.attributes.normal;
  if (!n) return;
  for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.01)) n.setXYZ(i, 0, 1, 0);
}

// Wraps the brushing round the part's own upright axis.
function wrapUv(geometry) {
  const p = geometry.attributes.position;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox, c = box.getCenter(new THREE.Vector3()), h = box.max.y - box.min.y || 1;
  const uv = [];
  for (let i = 0; i < p.count; i++) uv.push(Math.atan2(p.getZ(i) - c.z, p.getX(i) - c.x) / (2 * Math.PI) + 0.5, (p.getY(i) - box.min.y) / h);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
}

/** Physical materials by the Sculta material's name: chrome, steel (brushed), plastic…, paint, gold, aluminium, rubber,
 * blade (see-through plastic), lid_clear. Another name keeps its own colour, metalness and roughness. Gives shadows. */
export function finish(model) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    mend(o.geometry);
    const s = o.material, name = s.name || "";
    o.castShadow = o.receiveShadow = !s.transparent;
    if (s.map || Array.isArray(s)) return; // a downloaded model keeps its own pictures
    const m = new THREE.MeshPhysicalMaterial({ name, color: s.color, metalness: s.metalness, roughness: s.roughness, emissive: s.emissive, emissiveIntensity: s.emissiveIntensity, transparent: s.transparent, opacity: s.opacity, side: s.side });
    if (s.transmission > 0) Object.assign(m, { transmission: s.transmission, thickness: s.thickness, ior: s.ior });
    if (name.startsWith("plastic") || name === "paint") Object.assign(m, { clearcoat: 0.7, clearcoatRoughness: 0.12 });
    if (name === "chrome") { m.color.multiply(COOL); Object.assign(m, { metalness: 1, roughness: 0.16, envMapIntensity: 1.3 }); }
    if (name === "steel") { wrapUv(o.geometry); m.color.multiply(COOL); Object.assign(m, { metalness: 1, roughness: 0.46, roughnessMap: brushed, envMapIntensity: 1.25 }); }
    if (name === "gold") Object.assign(m, { metalness: 1, roughness: 0.22, emissive: m.color.clone(), emissiveIntensity: 0.15 });
    if (name === "aluminium") Object.assign(m, { metalness: 1, roughness: 0.34 });
    if (name === "rubber") Object.assign(m, { metalness: 0, roughness: 0.6 });
    if (name === "blade") Object.assign(m, { transparent: true, opacity: 0.82, clearcoat: 1, side: THREE.DoubleSide });
    if (name === "lid_clear") Object.assign(m, { transmission: 0.85, thickness: 0.3, ior: 1.49 });
    o.material = m;
  });
}

// ---- settings ----

const WALL = -8; // the back wall of a room, behind a subject standing at the origin
const FAR = -22; // the far things outdoors

function surface(kind) {
  const rnd = seeded(7);
  const draw = {
    stone: (g, s) => {
      g.fillStyle = "#1b1b1d";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 14000; i++) {
        const v = rnd();
        g.fillStyle = v < 0.6 ? "rgba(95,95,100,.55)" : v < 0.9 ? "rgba(160,150,135,.55)" : "rgba(225,215,200,.7)";
        g.beginPath();
        g.arc(rnd() * s, rnd() * s, 0.5 + rnd() * rnd() * 4, 0, 7);
        g.fill();
      }
    },
    wood: (g, s) => {
      for (let i = 0; i < 7; i++) {
        const y = (i * s) / 7;
        g.fillStyle = `hsl(${24 + rnd() * 5} ${46 + rnd() * 8}% ${28 + rnd() * 9}%)`;
        g.fillRect(0, y, s, s / 7);
        for (let k = 0; k < 70; k++) {
          g.strokeStyle = `rgba(45,20,6,${0.08 + rnd() * 0.18})`;
          g.lineWidth = 0.6 + rnd() * 2;
          const o = y + (rnd() * s) / 7;
          g.beginPath();
          g.moveTo(0, o);
          g.bezierCurveTo(s * 0.3, o + rnd() * 10 - 5, s * 0.7, o + rnd() * 10 - 5, s, o);
          g.stroke();
        }
        g.fillStyle = "rgba(30,14,4,.65)";
        g.fillRect(0, y, s, 3);
      }
    },
    concrete: (g, s) => {
      g.fillStyle = "#5d5a57";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 16000; i++) {
        g.fillStyle = rnd() < 0.5 ? "rgba(30,28,26,.35)" : "rgba(170,165,155,.28)";
        g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 3);
      }
      g.strokeStyle = "rgba(25,22,20,.6)";
      g.lineWidth = 4;
      for (let i = 0; i <= 4; i++) { g.strokeRect(i * 256, -5, 256, s + 10); g.strokeRect(-5, i * 256, s + 10, 256); }
    },
  }[kind];
  const [repeat, extra] = {
    stone: [[5, 6], { roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.25, envMapIntensity: 0.35 }],
    wood: [[3, 4], { roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.3, envMapIntensity: 0.22 }],
    concrete: [[3, 4], { roughness: 0.7, envMapIntensity: 0.4 }],
  }[kind];
  return new THREE.MeshPhysicalMaterial({ map: texture(1024, draw, { repeat }), ...extra });
}

// What a builder is given: `at(u, v, z)` is the world point the home camera sees at that share of the frame.
function tools(room, camera, z) {
  const home = camera.clone();
  home.updateMatrixWorld();
  const at = (u, v, depth = z) => {
    const p = new THREE.Vector3(u * 2 - 1, 1 - v * 2, 0.5).unproject(home).sub(home.position);
    return p.multiplyScalar((depth - home.position.z) / p.z).add(home.position);
  };
  const mat = (color, roughness = 0.5, metalness = 0, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });
  const put = (geometry, material, x, y, zz, cast = true) => {
    const o = new THREE.Mesh(geometry, material);
    o.position.set(x, y, zz);
    o.castShadow = cast;
    o.receiveShadow = true;
    room.add(o);
    return o;
  };
  const box = (w, h, d, material, x, y, zz) => put(new THREE.BoxGeometry(w, h, d), material, x, y, zz);
  const lathe = (points, material, x, y, zz, s) => put(new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p[0] * s, p[1] * s)), 48), material, x, y, zz);
  return { at, mat, put, box, lathe, width: at(1, 0.5).x - at(0, 0.5).x };
}

function window_(t, rnd, s) {
  const { at, mat, put, box } = t;
  const a = at(-0.04, 0.21), b = at(0.4, 0.46), w = b.x - a.x, h = a.y - b.y, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const view = texture(512, (g, n) => {
    const sky = g.createLinearGradient(0, 0, 0, n);
    sky.addColorStop(0, "#bfe4ff");
    sky.addColorStop(0.65, "#f4fbff");
    sky.addColorStop(1, "#cfe6b0");
    g.fillStyle = sky;
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `hsla(${80 + rnd() * 50} 45% ${28 + rnd() * 30}% / .85)`;
      g.beginPath();
      g.ellipse(rnd() * n, n - rnd() * rnd() * n * 0.55, 6 + rnd() * 14, 4 + rnd() * 9, rnd() * 3, 0, 7);
      g.fill();
    }
  });
  put(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: view, toneMapped: false }), cx, cy, WALL - 0.2, false);
  const frame = mat(0xf1ece0, 0.4), bar = 0.28 * s;
  for (const [ww, hh, x, y] of [[w + bar, bar, cx, a.y], [w + bar, bar * 1.8, cx, b.y], [bar, h, a.x, cy], [bar, h, b.x, cy], [bar * 0.6, h, cx, cy], [w, bar * 0.6, cx, cy]]) box(ww, hh, 0.35, frame, x, y, WALL);
}

function shelf(t, s, u0, u1, v) {
  const a = t.at(u0, v), b = t.at(u1, v);
  t.box(b.x - a.x, 0.22 * s, 1.4, t.mat(0x7a4a28, 0.5), (a.x + b.x) / 2, a.y - 0.11 * s, WALL + 0.5);
  return a.y;
}

function plant(t, rnd, s) {
  const x = t.at(0.07, 0.5).x;
  t.lathe([[0, 0], [0.6, 0], [0.85, 1.1], [0.95, 1.15], [0, 1.15]], t.mat(0xb5603a, 0.7), x, 0, WALL + 2, s * 1.1);
  for (let i = 0; i < 60; i++) {
    const leaf = t.put(new THREE.SphereGeometry(0.34 * s, 12, 8), t.mat(new THREE.Color().setHSL(0.28 + rnd() * 0.07, 0.55, 0.2 + rnd() * 0.18), 0.5), x + (rnd() - 0.5) * 1.9 * s, (1.5 + rnd() * 1.9) * s, WALL + 2 + (rnd() - 0.5) * s);
    leaf.scale.set(1, 0.5, 0.25);
    leaf.rotation.set(rnd(), rnd(), rnd() * 3);
  }
}

function kitchen(t) {
  const { at, mat, put } = t, rnd = seeded(11), s = t.width / 10;
  const tiles = texture(1024, (g, n) => {
    g.fillStyle = "#d8d4c8";
    g.fillRect(0, 0, n, n);
    const w = n / 6;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      g.fillStyle = `hsl(${168 + rnd() * 8} ${22 + rnd() * 6}% ${50 + rnd() * 9}%)`;
      g.fillRect(i * w + 5, j * w + 5, w - 10, w - 10);
      const shine = g.createLinearGradient(i * w, j * w, i * w + w, j * w + w);
      shine.addColorStop(0, "rgba(255,255,255,.22)");
      shine.addColorStop(0.5, "rgba(255,255,255,0)");
      g.fillStyle = shine;
      g.fillRect(i * w + 5, j * w + 5, w - 10, w - 10);
    }
  }, { repeat: [4, 4] });
  put(new THREE.PlaneGeometry(90, 70), mat(0xffffff, 0.25, 0, { map: tiles }), 0, 12, WALL - 0.3, false);
  window_(t, rnd, s);
  const steel = mat(0xc9ccd0, 0.24, 1), brass = mat(0xc79a4a, 0.3, 1);
  const tin = (u, y, r, h, m = steel) => {
    const x = at(u, 0.5).x;
    t.lathe([[0, 0], [r, 0], [r, h], [r * 1.06, h + 0.04], [r * 0.9, h + 0.18], [0, h + 0.22]], m, x, y, WALL + 0.5, s);
    put(new THREE.SphereGeometry(0.13 * s, 16, 10), m, x, y + (h + 0.3) * s, WALL + 0.5);
  };
  const jar = (u, y, fill, r = 0.42, h = 1.25) => {
    const x = at(u, 0.5).x;
    put(new THREE.CylinderGeometry(r * s, r * s, h * 0.72 * s, 32), mat(fill, 0.8), x, y + h * 0.36 * s, WALL + 0.5);
    put(new THREE.CylinderGeometry(r * 1.08 * s, r * 1.08 * s, h * s, 32), mat(0xffffff, 0.05, 0, { transparent: true, opacity: 0.22, depthWrite: false }), x, y + h * 0.5 * s, WALL + 0.5, false);
    put(new THREE.CylinderGeometry(r * 0.85 * s, r * 0.85 * s, 0.22 * s, 32), brass, x, y + (h + 0.11) * s, WALL + 0.5);
  };
  let y = shelf(t, s, 0.52, 1.04, 0.295);
  jar(0.6, y, 0xc0391b);
  jar(0.7, y, 0xd99a12);
  jar(0.8, y, 0x5c3a1e);
  tin(0.93, y, 0.55, 1.0);
  y = shelf(t, s, 0.56, 1.04, 0.44);
  tin(0.65, y, 0.62, 1.15);
  tin(0.79, y, 0.5, 0.85, brass);
  jar(0.91, y, 0x7d8c3a, 0.46, 1.4);
  plant(t, rnd, s);
}

function study(t) {
  const { at, mat, put, box } = t, rnd = seeded(13), s = t.width / 10;
  put(new THREE.PlaneGeometry(90, 70), mat(0x3f6f86, 0.85), 0, 12, WALL - 0.3, false);
  window_(t, rnd, s);
  const brass = mat(0xc79a4a, 0.3, 1), wood = mat(0x7a4a28, 0.5), dark = mat(0x222226, 0.4);
  const books = (u, y, n) => {
    let x = at(u, 0.5).x;
    for (let i = 0; i < n; i++) {
      const w = (0.26 + rnd() * 0.24) * s, h = (1.0 + rnd() * 0.7) * s;
      box(w, h, s, mat(new THREE.Color().setHSL(rnd(), 0.45, 0.42), 0.6), x + w / 2, y + h / 2, WALL + 0.5);
      box(w * 1.01, 0.09 * s, 1.01 * s, brass, x + w / 2, y + h * 0.8, WALL + 0.5);
      x += w + 0.04 * s;
    }
  };
  let y = shelf(t, s, 0.52, 1.04, 0.295);
  books(0.56, y, 8);
  put(new THREE.SphereGeometry(0.5 * s, 32, 20), mat(0x2f7fb5, 0.35), at(0.92, 0.5).x, y + 0.75 * s, WALL + 0.5);
  put(new THREE.CylinderGeometry(0.1 * s, 0.34 * s, 0.3 * s, 24), brass, at(0.92, 0.5).x, y + 0.14 * s, WALL + 0.5);
  y = shelf(t, s, 0.56, 1.04, 0.44);
  books(0.8, y, 5);
  box(1.3 * s, 1.6 * s, 0.15, wood, at(0.65, 0.5).x, y + 0.8 * s, WALL + 0.4);
  box(s, 1.3 * s, 0.16, mat(0xf0c96a, 0.8), at(0.65, 0.5).x, y + 0.8 * s, WALL + 0.42);
  const x = at(0.93, 0.5).x; // desk lamp
  put(new THREE.CylinderGeometry(0.6 * s, 0.7 * s, 0.2 * s, 32), dark, x, 0.1 * s, WALL + 2.5);
  put(new THREE.CylinderGeometry(0.08 * s, 0.08 * s, 2.6 * s, 12), dark, x - 0.25 * s, 1.35 * s, WALL + 2.5).rotation.z = 0.2;
  put(new THREE.ConeGeometry(0.75 * s, 0.9 * s, 32, 1, true), mat(0xe4a52b, 0.35, 0.3, { side: THREE.DoubleSide }), x - 0.75 * s, 2.65 * s, WALL + 2.5).rotation.z = -0.5;
  plant(t, rnd, s);
}

function industry(t, room) {
  const { at, put } = t, rnd = seeded(17), s = t.width / 20;
  room.background = texture(1024, (g, n) => {
    const sky = g.createLinearGradient(0, 0, 0, n);
    sky.addColorStop(0, "#0f1b3d");
    sky.addColorStop(0.34, "#3b4a7c");
    sky.addColorStop(0.52, "#c66b63");
    sky.addColorStop(0.64, "#f7b26a");
    sky.addColorStop(1, "#f7b26a");
    g.fillStyle = sky;
    g.fillRect(0, 0, n, n);
  });
  const far = t.mat(0x56607a, 0.45, 0.6), deep = t.mat(0x2c3148, 0.6, 0.4);
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffe6a0, toneMapped: false });
  const lamp = (x, y, z) => put(new THREE.SphereGeometry(0.09 * s, 8, 6), bulb, x, y, z, false);
  put(new THREE.PlaneGeometry(200, 60), deep, 0, -30, FAR - 1, false);
  for (const [u, v, w] of [[0.07, 0.2, 0.7], [0.17, 0.23, 0.5], [0.83, 0.19, 0.6], [0.93, 0.1, 0.55], [0.72, 0.29, 0.4], [0.29, 0.32, 0.35]]) {
    const x = at(u, 0.5).x, top = Math.max(2, at(u, v).y);
    put(new THREE.CylinderGeometry(w * s, w * s * 1.08, top, 24), far, x, top / 2, FAR);
    for (let k = 1; k < 5; k++) {
      put(new THREE.TorusGeometry(w * s * 1.3, 0.05 * s, 6, 32), deep, x, (top * k) / 5, FAR).rotation.x = Math.PI / 2;
      lamp(x + (rnd() - 0.5) * w * s * 2.4, (top * k) / 5 + 0.1 * s, FAR + w * s * 1.4);
    }
    lamp(x, top + 0.2 * s, FAR);
  }
  for (const [u, w, h] of [[0.02, 2.0, 1.6], [0.24, 1.6, 1.2], [0.78, 1.8, 1.4], [1.0, 2.2, 1.9]]) {
    const x = at(u, 0.5).x;
    put(new THREE.CylinderGeometry(w * s, w * s, h * s, 40), far, x, (h * s) / 2, FAR + 2);
    put(new THREE.SphereGeometry(w * s, 40, 12, 0, 7, 0, Math.PI / 2), far, x, h * s, FAR + 2).scale.y = 0.3;
    for (let k = 0; k < 4; k++) lamp(x + (rnd() - 0.5) * w * s * 1.6, rnd() * h * s, FAR + 2 + w * s);
  }
  for (let i = 0; i < 7; i++) put(new THREE.CylinderGeometry(0.1 * s, 0.1 * s, t.width * 1.2, 8), deep, 0, (0.3 + rnd() * 2.2) * s, FAR + 1 + rnd()).rotation.z = Math.PI / 2;
}

const SETTINGS = {
  kitchen: { build: kitchen, ground: "stone", depth: WALL, light: 0.55, sun: [0xfff0d8, 2.1] },
  study: { build: study, ground: "wood", depth: WALL, light: 0.55, sun: [0xfff0d8, 2.1] },
  industry: { build: industry, ground: "concrete", depth: FAR, light: 0.25, sun: [0xffa25e, 2.2] },
};

// A camera that looks down steeply sees only the surface, and the setting stands behind it: holds the camera at most this
// far above what it looks at, with the same distance and turn.
const LIFT = 0.21;
function level(camera, target) {
  const v = camera.position.clone().sub(target), d = v.length();
  if (!(Math.asin(v.y / d) > LIFT)) return;
  const flat = Math.hypot(v.x, v.z) || 1;
  camera.position.set(target.x + (v.x / flat) * Math.cos(LIFT) * d, target.y + Math.sin(LIFT) * d, target.z + (v.z / flat) * Math.cos(LIFT) * d);
}
function keepLevel(camera) {
  const look = camera.lookAt.bind(camera);
  camera.lookAt = (x, y, z) => {
    const target = x?.isVector3 ? x.clone() : new THREE.Vector3(x, y, z);
    level(camera, target);
    look(target);
  };
  const ahead = camera.getWorldDirection(new THREE.Vector3()); // and the view it has now
  const reach = ahead.z < -0.01 ? -camera.position.z / ahead.z : camera.position.length();
  camera.lookAt(camera.position.clone().addScaledVector(ahead, reach));
  camera.updateMatrixWorld();
}

/** A real place behind the subject. Returns { ground, draw }: add `ground` to your scene and call `draw()` each frame. */
export async function makeSetting(name, { camera }) {
  const set = SETTINGS[name];
  if (!set) throw new Error(`no setting "${name}": use ${Object.keys(SETTINGS).join(", ")}, or build your own`);
  for (const el of [document.documentElement, document.body]) el.style.background = "none"; // a page colour would cover the setting
  keepLevel(camera);
  const canvas = document.body.appendChild(document.createElement("canvas"));
  canvas.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:-1;filter:blur(4px);transform:scale(1.03)";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(innerWidth / 2, innerHeight / 2, false); // blurred anyway, and half the size draws four times as fast
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const room = new THREE.Scene();
  room.environment = photo;
  room.environmentIntensity = set.light;
  room.environmentRotation.y = 1.9;
  const sun = new THREE.DirectionalLight(...set.sun);
  sun.position.set(-9, 11, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 22, bottom: -6, far: 60 });
  room.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x4a3a2c, 0.5));
  set.build(tools(room, camera, set.depth), room);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 48), surface(set.ground));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = set.depth + 24; // from the wall (or the far things) towards the camera
  ground.receiveShadow = true;

  let seen = "";
  const draw = () => {
    camera.updateMatrixWorld();
    const now = camera.matrixWorld.elements.join() + camera.projectionMatrix.elements.join();
    if (now === seen) return; // a still camera needs no new background
    seen = now;
    renderer.render(room, camera);
  };
  draw();
  return { ground, draw };
}
