// Parts by how a thing is made, for what is not a machine. Use these before building the same from boxes.
//   import * as builds from "../app/builds.js";            // from film/objects/<name>.js
// Each is name(f, parent, options) and returns a THREE.Group with .parts. Metres, y up, standing on y = 0 unless said.
// The same seed gives the same shape: never use Math.random.
//   layeredSolid({ layers: [{ size: [w, h, d], color, round }], seed })   closed layers, outer first, each inside the one
//                                    before; parts "layer-0", "layer-1", ...; cut them with reveal.peel or reveal.slice
//   branches({ from, dir, length, levels, split, r, color, spread, seed })   tubes that split and thin out (vessels, roots,
//                                    wiring); every branch starts where its parent ends; parts { trunk, tips }
//   sheet({ w, h, thickness, bend, color, seed })     a thin closed slab lying flat (a membrane, a leaf, a skin patch),
//                                    bent along its width by "bend" radians
//   particles({ count, r, box: [w, h, d], color, seed })   many small balls in a box (cells, drops, grains), one draw
//   groundLayers({ w, d, layers: [{ depth, color }], seed })   ground in layers going down from y = 0, the front face
//                                    flat at z = d / 2, a clean cut; parts "layer-0", ...
//   ray({ from, to, width, color })   a bright beam that narrows towards "from", for light; not see-through
// Water is f.liquid (kit.js). Materials: f.mats (kit.js).

/** A small seeded random number source: the same seed, the same numbers. */
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const group = (f, parent) => {
  const g = new f.THREE.Group();
  parent.add(g);
  g.parts = {};
  return g;
};
const put = (f, g, geometry, material) => {
  const mesh = new f.THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
};
/** A closed round-ended rod from a to b. */
function rod(f, g, a, b, r0, r1, material) {
  const { THREE } = f;
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), along = to.clone().sub(from);
  const mesh = put(f, g, new THREE.CylinderGeometry(r1, r0, along.length(), 16), material);
  mesh.position.copy(from).addScaledVector(along, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
  return mesh;
}

/** @param {any} f the film
 *  @param {any} parent what the layers hang from
 *  @param {{ layers?: { size: number[], color?: string, round?: boolean }[], seed?: number }} [options] */
export function layeredSolid(f, parent, { layers = [{ size: [0.2, 0.2, 0.2], color: "#d9d4c5" }], seed = 1 } = {}) {
  const { THREE } = f, g = group(f, parent);
  void seed;
  const mid = (layers[0]?.size?.[1] ?? 0) / 2;
  layers.forEach(({ size: [w, h, d], color = "#d9d4c5", round = false }, i) => {
    const layer = new THREE.Group();
    layer.name = `layer-${i}`;
    g.add(layer);
    const geometry = round ? new THREE.SphereGeometry(0.5, 32, 20) : new THREE.BoxGeometry(1, 1, 1);
    const mesh = put(f, layer, geometry, f.mats.paint(color));
    mesh.scale.set(w, h, d);
    mesh.position.y = mid;
    g.parts[layer.name] = layer;
  });
  return g;
}

export function branches(f, parent, { from = [0, 0, 0], dir = [0, 1, 0], length = 0.3, levels = 3, split = 2, r = 0.02, color = "#8a5a3a", spread = 0.5, seed = 1 } = {}) {
  const { THREE } = f, g = group(f, parent), rand = seeded(seed), material = f.mats.paint(color);
  const tips = new THREE.Group();
  tips.name = "tips";
  g.add(tips);
  const segments = [];
  const grow = (start, direction, len, radius, level) => {
    const end = start.clone().addScaledVector(direction, len);
    segments.push({ from: start.toArray(), to: end.toArray(), level });
    const mesh = rod(f, level === levels - 1 ? tips : g, start.toArray(), end.toArray(), radius, radius * 0.7, material);
    if (level === 0) { mesh.name = "trunk"; g.parts.trunk = mesh; }
    // a ball at each joint, so a branch and the next meet without a gap
    put(f, level === levels - 1 ? tips : g, new THREE.SphereGeometry(radius * 0.7, 12, 8), material).position.copy(end);
    if (level + 1 >= levels) return;
    for (let k = 0; k < split; k++) {
      const turn = (k / split) * Math.PI * 2 + rand() * 0.8;
      const side = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
      if (Math.abs(direction.dot(side)) > 0.99) side.set(1, 0, 0);
      const next = direction.clone().addScaledVector(side.sub(direction.clone().multiplyScalar(direction.dot(side))).normalize(), spread * (0.7 + rand() * 0.6)).normalize();
      grow(end, next, len * (0.6 + rand() * 0.2), radius * 0.65, level + 1);
    }
  };
  grow(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize(), length, r, 0);
  g.parts.tips = tips;
  g.userData.segments = segments;
  return g;
}

export function sheet(f, parent, { w = 0.3, h = 0.2, thickness = 0.004, bend = 0, color = "#4f8f3a", seed = 1 } = {}) {
  const { THREE } = f, g = group(f, parent);
  void seed;
  const geometry = new THREE.BoxGeometry(w, thickness, h, 24, 1, 1);
  if (bend) {
    // bend along the width round an axis along z: the middle stays put, the edges lift
    const at = geometry.attributes.position, R = w / bend;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), a = x / R, rr = R - y;
      at.setXY(i, rr * Math.sin(a), R - rr * Math.cos(a));
    }
    geometry.computeVertexNormals();
  }
  const mesh = put(f, g, geometry, f.mats.paint(color));
  mesh.position.y = thickness / 2;
  g.parts.sheet = mesh;
  return g;
}

export function particles(f, parent, { count = 50, r = 0.01, box = [0.2, 0.2, 0.2], color = "#cfcfcf", seed = 1 } = {}) {
  const { THREE } = f, g = group(f, parent), rand = seeded(seed);
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 10, 8), f.mats.paint(color), count);
  mesh.castShadow = mesh.receiveShadow = true;
  const [w, h, d] = box, m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    m.makeTranslation((rand() - 0.5) * (w - 2 * r), r + rand() * Math.max(0, h - 2 * r), (rand() - 0.5) * (d - 2 * r));
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  g.add(mesh);
  g.parts.particles = mesh;
  return g;
}

export function groundLayers(f, parent, { w = 1, d = 0.6, layers = [{ depth: 0.2, color: "#6b4e34" }], seed = 1 } = {}) {
  const { THREE } = f, g = group(f, parent);
  void seed;
  let top = 0;
  layers.forEach(({ depth, color = "#6b4e34" }, i) => {
    const layer = new THREE.Group();
    layer.name = `layer-${i}`;
    g.add(layer);
    put(f, layer, new THREE.BoxGeometry(w, depth, d), f.mats.paint(color)).position.y = top - depth / 2;
    g.parts[layer.name] = layer;
    top -= depth;
  });
  return g;
}

export function ray(f, parent, { from = [0, 1, 0], to = [0, 0, 0], width = 0.02, color = "#fff2b0" } = {}) {
  const { THREE } = f, g = group(f, parent);
  const glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2, roughness: 0.4 });
  const mesh = rod(f, g, from, to, width * 0.5, width, glow);
  mesh.castShadow = false;
  g.parts.ray = mesh;
  return g;
}
