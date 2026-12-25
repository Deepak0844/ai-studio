// Helpers the code-built places share (ready-rooftop.js, ready-kitchen.js ...): plain Three.js, no film needed.
//   const { scene, far, M, mesh, box, canvasTex, speckle, tileTex, rnd } = tools(seed);
// scene: the sharp front part (the shot draws it with shadows); far: the soft part behind. Metres, y up.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function tools(seed = 11) {
  const scene = new THREE.Group(), far = new THREE.Group();
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const M = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = scene, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (parent !== far) { m.castShadow = cast; m.receiveShadow = true; }
    parent.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, r = 0.01, parent = scene) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat, x, y, z, parent);
  const canvasTex = (w, h, draw, rx = 1, ry = 1) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const speckle = (g, w, h, n, cols, size = 2) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.fillRect(rnd() * w, rnd() * h, size * (0.5 + rnd()), size * (0.5 + rnd()));
    }
  };
  // a grid of glazed tiles, each a little different, with grout lines; repeat it over a surface
  const tileTex = (base, grout, rx, ry, n = 2) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = grout; g.fillRect(0, 0, w, h);
    const t = w / n, c = new THREE.Color(base);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = (rnd() - 0.5) * 0.07, col = c.clone().offsetHSL(0, 0, k);
      g.fillStyle = `#${col.getHexString()}`; g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(i * t + 3, j * t + 3, t - 6, 5);
    }
    speckle(g, w, h, 500, ["rgba(0,0,0,.08)", "rgba(255,255,255,.14)"], 2);
  }, rx, ry);
  // a tiled texture for a surface w by h metres: tiles stay square (0.3 m each, n to a picture)
  const tiled = (tex, w, h, n = 2) => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(w / (0.3 * n), h / (0.3 * n)); return t; };
  const rod = (a, b, r, mat, parent = scene) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 16), mat, 0, 0, 0, parent);
    m.position.copy(A).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };
  /** The two side walls of a room, x metres each side of its middle, from z0 to z1 and y0 to y1. Each is seen from inside
   *  only, so a camera outside the room still sees in. */
  const sideWalls = (x, [z0, z1], [y0, y1], mat) => {
    for (const side of [-1, 1]) mesh(new THREE.PlaneGeometry(z1 - z0, y1 - y0), mat, side * x, (y0 + y1) / 2, (z0 + z1) / 2, scene, false).rotation.y = -side * Math.PI / 2;
  };
  return { THREE, scene, far, sideWalls, M, mesh, box, canvasTex, speckle, tileTex, tiled, rod, rnd };
}
