// READY PLACE (code): the flat rooftop terrace of an ordinary Indian house, late morning. Metres, y up.
// Front part (sharp): tiled floor 0.5 m below the stand, parapet wall 1 m high 2.4 m behind, a brick stand 1.4 m square
// (its top is the point your subject stands on: stand [0, 0.5, 0]), brick stack and a potted plant behind.
// Far part (soft): neighbouring houses with their tanks and trees. Build only your subject.
import { tools } from "./ready-kit.js";

export default function rooftop() {
  const { THREE, scene, far, M, mesh, box, canvasTex, speckle, rod, rnd } = tools(11);
  // ------------------------------------------------------------------ textures
  const brickTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#b9b0a2"; g.fillRect(0, 0, w, h);
    const rows = 8, bh = h / rows, bw = w / 2;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 3; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0);
      g.fillStyle = `hsl(${6 + rnd() * 12},${42 + rnd() * 18}%,${33 + rnd() * 14}%)`;
      g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
    }
    speckle(g, w, h, 900, ["rgba(0,0,0,.18)", "rgba(255,255,255,.12)", "rgba(80,40,20,.2)"], 2);
  }, 2.8, 0.75);
  const floorTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#7f7b73"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const v = 150 + rnd() * 26;
      g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
      g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
    }
    speckle(g, w, h, 2500, ["rgba(60,55,50,.35)", "rgba(240,235,225,.3)", "rgba(120,90,70,.25)"], 2);
    g.strokeStyle = "rgba(50,45,40,.45)"; g.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.2) * 30; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = "rgba(70,80,50,.18)"; g.beginPath(); g.ellipse(60, 200, 40, 18, 0.3, 0, 7); g.fill();
  }, 20, 14);
  const parapetTex = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#dccaa2"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(90,70,40,${0.03 + rnd() * 0.07})`; g.fillRect(rnd() * w, 0, 2 + rnd() * 6, h * (0.3 + rnd() * 0.7)); }
    const damp = g.createLinearGradient(0, h * 0.55, 0, h); damp.addColorStop(0, "rgba(60,70,50,0)"); damp.addColorStop(1, "rgba(60,70,50,.4)");
    g.fillStyle = damp; g.fillRect(0, h * 0.55, w, h * 0.45);
    g.fillStyle = "#a35241"; g.fillRect(0, h * 0.84, w, h * 0.16);
    g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, h * 0.84, w, 3);
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(0, h * 0.27, w, 2); g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(0, h * 0.27 + 2, w, 3);
    speckle(g, w, h, 1800, ["rgba(70,55,35,.3)", "rgba(255,250,235,.25)"], 2);
  }, 8, 1);
  const cementTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#aaa8a0"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 900, ["rgba(70,70,65,.35)", "rgba(255,255,255,.3)"], 2);
  }, 2, 2);
  const facadeTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#f3eee3"; g.fillRect(0, 0, w, h);
    for (let fl = 0; fl < 2; fl++) for (const cx of [32, 96]) {
      const y0 = fl * 64;
      g.fillStyle = "#cfc8b6"; g.fillRect(cx - 17, y0 + 11, 34, 40);
      g.fillStyle = rnd() > 0.7 ? "#9b6a55" : "#4f6370"; g.fillRect(cx - 13, y0 + 14, 26, 34);
      g.fillStyle = "rgba(255,255,255,.28)"; g.fillRect(cx - 13, y0 + 14, 26, 8);
      g.fillStyle = "#e9e2d0"; g.fillRect(cx - 1, y0 + 14, 2, 34);
    }
    g.fillStyle = "#cfc8b8"; g.fillRect(0, 60, w, 4); g.fillRect(0, 124, w, 4);
    speckle(g, w, h, 300, ["rgba(90,80,60,.25)"], 2);
  });

  // ------------------------------------------------------------------ FAR: neighbouring rooftops, soft
  const haze = new THREE.Color("#e4e9e6");
  const tints = ["#e9c9a8", "#f0e4b8", "#c9dbe6", "#e6b5b0", "#d9e3c4", "#f3f0e8", "#e2c0d4", "#bfd6c8"];
  const building = (x, z, w, d, top, k) => {
    const H = top + 12, t = facadeTex.clone();
    t.needsUpdate = true; t.repeat.set(w / 6, H / 6);
    const tint = new THREE.Color(tints[Math.floor(rnd() * tints.length)]).lerp(haze, Math.min(0.55, k * 0.1));
    mesh(new THREE.BoxGeometry(w, H, d), M(tint, 0.9, 0, { map: t }), x, top - H / 2, z, far);
    mesh(new THREE.BoxGeometry(w + 0.25, 0.3, d + 0.25), M(new THREE.Color("#efeae0").lerp(haze, k * 0.1), 0.9), x, top + 0.15, z, far);
    if (rnd() > 0.35) {
      const tx = x + (rnd() - 0.5) * w * 0.5, tz = z + (rnd() - 0.5) * d * 0.4;
      mesh(new THREE.BoxGeometry(1, 0.5, 1), M("#b9b2a4", 0.9), tx, top + 0.55, tz, far);
      mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.05, 24), M(rnd() > 0.5 ? "#1c2630" : "#2a4a73", 0.5), tx, top + 1.3, tz, far);
      mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.12, 24), M("#2d3a46", 0.5), tx, top + 1.88, tz, far);
    }
    if (rnd() > 0.55) {
      const sx = x + (rnd() > 0.5 ? 1 : -1) * w * 0.25;
      mesh(new THREE.BoxGeometry(2, 2.2, 2.2), M("#e6dfcf", 0.9), sx, top + 1.4, z - d * 0.2, far);
      mesh(new THREE.BoxGeometry(0.7, 1.5, 0.05), M("#7a4b33", 0.8), sx, top + 1.0, z - d * 0.2 + 1.13, far);
    }
  };
  for (let k = 0; k < 6; k++) {
    const z = -16 - k * 9 - rnd() * 3;
    let x = -36 - rnd() * 6;
    while (x < 36) {
      const w = 5 + rnd() * 5, d = 7 + rnd() * 5;
      building(x + w / 2, z, w, d, -4 + rnd() * 3.2 + k * 0.9, k);
      x += w + 0.3 + rnd() * 1.2;
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = (rnd() - 0.5) * 30, z = -14 - rnd() * 14, top = -1.5 + rnd() * 2, g = new THREE.Group();
    g.position.set(x, 0, z); far.add(g);
    mesh(new THREE.CylinderGeometry(0.12, 0.18, top + 10, 8), M("#6b5640", 1), 0, (top - 10) / 2, 0, g, false);
    for (let k = 0; k < 5; k++) {
      const s = mesh(new THREE.SphereGeometry(1 + rnd() * 0.8, 16, 12), M(`hsl(${100 + rnd() * 30},${40 + rnd() * 15}%,${28 + rnd() * 14}%)`, 1), (rnd() - 0.5) * 1.6, top + rnd() * 1.4, (rnd() - 0.5) * 1.2, g, false);
      s.scale.y = 0.8;
    }
  }

  // ------------------------------------------------------------------ NEAR: the terrace
  const floor = mesh(new THREE.BoxGeometry(16, 0.2, 12), M("#ffffff", 0.9, 0, { map: floorTex }), 0, -0.1, 2, scene, false);
  floor.receiveShadow = true;
  // parapet wall behind, with cement coping
  mesh(new THREE.BoxGeometry(16, 1.0, 0.2), M("#ffffff", 0.9, 0, { map: parapetTex }), 0, 0.5, -2.4);
  mesh(new THREE.BoxGeometry(16, 0.06, 0.3), M("#ffffff", 0.9, 0, { map: cementTex }), 0, 1.03, -2.4);
  mesh(new THREE.BoxGeometry(16, 0.03, 0.34), M("#8d8b84", 0.9), 0, 0.995, -2.4);
  box(0.1, 0.08, 0.3, M("#6d6a63", 0.8), -0.5, 0.1, -2.4, 0.01); // drain spout

  // plinth: bricks, cement top slab, damp stain and moss at the foot
  mesh(new THREE.BoxGeometry(1.26, 0.44, 1.26), M("#ffffff", 0.9, 0, { map: brickTex }), 0, 0.22, 0);
  box(1.4, 0.06, 1.4, M("#ffffff", 0.85, 0, { map: cementTex }), 0, 0.47, 0, 0.012);
  for (const [x, z, s] of [[-0.35, 0.64, 0.12], [0.3, 0.64, 0.09], [0.64, 0.2, 0.1], [-0.64, -0.2, 0.1]]) {
    const m = mesh(new THREE.SphereGeometry(s, 12, 8), M("#4f6b33", 1), x, 0.03, z);
    m.scale.set(1.5, 0.3, z > 0.5 ? 0.6 : 1.5);
  }
  for (const [x, z] of [[-0.55, 0.66], [0.5, 0.66], [0.65, -0.1]]) for (let i = 0; i < 6; i++) {
    const b = mesh(new THREE.ConeGeometry(0.008, 0.12 + rnd() * 0.08, 5), M("#5f8b3a", 1), x + (rnd() - 0.5) * 0.07, 0.07, z + (rnd() - 0.5) * 0.04);
    b.rotation.set((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.6);
  }

  // brick stack and a flower pot with a plant, behind the tank
  const redBrick = M("#a4503a", 0.9);
  for (let l = 0; l < 4; l++) for (let c = 0; c < 2; c++) box(0.23, 0.075, 0.11, redBrick, -0.88 + (l % 2 ? 0.05 : 0) , 0.0375 + l * 0.078, -1.7 + c * 0.115, 0.006).rotation.y = l % 2 ? 0.08 : 0;
  const pot = new THREE.Group(); pot.position.set(0.88, 0, -1.8); scene.add(pot);
  mesh(new THREE.CylinderGeometry(0.13, 0.09, 0.24, 32), M("#b5603a", 0.8), 0, 0.12, 0, pot);
  const prim = mesh(new THREE.TorusGeometry(0.13, 0.016, 10, 40), M("#b5603a", 0.8), 0, 0.245, 0, pot); prim.rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.01, 32), M("#4a3626", 1), 0, 0.235, 0, pot);
  for (let i = 0; i < 18; i++) {
    const a = rnd() * 6.28, h = 0.3 + rnd() * 0.3, rr = 0.04 + rnd() * 0.1;
    const lf = mesh(new THREE.SphereGeometry(0.05, 12, 8), M(`hsl(${105 + rnd() * 25},${45 + rnd() * 20}%,${26 + rnd() * 16}%)`, 0.8), Math.cos(a) * rr, h, Math.sin(a) * rr, pot);
    lf.scale.set(0.5, 0.12, 1.2); lf.rotation.set(-0.5 + rnd() * 0.4, -a, 0, "YXZ");
  }
  rod([0, 0.24, 0], [0, 0.55, 0], 0.006, M("#5b7a3a", 0.8), pot);
  return { near: scene, far };
}
