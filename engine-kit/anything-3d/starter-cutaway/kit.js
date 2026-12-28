// The Cutaway 3D kit: smooth colourful shapes, a soft background, labels with a line to the part, one gauge.
// It holds no subject and no place: build both for your topic. Plain Three.js works beside everything here.
//
//   import { createFilm } from "./app/kit.js";
//   const f = createFilm({ sky: ["#bfe0ea", "#f0d9a8"], blur: 3 });   // sky top/bottom colours; far-layer blur (default 3)
//   const { THREE, scene, far, mats } = f;                   // far: put the place in here; it is drawn soft and behind
//   f.box(w, h, d, mat, x, y, z, radius?, parent?)           // every helper returns the object; parent defaults to scene
//   f.cyl(r, h, mat, x, y, z, parent?)    f.disc(...)        // disc: a short cylinder facing the camera
//   f.ring(r, tube, mat, x, y, z, parent?)   f.ball(r, mat, x, y, z, parent?)   f.tube([[x,y,z], ...], r, mat, parent?)
//   f.gear(r, teeth, depth, mat, x, y, z, parent?)   f.screw(x, y, z, parent?)   f.arrow(points, mat?, r?)   f.outline(mesh)
//   f.serpentine({ runs, span, step, r, mat, parent })      // crisp straight parallel pipes + 180° U-bends (coils, radiators)
//   f.coil({ r, height, turns, wire, mat, x, y, z, parent }) // real helical coil spring
//   f.hexBolt(r, h, mat, x, y, z, axis?, parent?)            // 6-sided hex bolt (axis: "x" | "y" | "z")
//   f.liquid(w, h, d, mat, opts?)                            // liquid volume with curved meniscus + ripples
//   f.arrow(points, mat, r, parent)                        // parent defaults to scene; sleek head capped to arrow length
//   mats.paint("#128577"), mats.texturedPaint(hex), mats.brushed(hex), mats.rubber(hex?), mats.chrome, mats.brass, mats.copper, mats.dark, mats.ghost (see-through shell)
//   mats.tissue(hex?), mats.bone(hex?), mats.rock(hex?), mats.soil(hex?), mats.leaf(hex?): living and natural things;
//   mats.water: clear, for water only (never to see through a solid part)
//   mats.xray(hex?): a see-through outer body that glows at its edges, to show the insides of a living thing
//   f.light("body" | "product" | "default"): soft warm light for skin and flesh, crisp light for metal and screens
//   const name = f.label("Lever", new THREE.Vector3(x, y, z), { dx: 200, dy: -120, alert: false });  name.show(true)
//       dx, dy: where the label sits from the point, in pixels of a 1080-wide frame. It is kept in frame, above the captions.
//   f.headline("Why it turns")                            // big white words at the top, up to 5; "" hides them
//   const g = f.gauge("Heat"); g.set(0.8); g.show(true)      // right, under the headline, 0 to 1
//   const n = f.counter("doors opened"); n.set(3); n.show(true)   // a number over what it counts; shot({ run }) makes it for you
//   const fly = f.shots([{ t: 0, pos: [0, 2, 24], look: [0, 0, 0] }, ...]);
//   window.render = (t) => { fly(t); ...move things from t alone...; f.draw(); drawCaption(t); };
// window.CLASHES() lists labels that cover each other: fix every one.
//   f.fit(things)  lights and camera fitted to a shot built at another scale (the stage calls it); f.fit(null) the kit's own
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MarchingCubes } from "three/addons/objects/MarchingCubes.js";
import { clampTag, clashes, fitLights, poseAt } from "./layout.js";
import renderConfig from "./render-config.js";
import { lightPreset, xrayMaterial } from "./looks.js";

