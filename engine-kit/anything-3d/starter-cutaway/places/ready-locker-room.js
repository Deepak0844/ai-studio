// READY PLACE: a bright station locker room with an empty back wall between two windows, for a rack of lockers or anything
// that stands on the floor. Metres, y up. Stand: the floor 0.75 m in front of the back wall.
import { tools } from "./ready-kit.js";
export default function lockerRoom() {
  const { THREE, scene, far, sideWalls, M, mesh, box, tileTex, tiled } = tools(31);
  const floor = tileTex("#d9c7a3", "#b9a582", 1, 1), wallZ = -0.75;
  mesh(new THREE.BoxGeometry(12, 0.1, 18), M("#fff", 0.5, 0, { map: tiled(floor, 12, 18) }), 0, -0.05, 7.6, scene, false);
  // wall: teal below, light above, with a window each side that shows the street
  const up = M("#a9d6d2", 0.85), low = M("#2f8f86", 0.6), trim = M("#f4ead2", 0.6);
  mesh(new THREE.BoxGeometry(12, 1.05, 0.1), low, 0, 0.525, wallZ, scene, false);
  // Above the windows the wall is cream, then a wooden ceiling with beams and hanging lamps: seen from inside only, so a camera
  // that looks down from higher than the ceiling still sees the room.
  const cream = M("#efe3c6", 0.85), beam = M("#a56a35", 0.65, 0, { emissive: "#4a2c12" }), TOP = 4.7;
  mesh(new THREE.BoxGeometry(12, TOP - 3.4, 0.1), cream, 0, (TOP + 3.4) / 2, wallZ, scene, false);
  box(12, 0.09, 0.14, trim, 0, 3.44, wallZ + 0.03, 0.02);
  const lid = mesh(new THREE.PlaneGeometry(12, 17.4), M("#d9a868", 0.8, 0, { emissive: "#6b4a26" }), 0, TOP, 7.9, scene, false);
  lid.rotation.x = Math.PI / 2;
  // Beams: only their undersides, so none of them crosses the picture from above.
  for (let i = 0; i < 11; i++) mesh(new THREE.PlaneGeometry(12, 0.26), beam, 0, TOP - 0.06, 0.6 + i * 1.5, scene, false).rotation.x = Math.PI / 2;
  const shade = M("#1f8a80", 0.45), bulb = new THREE.MeshBasicMaterial({ color: "#fff3cf" });
  for (const x of [-4.4, -1.5, 1.5, 4.4]) {
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), M("#39464d", 0.5, 0.3), x, TOP - 0.45, 0.1, scene, false);
    mesh(new THREE.CylinderGeometry(0.06, 0.26, 0.2, 32, 1, true), shade, x, TOP - 0.78, 0.1, scene, false).material.side = THREE.DoubleSide;
    mesh(new THREE.SphereGeometry(0.09, 20, 14), bulb, x, TOP - 0.84, 0.1, scene, false);
  }
  // A round clock to the side: in the middle it stands behind the headline.
  const dial = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 48), M("#fffaf0", 0.5), -3, 3.95, wallZ + 0.08, scene, false), rim = mesh(new THREE.TorusGeometry(0.3, 0.03, 12, 48), M("#1f5c9c", 0.5), -3, 3.95, wallZ + 0.1, scene, false);
  dial.rotation.x = Math.PI / 2;
  for (const [l, a] of [[0.2, 0.5], [0.14, -1.2]]) { const hand = box(0.02, l, 0.01, M("#20303a", 0.5), -3 + (Math.sin(a) * l) / 2, 3.95 + (Math.cos(a) * l) / 2, wallZ + 0.115, 0.004); hand.rotation.z = -a; }
  for (const [w, x] of [[3.5, 0], [2.6, -4.7], [2.6, 4.7]]) mesh(new THREE.BoxGeometry(w, 2.35, 0.1), up, x, 2.225, wallZ, scene, false);
  sideWalls(6, [wallZ, 16.6], [0, TOP], up);
  box(12, 0.07, 0.16, trim, 0, 1.08, wallZ + 0.03, 0.02);
  for (const s of [-1, 1]) {
    const x = s * 2.58;
    for (const [w, h, dx, y] of [[1.74, 0.08, 0, 3.4], [1.74, 0.08, 0, 1.12], [0.08, 2.3, -0.83, 2.26], [0.08, 2.3, 0.83, 2.26], [0.05, 2.3, 0, 2.26]]) box(w, h, 0.14, trim, x + dx, y, wallZ + 0.03, 0.01);
    // a bench below each window
    box(1.5, 0.07, 0.4, M("#b8713a", 0.55), x, 0.46, -0.3, 0.02); for (const d of [-0.6, 0.6]) box(0.06, 0.44, 0.34, M("#39464d", 0.5, 0.3), x + d, 0.22, -0.3, 0.01);
  }
  // The sky goes round behind the room, so a window seen from the side shows it too.
  mesh(new THREE.CylinderGeometry(24, 24, 40, 48, 1, true), new THREE.MeshBasicMaterial({ color: "#cfeaf2", side: THREE.BackSide }), 0, 4, 0, far, false);
  for (let i = 0; i < 9; i++) { mesh(new THREE.BoxGeometry(1.5, 2 + (i % 3) * 0.7, 1), M(["#e9c9a8", "#f0e4b8", "#e6b5b0"][i % 3], 0.9), -7 + i * 1.8, 1.4, -7.5, far, false); mesh(new THREE.SphereGeometry(0.8, 16, 12), M("#5f9a4a", 1), -6.4 + i * 1.7, 1.1, -5.6, far, false); }
  return { near: scene, far };
}
