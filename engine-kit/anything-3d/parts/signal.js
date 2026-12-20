export function make(f, parent, { points = [[-3, 0, 0], [3, 0, 0]], color = "#8ff6ff", count = 9 } = {}) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { THREE } = f;
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2 });
  const dots = Array.from({ length: count }, () => f.ball(0.2, glow, 0, 0, 0, g));
  // progress: how far the front of the signal has come. reach: where it dies (1 = it arrives).
  g.userData.set = (progress, reach = 1) => dots.forEach((dot, i) => {
    const at = progress - i * (0.6 / count);
    dot.visible = at >= 0 && at <= reach;
    dot.position.copy(path.getPointAt(Math.max(0, Math.min(1, at))));
    dot.scale.setScalar(reach >= 1 ? 1 : Math.max(0.15, 1 - at / reach));
  });
  g.userData.set(1);
  return g;
}