// Load post-processing passes only when the owner turns on Settings → System → Cutaway 3D crevice shadows (SSAOPass).
let aoModules = null;
if (renderConfig?.ao) {
  try {
    aoModules = await Promise.all([
      import("three/addons/postprocessing/EffectComposer.js"),
      import("three/addons/postprocessing/RenderPass.js"),
      import("three/addons/postprocessing/SSAOPass.js"),
      import("three/addons/postprocessing/OutputPass.js"),
    ]);
  } catch (err) {
    console.warn("Cutaway AO disabled: failed to load postprocessing modules", err);
    aoModules = null;
  }
}

const V = (a) => new THREE.Vector3(...a);
const PILL = "#0f3d3a";

export function createFilm({ fov = 30, sky = ["#bfe0ea", "#e8d9ae"], blur = 3, ao = Boolean(renderConfig?.ao) } = {}) {
  const useAo = Boolean(ao && aoModules);
  const W = innerWidth, H = innerHeight, px = W / 1080;
  const backBlur = Number.isFinite(blur) ? Math.max(0, blur) : 3;
  const layer = (tag, css) => document.body.appendChild(Object.assign(document.createElement(tag), { style: `position:fixed;left:0;top:0;width:100%;height:100%;${css}` }));
  document.body.style.cssText = "margin:0;overflow:hidden;font-family:system-ui,'Noto Sans Tamil',sans-serif";
  const back = layer("canvas", useAo ? "" : `filter:blur(${backBlur * px}px);transform:scale(${backBlur > 0 ? 1.05 : 1})`);
  back.width = W; back.height = H;
  // Keep alpha enabled even in AO mode so empty sky pixels stay transparent when compositing far over the sky gradient.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true }); // stencil: true cut faces (reveal.js)
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.domElement.style.cssText = "position:fixed;left:0;top:0";
  document.body.append(renderer.domElement);
  // The last frame of the shot before, laid over the new one while it fades out (app/stage.js): words stay above it.
  const mix = layer("canvas", "opacity:0");
  mix.width = W; mix.height = H;
  const mg = mix.getContext("2d");

  // ---- studio softbox environment (sharp chrome/brass reflections, zero external assets)
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x28323c);
  const softbox = (w, h, color, intensity, pos) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };
  softbox(10, 7, 0xfff2dc, 3.2, [-7, 7, 8]);   // warm key
  softbox(12, 8, 0xcce8ff, 1.7, [9, 3, 6]);    // cool sky fill
  softbox(14, 1.8, 0xffffff, 4.4, [0, 10, 2]); // overhead chrome strip
  softbox(10, 5, 0xe8f6ff, 2.8, [5, 5, -9]);   // rear rim strip
  softbox(20, 20, 0xc7b494, 0.85, [0, -8, 0]); // warm ground bounce
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  scene.environment = pmrem.fromScene(envScene, 0.03).texture;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();
  envScene.traverse((obj) => { obj.geometry?.dispose?.(); obj.material?.dispose?.(); });
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 500);
  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x2f434a, 0.48);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.25);
  sun.position.set(-5, 9, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xd9f2ff, 1.05);
  rim.position.set(6.5, 5, -5.5);
  scene.add(rim);
  scene.add(sun.target, rim.target);
  /** Lights and camera for a shot about the things given (a few units round them), or the kit's own for null. */
  const RIM = [6.5, 5, -5.5];
  function fit(things) {
    const box = new THREE.Box3();
    for (const o of things ?? []) if (o?.isObject3D) box.expandByObject(o);
    const r = box.isEmpty() ? 7 : Math.max(1e-4, 3 * box.getSize(new THREE.Vector3()).length() / 2);
    const mid = box.isEmpty() ? [0, 0, 0] : box.getCenter(new THREE.Vector3()).toArray();
    const l = fitLights(r, mid);
    sun.position.set(...l.sun);
    sun.target.position.set(...mid);
    rim.position.set(...RIM.map((v, i) => mid[i] + v * (r / 7)));
    rim.target.position.set(...mid);
    Object.assign(sun.shadow.camera, { left: -l.shadow, right: l.shadow, top: l.shadow, bottom: -l.shadow, near: 0.5 * (r / 7), far: 500 * (r / 7) });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = l.normalBias;
    camera.near = l.near;
    camera.far = l.far;
    camera.updateProjectionMatrix();
  }
  const far = new THREE.Group();
  scene.add(far);
  // Kit helpers that are no object's (true cut faces): checks and framing skip userData.kitLayer.
  const cutCaps = new THREE.Group();
  cutCaps.name = "cut-caps";
  cutCaps.userData.kitLayer = true;
  scene.add(cutCaps);
  const drawHooks = [];
  /** fn runs at every draw, after the camera moved and before the frame is drawn. */
  const onDraw = (fn) => { drawHooks.push(fn); };

  // ---- procedural surface grain (deterministic, cached per color)
  const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); };
  const brushedMap = (hex, strength = 0.22) => {
    const s = 256, c = document.createElement("canvas"), b = document.createElement("canvas");
    c.width = c.height = b.width = b.height = s;
    const gc = c.getContext("2d"), gb = b.getContext("2d");
    gc.fillStyle = hex; gc.fillRect(0, 0, s, s);
    gb.fillStyle = "#808080"; gb.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y++) {
      const k = hash2(y, 3.7), a = (0.04 + k * strength) * 0.65;
      gc.fillStyle = k > 0.5 ? `rgba(255,255,255,${a})` : `rgba(30,38,46,${a})`;
      gc.fillRect(0, y, s, 1);
      const v = Math.floor(95 + k * 66);
      gb.fillStyle = `rgb(${v},${v},${v})`; gb.fillRect(0, y, s, 1);
    }
    const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b);
    map.wrapS = map.wrapT = bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2); bumpMap.repeat.set(2, 2);
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, bumpMap };
  };
  const pebbledMap = (hex, contrast = 28, repeat = 4) => {
    const s = 256, c = document.createElement("canvas"), b = document.createElement("canvas");
    c.width = c.height = b.width = b.height = s;
    const gc = c.getContext("2d"), gb = b.getContext("2d");
    gc.fillStyle = hex; gc.fillRect(0, 0, s, s);
    const ic = gc.getImageData(0, 0, s, s), ib = gb.getImageData(0, 0, s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const n = hash2(Math.floor(x / 2), Math.floor(y / 2)) * 0.65 + hash2(x * 1.7, y * 1.3) * 0.35;
      const i = (y * s + x) * 4, d = (n - 0.5) * contrast, v = Math.floor(70 + n * 120);
      ic.data[i] = Math.max(0, Math.min(255, ic.data[i] + d));
      ic.data[i + 1] = Math.max(0, Math.min(255, ic.data[i + 1] + d));
      ic.data[i + 2] = Math.max(0, Math.min(255, ic.data[i + 2] + d));
      ib.data[i] = ib.data[i + 1] = ib.data[i + 2] = v; ib.data[i + 3] = 255;
    }
    gc.putImageData(ic, 0, 0); gb.putImageData(ib, 0, 0);
    const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b);
    map.wrapS = map.wrapT = bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeat, repeat); bumpMap.repeat.set(repeat, repeat);
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, bumpMap };
  };

  const roughnessBreakup = (repeat = 3) => {
    const s = 256, c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d"), img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = Math.floor(105 + hash2(x * 1.3, y * 1.9) * 80), i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    return tex;
  };
  const sharedRough = roughnessBreakup(3);

  // ---- materials
  const painted = new Map(), brushedCache = new Map(), rubberCache = new Map(), texPaintCache = new Map();
  const paint = (color) => {
    if (!painted.has(color)) painted.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
    return painted.get(color);
  };
  const brushed = (color = "#b9c2ca", strength = 0.22) => {
    const key = `${color}:${strength}`;
    if (!brushedCache.has(key)) {
      const { map, bumpMap } = brushedMap(color, strength);
      brushedCache.set(key, new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 0.012, roughnessMap: sharedRough, metalness: 0.8, roughness: 0.26, userData: { paint: color } }));
    }
    return brushedCache.get(key);
  };
  const rubber = (color = "#20262c", contrast = 30) => {
    const key = `${color}:${contrast}`;
    if (!rubberCache.has(key)) {
      const { map, bumpMap } = pebbledMap(color, contrast, 5);
      rubberCache.set(key, new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 0.02, roughnessMap: sharedRough, roughness: 0.78, metalness: 0.04, clearcoat: 0.08, userData: { paint: color } }));
    }
    return rubberCache.get(key);
  };
  const texturedPaint = (color, contrast = 18) => {
    const key = `${color}:${contrast}`;
    if (!texPaintCache.has(key)) {
      const { map, bumpMap } = pebbledMap(color, contrast, 3);
      texPaintCache.set(key, new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 0.01, roughnessMap: sharedRough, roughness: 0.42, metalness: 0.05, clearcoat: 0.45, clearcoatRoughness: 0.28, userData: { paint: color } }));
    }
    return texPaintCache.get(key);
  };
  const metal = (color, roughness) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.65, roughness });
  // Living and natural things, in the same paint finish under the same lights: a soft grain, each its own sheen.
  const naturalCache = new Map();
  const natural = (kind, contrast, repeat, look) => (color) => {
    const key = `${kind}:${color}`;
    if (!naturalCache.has(key)) {
      const { map, bumpMap } = pebbledMap(color, contrast, repeat);
      naturalCache.set(key, new THREE.MeshPhysicalMaterial({ map, bumpMap, roughnessMap: sharedRough, metalness: 0, ...look, userData: { paint: color } })); // paint: the cut colour's base (reveal.js)
    }
    return naturalCache.get(key);
  };
  const tissue = natural("tissue", 10, 3, { bumpScale: 0.006, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const bone = natural("bone", 12, 2, { bumpScale: 0.008, roughness: 0.7, clearcoat: 0.1 });
  const rock = natural("rock", 40, 4, { bumpScale: 0.03, roughness: 0.9 });
  const soil = natural("soil", 50, 6, { bumpScale: 0.03, roughness: 0.95 });
  const leaf = natural("leaf", 12, 2, { bumpScale: 0.006, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const mats = {
    paint,
    texturedPaint,
    brushed,
    rubber,
    chrome: metal(0xdfe6e8, 0.18),
    brass: metal(0xf2c14e, 0.28),
    copper: metal(0xd9783c, 0.3),
    dark: paint("#1d2b30"),
    tissue: (hex = "#d98c8c") => tissue(hex),
    bone: (hex = "#e8dcc0") => bone(hex),
    rock: (hex = "#8a8277") => rock(hex),
    soil: (hex = "#7a5a3a") => soil(hex),
    leaf: (hex = "#4f8f3a") => leaf(hex),
    water: Object.assign(new THREE.MeshPhysicalMaterial({ color: 0x3fa7dc, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, depthWrite: false }), { userData: { seeThrough: true } }), // clear in life (app/framing.js)
    xray: (hex) => xrayMaterial(THREE, hex), // a see-through shell, glowing at its edges (app/looks.js)
    ghost: Object.assign(new THREE.MeshPhysicalMaterial({ color: 0x8ff0e0, transparent: true, opacity: 0.14, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }), { userData: { seeThrough: true } }), // glass: seen through on purpose (app/framing.js)
  };
  const edge = new THREE.LineBasicMaterial({ color: 0xc9fff4, transparent: true, opacity: 0.75 });

  // ---- shapes
  function add(geometry, material, x = 0, y = 0, z = 0, parent = scene) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== mats.ghost && !material?.userData?.xray;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (w, h, d, m, x, y, z, r = 0.12, p) => add(new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, p);
  const cyl = (r, h, m, x, y, z, p) => add(new THREE.CylinderGeometry(r, r, h, 64), m, x, y, z, p);
  const disc = (r, h, m, x, y, z, p) => { const mesh = cyl(r, h, m, x, y, z, p); mesh.rotation.x = Math.PI / 2; return mesh; };
  const ring = (r, t, m, x, y, z, p) => add(new THREE.TorusGeometry(r, t, 20, 120), m, x, y, z, p);
  const ball = (r, m, x, y, z, p) => add(new THREE.SphereGeometry(r, 48, 32), m, x, y, z, p);
  const tube = (points, r, m, p) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(V)), 120, r, 16), m, 0, 0, 0, p);
  function outline(mesh) {
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), edge));
    return mesh;
  }
  function gear(r, teeth, depth, m, x, y, z, p) {
    const shape = new THREE.Shape(), steps = teeth * 4;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2, q = i % 4 < 2 ? r : r * 0.87;
      shape[i ? "lineTo" : "moveTo"](Math.cos(a) * q, Math.sin(a) * q);
    }
    const bore = new THREE.Path();
    bore.absarc(0, 0, r * 0.12, 0, Math.PI * 2, true);
    shape.holes.push(bore);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, hole = new THREE.Path();
      hole.absarc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.17, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const bevel = Math.min(0.035, r * 0.035, depth * 0.22);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
    geometry.translate(0, 0, -depth / 2); // turns about its own middle
    return add(geometry, m, x, y, z, p);
  }
  function screw(x, y, z, p) {
    const head = disc(0.13, 0.1, mats.chrome, x, y, z, p);
    box(0.17, 0.035, 0.03, mats.dark, x, y, z + 0.06, 0.01, p).rotation.z = 0.6;
    return head;
  }
  function arrow(points, m = paint("#f2b51f"), r = 0.04, parent = scene) {
    const group = new THREE.Group();
    parent.add(group);
    const pts = points.map(V);
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) totalLen += pts[i].distanceTo(pts[i - 1]);
    const headLen = Math.min(r * 4.2, Math.max(r * 1.5, totalLen * 0.42));
    const headRad = Math.min(r * 2.1, headLen * 0.55);
    const tip = pts.at(-1), prev = pts.at(-2);
    const dir = tip.clone().sub(prev).normalize();
    const shaftEnd = tip.clone().addScaledVector(dir, -headLen * 0.85);
    if (pts.length === 2 && totalLen > headLen) {
      const shaftPts = [pts[0].toArray(), shaftEnd.toArray()];
      tube(shaftPts, r, m, group);
    } else if (totalLen > headLen) {
      const shaftPts = pts.slice(0, -1).map((p) => p.toArray());
      shaftPts.push(shaftEnd.toArray());
      tube(shaftPts, r, m, group);
    }
    const headPos = tip.clone().addScaledVector(dir, -headLen * 0.5);
    const head = add(new THREE.ConeGeometry(headRad, headLen, 24), m, headPos.x, headPos.y, headPos.z, group);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    return group;
  }
  /** Crisp serpentine coil (straight parallel tubes + exact 180° U-bends), lying in the XY plane centered on origin. */
  function serpentine({ runs = 5, span = 0.6, step = 0.14, r = 0.016, mat = mats.copper, parent = scene } = {}) {
    const group = new THREE.Group();
    parent.add(group);
    const half = span / 2, bendR = step / 2, topY = ((runs - 1) * step) / 2;
    for (let i = 0; i < runs; i++) {
      const y = topY - i * step;
      const run = add(new THREE.CylinderGeometry(r, r, span, 20), mat, 0, y, 0, group);
      run.rotation.z = Math.PI / 2;
      if (i < runs - 1) {
        const right = i % 2 === 0;
        const bend = add(new THREE.TorusGeometry(bendR, r, 14, 24, Math.PI), mat, right ? half : -half, y - bendR, 0, group);
        bend.rotation.z = right ? -Math.PI / 2 : Math.PI / 2;
      }
    }
    return group;
  }
  /** Helical coil spring centered on origin (axis along Y). */
  function coil({ r = 0.08, height = 0.3, turns = 6, wire = 0.015, mat = mats.chrome, x = 0, y = 0, z = 0, parent = scene } = {}) {
    const pts = [], steps = Math.max(24, turns * 18);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, (t - 0.5) * height, Math.sin(a) * r));
    }
    return add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, wire, 10, false), mat, x, y, z, parent);
  }
  /** Six-sided hex bolt; axis is "x", "y" or "z" (facing camera by default). */
  function hexBolt(r = 0.06, h = 0.08, mat = mats.brass, x = 0, y = 0, z = 0, axis = "z", parent = scene) {
    const mesh = add(new THREE.CylinderGeometry(r, r, h, 6), mat, x, y, z, parent);
    if (axis === "z") mesh.rotation.x = Math.PI / 2;
    if (axis === "x") mesh.rotation.z = Math.PI / 2;
    return mesh;
  }
  /** Liquid volume with curved meniscus edges and gentle top surface ripples. */
  function liquid(w, h, d, mat, { waveAmp = 0.03, wavePhase = 0, meniscus = 0.06, x = 0, y = 0, z = 0, parent = scene } = {}) {
    const geo = new THREE.BoxGeometry(w, h, d, 24, 1, 6), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        const nx = pos.getX(i) / Math.max(w / 2, 0.001), gz = pos.getZ(i);
        pos.setY(i, pos.getY(i) + Math.pow(Math.abs(nx), 4) * meniscus + Math.sin(nx * 5.2 + wavePhase) * waveAmp + Math.cos(gz * 12) * waveAmp * 0.25);
      }
    }
    geo.computeVertexNormals();
    return add(geo, mat, x, y, z, parent);
  }

  // ---- words over the picture
  const lines = document.body.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  lines.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:1";
  const svg = (name, attrs) => {
    const el = lines.appendChild(document.createElementNS(lines.namespaceURI, name));
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const words = [];
  const labels = [];
  function label(text, point, { dx = 160, dy = -120, alert = false } = {}) {
    const el = layer("div", "");
    el.style.cssText = `position:fixed;z-index:2;transform:translate(-50%,-50%);width:max-content;max-width:${0.9 * W}px;text-align:center;background:${alert ? "#b9332b" : PILL};color:#fff;border:${2 * px}px solid #cfe9e2;border-radius:${18 * px}px;padding:${12 * px}px ${24 * px}px;font-weight:700;font-size:${40 * px}px;box-shadow:0 ${5 * px}px ${14 * px}px rgba(0,0,0,.35)`;
    el.textContent = text;
    const line = svg("line", { stroke: "#fff", "stroke-width": 4 * px });
    const dot = svg("circle", { r: 10 * px, fill: "#fff", stroke: PILL, "stroke-width": 4 * px });
    const set = (on) => { for (const x of [el, line, dot]) x.style.display = on ? "" : "none"; };
    set(true);
    words.push(el);
    labels.push({ el, line, dot, point, dx: dx * px, dy: dy * px });
    return { show: set };
  }
  // The big words at the top of a shot, as Realistic 3D has them. headline("") hides them.
  const head = layer("div", "");
  head.dataset.headline = "1";
  head.style.cssText = `position:fixed;z-index:2;left:5%;right:5%;top:8%;text-align:center;color:#fff;font-weight:800;font-size:8.5vmin;line-height:1.08;text-shadow:0 .4vmin 2.8vmin rgba(0,0,0,.75)`;
  words.push(head);
  const headline = (text, alpha = 1) => { head.textContent = text; head.style.opacity = alpha < 1 ? String(alpha) : ""; };
  function gauge(caption) {
    const size = 190 * px;
    const el = layer("div", "");
    el.style.cssText = `position:fixed;z-index:2;right:${40 * px}px;top:20%;width:${size}px;height:${size}px;border-radius:${42 * px}px;background:${PILL};border:${4 * px}px solid #d8b25a;box-shadow:0 ${8 * px}px ${22 * px}px rgba(0,0,0,.4)`;
    el.innerHTML = `<svg viewBox="0 0 132 132" width="100%" height="100%"><path d="M26 68A40 40 0 0 1 106 68" stroke="#2f6b63" stroke-width="10" fill="none" stroke-linecap="round"/><path stroke="#f2b51f" stroke-width="10" fill="none" stroke-linecap="round"/><line x1="66" y1="68" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="66" cy="68" r="7" fill="#fff"/><text x="66" y="112" fill="#fff" font-size="21" font-weight="700" text-anchor="middle"></text></svg>`;
    const [, value] = el.querySelectorAll("path"), needle = el.querySelector("line"), name = el.querySelector("text");
    name.textContent = caption;
    words.push(el);
    const set = (f) => {
      const a = Math.PI * (1 - Math.max(0, Math.min(1, f)));
      value.setAttribute("d", `M26 68A40 40 0 0 1 ${66 + Math.cos(a) * 40} ${68 - Math.sin(a) * 40}`);
      needle.setAttribute("x2", 66 + Math.cos(a) * 30);
      needle.setAttribute("y2", 68 - Math.sin(a) * 30);
    };
    set(0);
    return { set, show: (on) => { el.style.display = on ? "" : "none"; } };
  }
  /** A number over the word for what it counts, at the gauge's place, or with its middle at `at` in pixels of a 1080-wide frame. */
  function counter(word, { name = "", at = [885, 486] } = {}) {
    const el = layer("div", "");
    el.style.cssText = `position:fixed;z-index:2;left:${at[0] * px}px;top:${at[1] * px}px;transform:translate(-50%,-50%);box-sizing:border-box;${name ? "width:max-content;" : ""}min-width:${190 * px}px;max-width:${310 * px}px;text-align:center;color:#fff;background:#0f3d3a;border:${4 * px}px solid #d8b25a;border-radius:${42 * px}px;padding:${14 * px}px ${22 * px}px;box-shadow:0 ${8 * px}px ${22 * px}px rgba(0,0,0,.4);line-height:1.1`;
    const line = (size, weight, text) => { const d = el.appendChild(document.createElement("div")); d.style.cssText = `font-size:${size * px}px;font-weight:${weight}`; d.textContent = text; return d; };
    if (name) line(32, 700, name);
    const number = line(84, 800, "0");
    number.style.fontVariantNumeric = "tabular-nums";
    line(32, 600, word);
    words.push(el);
    return { set: (n) => { number.textContent = String(n); }, show: (on) => { el.style.display = on ? "" : "none"; } };
  }
  window.TEXTS = () => words.flatMap((el, i) => {
    if (el.style.display === "none" || !el.textContent) return [];
    const r = el.getBoundingClientRect();
    return [{ id: `word-${i}`, text: el.textContent, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }];
  });
  window.CLASHES = () => clashes(window.TEXTS());

  // ---- camera and drawing
  const shots = (keys) => (t) => {
    const { pos, look } = poseAt(keys, t);
    camera.position.set(...pos);
    camera.lookAt(...look);
  };

  function placeLabels() {
    for (const l of labels) {
      if (l.el.style.display === "none") continue;
      const p = l.point.clone().project(camera);
      const x = ((p.x + 1) / 2) * W, y = ((1 - p.y) / 2) * H;
      const at = clampTag({ x: x + l.dx, y: y + l.dy, w: l.el.offsetWidth, h: l.el.offsetHeight }, { W, H });
      l.el.style.left = `${at.x}px`;
      l.el.style.top = `${at.y}px`;
      for (const [k, v] of [["x1", x], ["y1", y], ["x2", at.x], ["y2", at.y]]) l.line.setAttribute(k, v);
      l.dot.setAttribute("cx", x);
      l.dot.setAttribute("cy", y);
    }
  }

  const g = back.getContext("2d");
  const backTex = useAo ? new THREE.CanvasTexture(back) : null;
  if (backTex) backTex.colorSpace = THREE.SRGBColorSpace;
  const composer = useAo ? (() => {
    const [{ EffectComposer }, { RenderPass }, { SSAOPass }, { OutputPass }] = aoModules;
    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, stencilBuffer: true });
    const c = new EffectComposer(renderer, rt);
    c.addPass(new RenderPass(scene, camera));
    const ssao = new SSAOPass(scene, camera, W, H);
    ssao.kernelRadius = 0.55;
    ssao.minDistance = 0.0025;
    ssao.maxDistance = 0.065;
    ssao.output = SSAOPass.OUTPUT.Default;
    // The shading pass draws every mesh without its own material: the cut caps would show as big flat squares there.
    const hideForAo = ssao.overrideVisibility.bind(ssao);
    ssao.overrideVisibility = () => { hideForAo(); cutCaps.visible = false; };
    c.addPass(ssao);
    c.addPass(new OutputPass());
    return c;
  })() : null;

  function draw() {
    camera.updateMatrixWorld();
    for (const fn of drawHooks) fn();
    if (renderConfig?.draw === false) { // the page is only read (the text check): everything in its place, no picture made
      scene.updateMatrixWorld();
      placeLabels();
      return;
    }
    const shade = g.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, sky[0]);
    shade.addColorStop(1, sky[1]);
    g.filter = "none";
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    // The place first, alone, into the soft canvas; then the subject, sharp, over it.
    const near = scene.children.filter((o) => !o.isLight && o !== far && o.visible);
    for (const o of near) o.visible = false;
    far.visible = true;
    const prevTone = renderer.toneMapping;
    if (useAo) {
      // OutputPass applies tone mapping once; draw backdrop un-tonemapped with true alpha over the sky gradient, then blur into backTex.
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      g.filter = `blur(${backBlur * px}px)`;
      g.drawImage(renderer.domElement, -12 * px, -12 * px, W + 24 * px, H + 24 * px);
      g.filter = "none";
      renderer.toneMapping = prevTone;
      renderer.setClearColor(prevClear, prevAlpha);
      backTex.needsUpdate = true;
      for (const o of near) o.visible = true;
      far.visible = false;
      scene.background = backTex;
      composer.render();
      scene.background = null;
    } else {
      renderer.render(scene, camera);
      g.drawImage(renderer.domElement, 0, 0, W, H);
      for (const o of near) o.visible = true;
      far.visible = false;
      renderer.render(scene, camera);
    }
    placeLabels();
  }
  /** Keeps the frame just drawn (the soft place under the sharp subject, as on screen); fade(k) shows it at opacity k. */
  function snap() {
    mg.clearRect(0, 0, W, H);
    mg.save();
    if (!useAo && backBlur > 0) {
      mg.filter = `blur(${backBlur * px}px)`;
      mg.translate(W / 2, H / 2); mg.scale(1.05, 1.05); mg.translate(-W / 2, -H / 2);
    }
    mg.drawImage(back, 0, 0, W, H);
    mg.restore();
    mg.drawImage(renderer.domElement, 0, 0, W, H);
  }
  const fade = (k) => { mix.style.opacity = String(k); };

  return { THREE, scene, camera, renderer, far, mats, box, cyl, disc, ring, ball, tube, serpentine, coil, hexBolt, liquid, gear, screw, arrow, outline, headline, label, gauge, counter, shots, draw, snap, fade, words, labels, fit, cutCaps, onDraw, MarchingCubes, light: (name) => lightPreset({ scene, hemi, sun, rim }, name), RoundedBoxGeometry, makeCanvas: (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h }) };
}
