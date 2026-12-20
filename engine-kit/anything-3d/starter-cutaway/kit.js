// The Cutaway 3D kit: smooth colourful shapes, a soft background, labels with a line to the part, one gauge.
// It holds no subject and no place: build both for your topic. Plain Three.js works beside everything here.
//
//   import { createFilm } from "./app/kit.js";
//   const f = createFilm({ sky: ["#bfe0ea", "#f0d9a8"] });   // the backdrop behind everything, top and bottom colour
//   const { THREE, scene, far, mats } = f;                   // far: put the place in here; it is drawn soft and behind
//   f.box(w, h, d, mat, x, y, z, radius?, parent?)           // every helper returns the object; parent defaults to scene
//   f.cyl(r, h, mat, x, y, z, parent?)    f.disc(...)        // disc: a short cylinder facing the camera
//   f.ring(r, tube, mat, x, y, z, parent?)   f.ball(r, mat, x, y, z, parent?)   f.tube([[x,y,z], ...], r, mat, parent?)
//   f.gear(r, teeth, depth, mat, x, y, z, parent?)   f.screw(x, y, z, parent?)   f.arrow(points, mat?, r?)   f.outline(mesh)
//   f.arrow(points, mat, r, parent)                        // parent defaults to scene
//   mats.paint("#128577"), mats.chrome, mats.brass, mats.copper, mats.dark, mats.ghost (see-through shell)
//   const name = f.label("Lever", new THREE.Vector3(x, y, z), { dx: 200, dy: -120, alert: false });  name.show(true)
//       dx, dy: where the label sits from the point, in pixels of a 1080-wide frame. It is kept in frame, above the captions.
//   f.headline("Why it turns")                            // big white words at the top, up to 5; "" hides them
//   const g = f.gauge("Heat"); g.set(0.8); g.show(true)      // right, under the headline, 0 to 1
//   const fly = f.shots([{ t: 0, pos: [0, 2, 24], look: [0, 0, 0] }, ...]);
//   window.render = (t) => { fly(t); ...move things from t alone...; f.draw(); drawCaption(t); };
// window.CLASHES() lists labels that cover each other: fix every one.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { clampTag, clashes, poseAt } from "./layout.js";

const V = (a) => new THREE.Vector3(...a);
const PILL = "#0f3d3a";

export function createFilm({ fov = 30, sky = ["#bfe0ea", "#e8d9ae"] } = {}) {
  const W = innerWidth, H = innerHeight, px = W / 1080;
  const layer = (tag, css) => document.body.appendChild(Object.assign(document.createElement(tag), { style: `position:fixed;left:0;top:0;width:100%;height:100%;${css}` }));
  document.body.style.cssText = "margin:0;overflow:hidden;font-family:system-ui,'Noto Sans Tamil',sans-serif";
  const back = layer("canvas", `filter:blur(${7 * px}px);transform:scale(1.05)`);
  back.width = W; back.height = H;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.domElement.style.cssText = "position:fixed;left:0;top:0";
  document.body.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 500);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x2a5a55, 0.55));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sun.position.set(-5, 9, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  const far = new THREE.Group();
  scene.add(far);

  // ---- materials
  const painted = new Map();
  const paint = (color) => {
    if (!painted.has(color)) painted.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
    return painted.get(color);
  };
  const metal = (color, roughness) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.65, roughness });
  const mats = {
    paint,
    chrome: metal(0xdfe6e8, 0.18),
    brass: metal(0xf2c14e, 0.28),
    copper: metal(0xd9783c, 0.3),
    dark: paint("#1d2b30"),
    ghost: new THREE.MeshPhysicalMaterial({ color: 0x8ff0e0, transparent: true, opacity: 0.14, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }),
  };
  const edge = new THREE.LineBasicMaterial({ color: 0xc9fff4, transparent: true, opacity: 0.75 });

  // ---- shapes
  function add(geometry, material, x = 0, y = 0, z = 0, parent = scene) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== mats.ghost;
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
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3 });
    geometry.translate(0, 0, -depth / 2); // turns about its own middle
    return add(geometry, m, x, y, z, p);
  }
  function screw(x, y, z, p) {
    const head = disc(0.13, 0.1, mats.chrome, x, y, z, p);
    box(0.17, 0.035, 0.03, mats.dark, x, y, z + 0.06, 0.01, p).rotation.z = 0.6;
    return head;
  }
  function arrow(points, m = paint("#f2b51f"), r = 0.06, parent = scene) {
    const group = new THREE.Group();
    parent.add(group);
    tube(points, r, m, group);
    const tip = V(points.at(-1));
    const head = add(new THREE.ConeGeometry(r * 3, r * 7, 24), m, tip.x, tip.y, tip.z, group);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(V(points.at(-2))).normalize());
    return group;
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
  head.style.cssText = `position:fixed;z-index:2;left:5%;right:5%;top:8%;text-align:center;color:#fff;font-weight:800;font-size:8.5vmin;line-height:1.08;text-shadow:0 .4vmin 2.8vmin rgba(0,0,0,.75)`;
  words.push(head);
  const headline = (text) => { head.textContent = text; };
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
  function draw() {
    camera.updateMatrixWorld();
    const shade = g.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, sky[0]);
    shade.addColorStop(1, sky[1]);
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    // The place first, alone, into the soft canvas; then the subject, sharp, over it.
    const near = scene.children.filter((o) => !o.isLight && o !== far && o.visible);
    for (const o of near) o.visible = false;
    far.visible = true;
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, 0, 0, W, H);
    for (const o of near) o.visible = true;
    far.visible = false;
    renderer.render(scene, camera);
    placeLabels();
  }

  return { THREE, scene, camera, renderer, far, mats, box, cyl, disc, ring, ball, tube, gear, screw, arrow, outline, headline, label, gauge, shots, draw, words, labels };
}
