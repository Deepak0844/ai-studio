// A sample's acting object: glass joints on a frame, one for each item at its row and column, with a pipe to every neighbour.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const GAP = 0.38, BASE = 0.36, clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };

export function make(f, parent, start) {
  const { THREE } = f, { items } = start, spots = items.map((id) => start.at[id].split(",").map(Number));
  const rows = Math.max(...spots.map((p) => p[0])) + 1, cols = Math.max(...spots.map((p) => p[1])) + 1, W = cols * GAP;
  const group = new THREE.Group(), frame = new THREE.Group(), joints = new THREE.Group();
  parent.add(group);
  group.add(frame, joints);
  const std = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (to, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const block = (w, h, d, mat, x, y, z) => add(frame, new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.2), mat, x, y, z);
  const wood = std("#a8743f", 0.7), top = BASE + rows * GAP;
  for (const s of [-1, 1]) { block(0.08, top + 0.04, 0.08, wood, s * (W / 2 + 0.02), (top + 0.04) / 2, -0.14); block(0.14, 0.05, 0.42, wood, s * (W / 2 + 0.02), 0.025, -0.05); }
  const home = ([r, c]) => new THREE.Vector3((c - (cols - 1) / 2) * GAP, BASE + (rows - 0.5 - r) * GAP, 0);
  for (let r = 0; r < rows; r++) block(W + 0.04, 0.045, 0.04, wood, 0, home([r, 0]).y, -0.14);

  const copper = std("#c77b45", 0.32, 0.75), WATER = new THREE.Color("#2196f3"), GOLD = new THREE.Color("#ffb81f"), DRY = new THREE.Color("#dfe9ec"), LIT = new THREE.Color("#ff7a45");
  const at = new Map(items.map((id, i) => [id, i])), near = new Map(spots.map((p, i) => [p.join(), i]));
  const faces = new Map();
  /** The picture of one number, made once and only looked up after that. */
  const face = (text) => {
    if (!faces.has(text)) {
      const c = document.createElement("canvas"), g = c.getContext("2d");
      c.width = c.height = 128;
      g.fillStyle = "#ffffff"; g.font = "800 84px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 12; g.strokeStyle = "#0b3450"; g.strokeText(text, 64, 70); g.fillText(text, 64, 70);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; faces.set(text, map);
    }
    return faces.get(text);
  };
  const all = items.map((id, i) => {
    const g = new THREE.Group();
    g.position.copy(home(spots[i]));
    joints.add(g);
    const ring = add(g, new THREE.TorusGeometry(0.118, 0.022, 16, 40), copper), glass = std("#dfe9ec", 0.25);
    const ball = add(g, new THREE.CylinderGeometry(0.112, 0.112, 0.09, 40), glass);
    ball.rotation.x = Math.PI / 2;
    const back = add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 16), copper, 0, 0, -0.09);
    back.rotation.x = Math.PI / 2;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
    sign.position.z = 0.05;
    g.add(sign);
    return { g, ring, glass, sign };
  });
  // Pipes to the right and down: each neighbour once. The water in one runs from the joint it comes from.
  const pipes = spots.flatMap(([r, c], i) => [[r, c + 1], [r + 1, c]].flatMap((q) => {
    const j = near.get(q.join());
    if (j === undefined) return [];
    const a = home(spots[i]), b = home(spots[j]), dir = b.clone().sub(a).normalize(), len = GAP - 0.24, mid = a.clone().add(b).multiplyScalar(0.5), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const mat = std("#c2ccd0", 0.35), tube = add(joints, new THREE.CylinderGeometry(0.036, 0.036, len, 20), mat);
    tube.position.copy(mid); tube.quaternion.copy(turn);
    for (const s of [-1, 1]) { const nut = add(joints, new THREE.CylinderGeometry(0.05, 0.05, 0.035, 6), copper); nut.position.copy(mid).addScaledVector(dir, (s * len) / 2); nut.quaternion.copy(turn); }
    return [{ i, j, mat }];
  }));
  // The valve on the item that has a number from the start, and the shower on the last of the top row.
  const first = Math.max(0, items.findIndex((id) => start.value[id] !== undefined)), p0 = home(spots[first]), end = spots.reduce((m, p, i) => (p[0] < spots[m][0] || (p[0] === spots[m][0] && p[1] > spots[m][1]) ? i : m), 0), p1 = home(spots[end]);
  const red = std("#d2352c", 0.4), feed = add(joints, new THREE.CylinderGeometry(0.045, 0.045, p0.y - 0.13, 20), copper, p0.x, (p0.y - 0.1) / 2, 0);
  feed.name = "feed";
  const wheel = add(joints, new THREE.TorusGeometry(0.075, 0.018, 12, 32), red, p0.x, p0.y - 0.24, 0.1);
  for (const a of [0, Math.PI / 2]) { const bar = add(joints, new THREE.CylinderGeometry(0.011, 0.011, 0.15, 12), red, p0.x, p0.y - 0.24, 0.1); bar.rotation.z = a; }
  const stem = add(joints, new THREE.CylinderGeometry(0.018, 0.018, 0.1, 16), copper, p0.x, wheel.position.y, 0.05); stem.rotation.x = Math.PI / 2;
  add(joints, new THREE.CylinderGeometry(0.03, 0.03, 0.17, 20), copper, p1.x, p1.y + 0.195, 0);
  const elbow = add(joints, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 20), copper, p1.x, p1.y + 0.28, 0.12); elbow.rotation.x = Math.PI / 2;
  add(joints, new THREE.CylinderGeometry(0.035, 0.11, 0.09, 32), std("#c9d2d6", 0.3, 0.8), p1.x, p1.y + 0.235, 0.25);
  const drops = Array.from({ length: 14 }, (_, i) => { const d = add(joints, new THREE.CapsuleGeometry(0.008, 0.05, 4, 8), std("#2196f3", 0.2), p1.x + Math.cos(i * 2.4) * 0.022 * Math.sqrt(i), p1.y + 0.12 - (i % 5) * 0.075, 0.25 + Math.sin(i * 2.4) * 0.022 * Math.sqrt(i)); d.castShadow = false; return d; });

  const num = (v) => (v === undefined ? null : Number(v));
  const step = (a, b, k) => {
    const wet = (s, id) => num(s.value[id]) !== null || s.look.has(id), run = ease(k / 0.8), end01 = (s, id) => (s.done.has(id) ? 1 : 0);
    items.forEach((id, i) => {
      const c = all[i], w = wet(a, id) ? (wet(b, id) ? 1 : 1 - run) : wet(b, id) ? ease((k - 0.45) / 0.45) : 0, gold = end01(a, id) + (end01(b, id) - end01(a, id)) * run, lit = (a.look.has(id) ? 1 : 0) + ((b.look.has(id) ? 1 : 0) - (a.look.has(id) ? 1 : 0)) * ease(k / 0.4);
      c.glass.color.copy(DRY).lerp(WATER, w).lerp(LIT, lit * 0.85).lerp(GOLD, gold);
      c.g.position.z = 0.05 * lit;
      const has = num(b.value[id]), text = has === null ? null : String(has), seen = num(a.value[id]) !== null ? 1 : ease((k - 0.55) / 0.35);
      c.sign.visible = text !== null && seen > 0.01;
      if (text !== null) c.sign.material.map = face(text);
      c.sign.scale.setScalar(Math.max(0.01, seen));
    });
    for (const { i, j, mat } of pipes) {
      // A pipe is wet once the water has gone through it: its two ends one apart.
      const through = (s) => { const [x, y] = [num(s.value[items[i]]), num(s.value[items[j]])]; return x !== null && y !== null && Math.abs(x - y) === 1 ? 1 : 0; }, both = (s) => (s.done.has(items[i]) && s.done.has(items[j]) ? 1 : 0);
      const w = through(a) + (through(b) - through(a)) * ease(k / 0.5);
      mat.color.set("#c2ccd0").lerp(WATER, w).lerp(GOLD, both(a) + (both(b) - both(a)) * run);
    }
    const on = end01(a, items[end]) + (end01(b, items[end]) - end01(a, items[end])) * run;
    drops.forEach((d) => { d.visible = on > 0.5; });
    wheel.rotation.z = (num(b.value[items[first]]) !== null && Object.keys(b.value).length > 1 ? (Object.keys(a.value).length > 1 ? 1 : run) : 0) * 1.6;
  };
  const rest = { look: new Set(), done: new Set(), value: start.value };
  step(rest, rest, 0);
  return { group, parts: { frame, joints }, set() {}, step, spot: (id) => (at.has(id) ? all[at.get(id)].g.localToWorld(new THREE.Vector3(0, 0, 0.1)) : null) };
}
