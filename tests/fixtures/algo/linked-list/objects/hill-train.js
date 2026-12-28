// A sample's acting object: a hill railway's coaches on a steep bank, one for each item, each with a hook that points to its link.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const GAP = 1.04, SLOPE = 0.46, PAINT = ["#c8402f", "#e8a62a", "#2f6fc4", "#2b9a72", "#8a4fb0", "#d76a2b"];
const mix = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);

export function make(f, parent, start) {
  const { THREE, mats } = f, { items } = start, n = items.length, long = n * GAP + 0.1;
  const group = new THREE.Group(), bank = new THREE.Group(), coaches = new THREE.Group();
  parent.add(group);
  group.add(bank, coaches);
  const std = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (to, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const block = (to, w, h, d, mat, x, y, z, r = 0.02) => add(to, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 3, h / 3, d / 3)), mat, x, y, z);

  // The bank: a stone wedge with a sloping top; on it the sleepers and rails.
  const run = long * Math.cos(SLOPE), rise = long * Math.sin(SLOPE), low = 0.22;
  const wedge = new THREE.Shape([[-run / 2, 0], [run / 2, 0], [run / 2, low + rise], [-run / 2, low]].map((p) => new THREE.Vector2(...p)));
  add(bank, new THREE.ExtrudeGeometry(wedge, { depth: 1.24, bevelEnabled: false }), std("#9a8f7d", 0.95), 0, 0, -0.62);
  const stone = std("#b3a894", 0.95), dark = std("#877c6b", 0.95);
  for (let r = 0; r * 0.24 < low + rise; r++) for (let c = 0; c * 0.42 < run; c++) {
    const x = -run / 2 + 0.21 + c * 0.42 + (r % 2 ? 0.1 : -0.02), y = 0.12 + r * 0.24;
    if (x + 0.2 < run / 2 && x - 0.19 > -run / 2 && y + 0.12 < low + ((x - 0.19 + run / 2) / run) * rise) block(bank, 0.38, 0.2, 0.05, (r * 7 + c * 3) % 4 ? stone : dark, x, y, 0.625, 0.03);
  }
  for (let r = 0; r * 0.24 < low + rise - 0.2; r++) for (let c = -1; c <= 1; c++) block(bank, 0.05, 0.2, 0.37, (r * 5 + c) % 3 ? stone : dark, run / 2 + 0.005, 0.12 + r * 0.24, c * 0.41 + (r % 2 ? 0.02 : -0.02), 0.03);
  const line = new THREE.Group();
  line.position.set(0, low + rise / 2, 0);
  line.rotation.z = SLOPE;
  bank.add(line);
  const wood = std("#6d4a33", 0.9), steel = std("#a8b2bb", 0.3, 0.8);
  for (let i = 0; i < long / 0.26; i++) block(line, 0.12, 0.06, 1.12, wood, -long / 2 + 0.13 + i * 0.26, 0.03, 0);
  for (const z of [-0.3, 0.3]) block(line, long, 0.07, 0.06, steel, 0, 0.09, z);

  const deck = new THREE.Group();
  deck.position.copy(line.position);
  deck.rotation.z = SLOPE;
  coaches.add(deck);
  const board = (text) => {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = 128;
    g.fillStyle = "#fff4dc"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#1d2b36"; g.font = "800 92px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 64, 70);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.6 });
  };
  const at = new Map(items.map((id, i) => [id, i])), x = (i) => (i - (n - 1) / 2) * GAP;
  const cream = std("#fff0d2", 0.6), black = std("#232a31", 0.6);
  const all = items.map((id, i) => {
    const g = new THREE.Group(), paint = mats.texturedPaint ? mats.texturedPaint(PAINT[i % PAINT.length]) : std(PAINT[i % PAINT.length]);
    g.position.set(x(i), 0.125, 0);
    deck.add(g);
    for (const wx of [-0.27, 0.27]) for (const z of [-0.3, 0.3]) { const w = add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.07, 28), black, wx, 0.11, z); w.rotation.x = Math.PI / 2; const hub = add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.08, 20), steel, wx, 0.11, z); hub.rotation.x = Math.PI / 2; }
    block(g, 0.84, 0.1, 0.66, black, 0, 0.2, 0);
    block(g, 0.86, 0.56, 0.72, paint, 0, 0.52, 0, 0.05);
    block(g, 0.92, 0.07, 0.8, cream, 0, 0.83, 0, 0.03);
    block(g, 0.875, 0.045, 0.735, cream, 0, 0.4, 0, 0.01);
    const glass = new THREE.MeshStandardMaterial({ color: "#35505f", roughness: 0.2, emissive: "#ffc65a", emissiveIntensity: 0 });
    for (const wx of [-0.29, 0.29]) block(g, 0.17, 0.22, 0.02, glass, wx, 0.6, 0.362, 0.008);
    add(g, new THREE.PlaneGeometry(0.25, 0.25), board(String(start.value[id] ?? id)), 0, 0.6, 0.366).castShadow = false;
    // The hook: an arm that turns about a post on the roof, towards the coach it is joined to.
    add(g, new THREE.CylinderGeometry(0.045, 0.06, 0.13, 24), black, 0, 0.92, 0);
    const arm = new THREE.Group(), iron = std("#ffffff", 0.45), bar = block(arm, 1, 0.11, 0.12, iron, 0.5, 0, 0, 0.04), tip = add(arm, new THREE.ConeGeometry(0.17, 0.26, 28), iron);
    tip.rotation.z = -Math.PI / 2;
    arm.position.set(0, 1.02, 0);
    add(arm, new THREE.SphereGeometry(0.075, 24, 16), iron);
    g.add(arm);
    return { g, arm, bar, tip, iron, glass };
  });

  /** A hook's turn and length: 0 up the hill, half a turn down it; one that is joined to nothing stands up, short. */
  const hook = (link, id) => {
    const to = link[id], j = to == null ? null : at.get(to), i = at.get(id);
    return j == null ? { turn: Math.PI / 2, long: 0.32 } : { turn: j > i ? 0 : Math.PI, long: Math.abs(j - i) * GAP * 0.72 };
  };
  const OLD = new THREE.Color("#ffffff"), GREEN = new THREE.Color("#35c46a");
  const step = (a, b, k) => {
    const lift = ease(Math.min(1, k / 0.3)), turn = ease(Math.max(0, Math.min(1, (k - 0.3) / 0.7)));
    items.forEach((id, i) => {
      const c = all[i], from = hook(a.link, id), to = hook(b.link, id);
      const up = mix(a.look.has(id) ? 1 : 0, b.look.has(id) ? 1 : 0, lift);
      c.g.position.y = 0.125 + up * 0.11;
      c.glass.emissiveIntensity = up * 1.6;
      const len = mix(from.long, to.long, turn);
      c.arm.rotation.z = mix(from.turn, to.turn, turn);
      c.bar.scale.x = len; c.bar.position.x = len / 2; c.tip.position.x = len + 0.08;
      c.iron.color.lerpColors(OLD, GREEN, mix(a.done.has(id) ? 1 : 0, b.done.has(id) ? 1 : 0, turn));
    });
  };
  const rest = { look: new Set(), done: new Set(), link: start.link };
  step(rest, rest, 0);
  return { group, parts: { bank, coaches }, set() {}, step, spot: (id) => (at.has(id) ? all[at.get(id)].g.localToWorld(new THREE.Vector3(0, 0.6, 0.4)) : null) };
}
