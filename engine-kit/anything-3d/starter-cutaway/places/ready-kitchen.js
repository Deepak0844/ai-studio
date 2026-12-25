// READY PLACE (code): an Indian home kitchen, morning light. Metres, y up.
// Front part (sharp): a granite counter 2.4 m wide whose top is the point your subject stands on (stand [0, 0.9, 0]),
// cabinet doors under it, the floor 0.9 m below, a tiled wall 0.35 m behind with a socket and switch, a window at the
// left, a shelf of jars and wall cupboards above. Far part (soft): houses and trees seen through the window.
// Build only your subject (a kettle, a plug, a mixer) and what it is joined to.
import { tools } from "./ready-kit.js";

export default function kitchen() {
  const { THREE, scene, far, M, mesh, box, canvasTex, speckle, tileTex, tiled, rnd, sideWalls } = tools(23);
  const wallZ = -0.35, top = 0.9;
  const granite = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#3a3d40"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2600, ["rgba(255,255,255,.35)", "rgba(190,150,110,.4)", "rgba(0,0,0,.4)", "rgba(120,130,140,.35)"], 2);
  }, 3, 1);
  const woodTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#a8683a"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${60 + rnd() * 40},${30 + rnd() * 20},10,${0.05 + rnd() * 0.1})`; g.fillRect(0, rnd() * h, w, 1 + rnd() * 3); }
  });
  const wallTile = tileTex("#f1e6cf", "#c9bda2", 1, 1);
  const floorTile = tileTex("#9a8f82", "#6f665c", 1, 1);

  // floor and the wall behind with a window cut in it
  mesh(new THREE.BoxGeometry(8, 0.1, 6), M("#fff", 0.55, 0, { map: tiled(floorTile, 8, 6) }), 0, -0.05, 0.5, scene, false);
  const wx = [-4, 4], wy = [top, 2.6], hole = { x0: -0.62, x1: -0.17, y0: 1.3, y1: 2.0 };
  const wall = (x0, x1, y0, y1) => mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.1), M("#fff", 0.6, 0, { map: tiled(wallTile, x1 - x0, y1 - y0) }), (x0 + x1) / 2, (y0 + y1) / 2, wallZ - 0.05, scene, false);
  wall(wx[0], hole.x0, wy[0], wy[1]); wall(hole.x1, wx[1], wy[0], wy[1]);
  wall(hole.x0, hole.x1, wy[0], hole.y0); wall(hole.x0, hole.x1, hole.y1, wy[1]);
  mesh(new THREE.BoxGeometry(8, 0.9, 0.1), M("#e7dcc4", 0.9), 0, 0.45, wallZ - 0.05, scene, false); // plain wall under the counter
  sideWalls(4, [wallZ, 3.5], [top, 2.6], M("#fff", 0.6, 0, { map: tiled(wallTile, 3.85, 1.7) }));
  sideWalls(4, [wallZ, 3.5], [0, top], M("#e7dcc4", 0.9));
  // window frame, bars and the light outside
  const frame = M("#7a4b2c", 0.7);
  for (const [w, h, x, y] of [[0.53, 0.04, -0.395, hole.y1], [0.53, 0.04, -0.395, hole.y0], [0.04, 0.7, hole.x0, 1.65], [0.04, 0.7, hole.x1, 1.65], [0.03, 0.7, -0.395, 1.65]]) box(w, h, 0.08, frame, x, y, wallZ + 0.01, 0.004);
  for (const y of [1.45, 1.65, 1.85]) box(0.45, 0.015, 0.02, M("#555a60", 0.4, 0.6), -0.395, y, wallZ + 0.03, 0.004);
  const sky = mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ color: "#dff0f6" }), -0.395, 1.65, wallZ - 3, far, false);
  sky.scale.setScalar(2.2);
  for (let i = 0; i < 5; i++) {
    mesh(new THREE.BoxGeometry(1.2 + rnd(), 1.2 + rnd() * 1.4, 1), M(["#e9c9a8", "#f0e4b8", "#d9c9b4", "#e6b5b0"][i % 4], 0.9), -3 + i * 1.3, 0.9 + rnd() * 0.4, wallZ - 2.8 - rnd(), far, false);
  }
  const bush = mesh(new THREE.SphereGeometry(0.9, 16, 12), M("#4f7a3a", 1), -0.2, 1.1, wallZ - 2.6, far, false); bush.scale.y = 0.8;

  // counter: granite slab on a cabinet with doors, a skirting at the foot
  box(2.4, 0.04, 0.68, M("#fff", 0.28, 0.05, { map: granite }), 0, top - 0.02, -0.01, 0.006);
  box(2.4, 0.04, 0.03, M("#2c2f32", 0.4), 0, top - 0.06, 0.33, 0.004);
  const door = M("#fff", 0.55, 0, { map: woodTex });
  for (let i = 0; i < 4; i++) {
    const x = -0.9 + i * 0.6;
    box(0.56, 0.74, 0.03, door, x, 0.46, 0.31, 0.01);
    box(0.01, 0.16, 0.025, M("#c9ccd0", 0.25, 0.9), x + (i % 2 ? -0.22 : 0.22), 0.72, 0.34, 0.004);
  }
  box(2.4, 0.06, 0.6, M("#3a2a20", 0.8), 0, 0.03, 0.0, 0.004);
  // backsplash trim, a switchboard with a socket and a switch, a tiled border
  box(2.4, 0.04, 0.012, M("#6d6f72", 0.5), 0, top + 0.02, wallZ + 0.006, 0.002);
  box(0.4, 0.2, 0.014, M("#f4f4ee", 0.4), 0.4, 1.25, wallZ + 0.007, 0.006);
  const hole2 = M("#1b1b1b", 0.5);
  for (const dx of [-0.04, 0.04]) box(0.01, 0.028, 0.006, hole2, 0.4 + dx - 0.07, 1.255, wallZ + 0.016, 0.001);
  box(0.016, 0.03, 0.006, hole2, 0.4 - 0.07, 1.215, wallZ + 0.016, 0.001);
  box(0.07, 0.11, 0.01, M("#e8e8e0", 0.4), 0.4 + 0.1, 1.25, wallZ + 0.019, 0.005);
  box(0.02, 0.04, 0.01, M("#d8d8d0", 0.4), 0.4 + 0.1, 1.26, wallZ + 0.026, 0.003);
  box(2.4, 0.07, 0.012, M("#b08a3a", 0.4, 0.4), 0, 1.58, wallZ + 0.006, 0.002); // a gold tile border

  // upper cupboards at the right, a shelf with jars at the left
  const cup = M("#fff", 0.55, 0, { map: woodTex });
  box(1.0, 0.6, 0.3, cup, 0.7, 2.05, wallZ + 0.15, 0.01);
  for (const x of [0.45, 0.95]) { box(0.56, 0.54, 0.02, cup, x, 2.05, wallZ + 0.31, 0.008); box(0.01, 0.12, 0.02, M("#c9ccd0", 0.25, 0.9), x + 0.2, 1.9, wallZ + 0.33, 0.003); }
  box(0.6, 0.03, 0.18, M("#7a4b2c", 0.7), -0.4, 2.3, wallZ + 0.09, 0.004);
  [["#b9402e", 0.1, 0.16], ["#d9a21b", 0.08, 0.2], ["#e8e0c8", 0.09, 0.14], ["#7a5a3a", 0.07, 0.17]].forEach(([c, r, h], i) => {
    const x = -0.62 + i * 0.16;
    mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.7, h, 24), M(c, 0.5), x, 2.315 + h / 2, wallZ + 0.1);
    mesh(new THREE.CylinderGeometry(r * 0.74, r * 0.74, 0.025, 24), M("#c9ccd0", 0.3, 0.8), x, 2.33 + h, wallZ + 0.1);
  });

  // things a kitchen counter has, at its ends, clear of the middle
  const steel = M("#d3d6da", 0.3, 0.5);
  mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.18, 32), steel, -0.6, top + 0.09, -0.2);                        // a steel pot
  mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 32), steel, -0.6, top + 0.19, -0.2);
  mesh(new THREE.SphereGeometry(0.11, 24, 14, 0, 6.28, Math.PI / 2, Math.PI / 2), M("#d8c9a8", 0.6), 0.6, top + 0.11, -0.2);   // a bowl of fruit
  for (const [x, z, c] of [[0.57, -0.18, "#d9482b"], [0.64, -0.22, "#e8a21b"], [0.6, -0.15, "#7a9a2e"]]) mesh(new THREE.SphereGeometry(0.04, 20, 14), M(c, 0.5), x, top + 0.06, z);
  return { near: scene, far };
}
