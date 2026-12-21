export function make(f, parent) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats, THREE } = f;
  const iron = mats.paint("#3b5560");
  f.cyl(0.16, 2.6, iron, 0, 1.35, 0, g);
  f.ring(0.34, 0.1, iron, 0, 2.95, 0, g);
  f.box(1.5, 0.18, 0.18, iron, 0, 2.3, 0, 0.08, g);
  const arms = f.ring(1.1, 0.16, iron, 0, 1.1, 0, g);
  arms.geometry = new THREE.TorusGeometry(1.1, 0.16, 16, 60, Math.PI);
  arms.rotation.z = Math.PI;
  for (const side of [-1, 1]) {
    const fluke = f.cyl(0.3, 0.5, iron, side * 1.1, 1.3, 0, g);
    fluke.geometry = new THREE.ConeGeometry(0.32, 0.55, 24);
  }
  return g;
}
