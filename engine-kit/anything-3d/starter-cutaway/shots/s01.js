// One shot: build it, say where the camera is. No movement until the stills are approved.
export function place({ f, group, far, parts, look }) {
  parts.seabed.make(f, far, { color: look.mats.ground });
  parts.cable.make(f, group, { length: 7 });
  f.label("Glass core", new f.THREE.Vector3(3.5, 0, 0), { dx: -160, dy: -260 });
  return { camera: { pos: [7, 3, 23], look: [1, 0, 0] }, headline: "Inside the cable" };
}
