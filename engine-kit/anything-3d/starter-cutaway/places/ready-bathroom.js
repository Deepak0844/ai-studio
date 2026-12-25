// READY PLACE (code): an Indian home bathroom, daylight from a frosted window. Metres, y up.
// Front part (sharp): tiled floor at the stand (stand [0, 0, 0]), a tiled wall 0.6 m behind for anything that hangs on
// it, a wall tap and a bucket with a mug at the left, a shower head at the right, a mirror and a towel rail.
// Far part: none. Build only your subject (a geyser, a flush tank, a tap) and what it is joined to.
import { tools } from "./ready-kit.js";

export default function bathroom() {
  const { THREE, scene, M, mesh, box, tileTex, tiled, rod, sideWalls } = tools(31);
  const wallZ = -0.6;
  const floorTile = tiled(tileTex("#8d99a0", "#5f6a70", 1, 1), 5, 5);
  const wallTile = tiled(tileTex("#cfe6e8", "#9fb7ba", 1, 1), 5, 3);
  mesh(new THREE.BoxGeometry(5, 0.1, 5), M("#fff", 0.5, 0, { map: floorTile }), 0, -0.05, 0.9, scene, false);
  mesh(new THREE.BoxGeometry(5, 3, 0.1), M("#fff", 0.35, 0, { map: wallTile }), 0, 1.5, wallZ - 0.05, scene, false);
  sideWalls(2.5, [wallZ, 3.4], [0, 3], M("#fff", 0.35, 0, { map: tiled(tileTex("#cfe6e8", "#9fb7ba", 1, 1), 4, 3) }));
  sideWalls(2.49, [wallZ, 3.4], [1.29, 1.41], M("#2d6f7a", 0.35));
  sideWalls(2.49, [wallZ, 3.4], [0.105, 0.135], M("#2d6f7a", 0.35));
  box(5, 0.12, 0.02, M("#2d6f7a", 0.35), 0, 1.35, wallZ + 0.01, 0.004);    // a coloured border strip
  box(5, 0.03, 0.02, M("#2d6f7a", 0.35), 0, 0.12, wallZ + 0.01, 0.004);    // skirting
  // a window with frosted glass, high at the right
  box(0.6, 0.5, 0.05, M("#e8e8e0", 0.5), 0.55, 2.2, wallZ + 0.025, 0.01);
  mesh(new THREE.PlaneGeometry(0.5, 0.4), new THREE.MeshBasicMaterial({ color: "#eaf6fa" }), 0.55, 2.2, wallZ + 0.055, scene, false);
  for (let i = 1; i < 4; i++) box(0.5, 0.012, 0.02, M("#e8e8e0", 0.5), 0.55, 2.0 + i * 0.1, wallZ + 0.06, 0.002);
  // a mirror in a frame, a towel rail with a towel
  box(0.5, 0.66, 0.025, M("#6b4a30", 0.6), 0.55, 1.62, wallZ + 0.0125 + 0.035, 0.008);
  mesh(new THREE.PlaneGeometry(0.43, 0.59), new THREE.MeshStandardMaterial({ color: "#c4dde6", emissive: "#6f9fb0", emissiveIntensity: 0.5, metalness: 0.2, roughness: 0.08 }), 0.55, 1.62, wallZ + 0.0125 + 0.05, scene, false);
  const steel = M("#d3d6da", 0.3, 0.5);
  rod([-0.85, 1.7, wallZ + 0.1], [-0.2, 1.7, wallZ + 0.1], 0.012, steel);
  for (const x of [-0.85, -0.2]) rod([x, 1.7, wallZ], [x, 1.7, wallZ + 0.1], 0.012, steel);
  const towel = M("#d9482b", 0.9);
  box(0.4, 0.55, 0.025, towel, -0.52, 1.43, wallZ + 0.1, 0.01);
  box(0.4, 0.04, 0.03, M("#f0e4c8", 0.9), -0.52, 1.18, wallZ + 0.1, 0.01);
  // a wall tap with a pipe, a bucket under it with a mug
  const brass = M("#c9a24a", 0.3, 0.9);
  rod([-0.7, 0.78, wallZ], [-0.7, 0.78, wallZ + 0.14], 0.017, brass);
  const spout = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 14), brass, -0.7, 0.74, wallZ + 0.19); spout.rotation.x = 0;
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 20), brass, -0.7, 0.86, wallZ + 0.08);
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 6), M("#b9402e", 0.5), -0.7, 0.89, wallZ + 0.08);
  mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.28, 32, 1, true), M("#2d6fb0", 0.45), -0.7, 0.2, wallZ + 0.3, scene, true).material.side = THREE.DoubleSide;
  mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 32), M("#2d6fb0", 0.45), -0.7, 0.07, wallZ + 0.3);
  mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.01, 32), M("#7cc8f0", 0.1, 0, { transparent: true, opacity: 0.7 }), -0.7, 0.28, wallZ + 0.3, scene, false);
  mesh(new THREE.TorusGeometry(0.17, 0.012, 10, 40), M("#2d6fb0", 0.45), -0.7, 0.34, wallZ + 0.3).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.09, 24), M("#e8b84a", 0.4), -0.35, 0.045, wallZ + 0.45);
  // a shower: pipe from the ceiling, a head
  rod([0.95, 2.9, wallZ + 0.06], [0.95, 2.05, wallZ + 0.06], 0.014, steel);
  rod([0.95, 2.05, wallZ + 0.06], [0.95, 2.05, wallZ + 0.2], 0.014, steel);
  const head = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 32), steel, 0.95, 1.99, wallZ + 0.22); head.rotation.x = 0.3;
  mesh(new THREE.CylinderGeometry(0.014, 0.05, 0.05, 20), steel, 0.95, 2.03, wallZ + 0.205).rotation.x = 0.3;
  // a drain at the floor and a soap on the floor tile
  mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 32), steel, 0.65, 0.006, 0.45, scene, false);
  return { near: scene, far: new THREE.Group() };
}
