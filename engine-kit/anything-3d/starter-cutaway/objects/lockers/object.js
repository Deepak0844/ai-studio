// READY OBJECT that acts: a steel rack of small parcel lockers, one for each item of the film's code. Metres, y up, front +z, on y = 0.
// make(f, parent, start) -> { group, parts, set, paths, step(a, b, k), spot(id) }. start.items: one locker each, row by row from the
// top left; start.value: the number behind its door. A locker that is looked at opens; one that is ruled out falls and is gone;
// one that is found stays open. step draws the rack between two states from those alone.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const WIDE = 2.4, BASE = 0.62, DEEP = 0.34;
const SHOWN = Array.from({ length: 64 }, (_, i) => String(i));
const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };

export function make(f, parent, start = { items: SHOWN, value: {} }) {
  const { THREE, mats } = f, { items } = start, n = items.length;
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), C = Math.min(0.48, WIDE / cols), D = Math.min(DEEP, C * 1.14), s = C * 0.973, u = C / 0.3;
  const group = new THREE.Group(), rack = new THREE.Group(), lockers = new THREE.Group();
  rack.name = "rack";
  lockers.name = "lockers";
  group.add(rack, lockers);
  parent.add(group);

  // The steel rack behind.
  const bar = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.24), mats.dark); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; rack.add(m); };
  const top = BASE + rows * C, wide = cols * C, posts = Math.max(2, Math.min(5, cols + 1));
  for (let i = 0; i < posts; i++) bar(0.05, top + 0.08, 0.05, (i / (posts - 1) - 0.5) * wide, (top + 0.08) / 2, -D / 2 - 0.04);
  for (let i = 0; i <= rows; i++) bar(wide + 0.05, 0.028, 0.03, 0, BASE + i * C, -D / 2 - 0.03);
  for (const x of [-0.5, 0, 0.5]) bar(0.09, 0.06, 0.95, x * wide, 0.03, -D / 2 + 0.1);

  // One shell, door, handle and number plate, drawn once for each item.
  const slab = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), th = 0.014 * u;
  const shell = mergeGeometries([slab(s, s, th, 0, 0, -D / 2), slab(s, th, D, 0, s / 2, 0), slab(s, th, D, 0, -s / 2, 0), slab(th, s, D, s / 2, 0, 0), slab(th, s, D, -s / 2, 0, 0)]);
  const w = s - 0.02 * u, round = (a, b, c, x, y, z) => new RoundedBoxGeometry(a * u, b * u, c * u, 2, Math.min(a, b, c) * u * 0.3).translate(x, y, z);
  const door = new RoundedBoxGeometry(w, w, 0.022 * u, 3, 0.01 * u).translate(w / 2, 0, 0);
  const trim = mergeGeometries([round(0.02, 0.07, 0.03, s - 0.06 * u, 0, 0.022 * u), ...[0.07, 0.045].map((y) => round(0.11, 0.009, 0.008, 0.09 * u, y * u, 0.012 * u))]);
  const copies = (geo, mat, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = cast; m.frustumCulled = false; lockers.add(m); return m; };
  const shells = copies(shell, new THREE.MeshStandardMaterial({ color: "#1f5c9c", roughness: 0.5, side: THREE.DoubleSide }));
  const doors = copies(door, new THREE.MeshStandardMaterial({ color: "#ffb81f", roughness: 0.38 })), trims = copies(trim, new THREE.MeshStandardMaterial({ color: "#7a4a00", roughness: 0.5 }));

  // The numbers, one picture for them all; each plate shows its own cell.
  const canvas = document.createElement("canvas"), cell = Math.floor(1024 / cols);
  canvas.width = canvas.height = cell * cols;
  const g = canvas.getContext("2d");
  g.fillStyle = "#0d2440";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  items.forEach((id, i) => {
    const text = String(start.value?.[id] ?? id);
    g.font = `800 ${Math.floor(Math.min(cell * 0.46, (cell * 1.45) / Math.max(1, text.length)))}px system-ui,sans-serif`;
    g.fillText(text, ((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * cell);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const face = new THREE.PlaneGeometry(C * 0.88, C * 0.88);
  face.setAttribute("cell", new THREE.InstancedBufferAttribute(new Float32Array(items.flatMap((_, i) => [(i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / cols])), 2));
  const plain = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  plain.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 cell;").replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = uv * ${(1 / cols).toFixed(6)} + cell;`);
  };
  const plates = copies(face, plain, false);

  const homes = items.map((_, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
    return [((i % cols) - (inRow - 1) / 2) * C, BASE + (rows - 0.5 - row) * C, 0];
  });
  const at = new Map(items.map((id, i) => [id, i])), none = 1e-4;
  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3();
  /** One locker: how far its door is open, and how far it has fallen (1: gone). */
  const put = (i, open, fall, rest) => {
    const [x, y] = homes[i], drop = Math.min(1, fall / 0.75), size = fall >= 1 ? none : 1 - ease((fall - 0.75) / 0.25), lean = drop * 0.9;
    if (fall >= 1) M.compose(v.set(...homes[rest]), q.identity(), one.setScalar(none)); // what is gone is nowhere: it holds no camera back
    else {
      e.set(lean * 1.6, 0, lean * ((i % 3) - 1) * 0.8);
      M.compose(v.set(x, y - (y - C / 2 - 0.01) * drop * drop, lean * 0.75), q.setFromEuler(e), one.setScalar(Math.max(none, size)));
    }
    shells.setMatrixAt(i, M);
    N.makeRotationFromEuler(e.set(0, -open * 1.72, 0)).setPosition(-C / 2 + th, 0, D / 2).premultiply(M);
    doors.setMatrixAt(i, N);
    trims.setMatrixAt(i, N);
    N.compose(v.set(0, 0, D / 2 - 0.05 * u), q.identity(), one.setScalar(open > 0.02 ? 1 : none)).premultiply(M);
    plates.setMatrixAt(i, N);
  };
  const step = (a, b, k) => {
    const gone = k >= 1 ? b.out : a.out, rest = Math.max(0, items.findIndex((id) => !gone.has(id)));
    items.forEach((id, i) => {
      const opens = b.look.has(id), was = a.look.has(id) || a.done.has(id), stays = b.done.has(id);
      const open = opens || stays ? (was ? 1 : ease(k / 0.35)) : was ? 1 - ease(k / 0.35) : 0;
      // The door that was looked at is read first; then all that it rules out falls, a little apart.
      const fall = a.out.has(id) ? 1 : b.out.has(id) ? (k >= 1 ? 1 : clamp((k - 0.42 - (((i * 37) % 11) / 11) * 0.12) / 0.46)) : 0;
      put(i, open, fall, rest);
    });
    for (const m of [shells, doors, trims, plates]) m.instanceMatrix.needsUpdate = true;
  };
  const nothing = { look: new Set(), out: new Set(), done: new Set() };
  step(nothing, nothing, 0);

  return {
    group, parts: { rack, lockers }, paths: {}, set() {}, step,
    spot: (id) => (at.has(id) ? group.localToWorld(new THREE.Vector3(...homes[at.get(id)]).setZ(D / 2)) : null),
  };
}
