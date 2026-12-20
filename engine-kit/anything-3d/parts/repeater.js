export function make(f, parent) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats } = f;
  const along = (m) => { m.rotation.z = Math.PI / 2; return m; };
  along(f.cyl(0.8, 2.2, mats.chrome, 0, 0, 0, g));
  for (const x of [-0.75, 0.75]) along(f.cyl(0.86, 0.22, mats.paint("#f2b51f"), x, 0, 0, g));
  for (const side of [-1, 1]) {
    const nose = f.cyl(0.55, 0.6, mats.dark, side * 1.4, 0, 0, g);
    nose.geometry = new f.THREE.CylinderGeometry(0.34, 0.8, 0.6, 48);
    nose.rotation.z = (-side * Math.PI) / 2;
  }
  return g;
}
