export function make(f, parent, { color = "#d9b978", side = 1 } = {}) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats, THREE } = f;
  const bank = new THREE.Shape();
  bank.moveTo(0, 0);
  bank.lineTo(2.4, 2.4);
  bank.lineTo(7, 2.4);
  bank.lineTo(7, 0);
  const land = f.box(1, 1, 1, mats.paint(color), 0, 0, 0, 0, g);
  land.geometry = new THREE.ExtrudeGeometry(bank, { depth: 2.4, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
  land.position.z = -1.2;
  f.box(2.2, 1.4, 1.4, mats.paint("#f1e9da"), 4.2, 3.1, 0, 0.1, g);
  f.box(2.5, 0.3, 1.7, mats.paint("#b9332b"), 4.2, 3.95, 0, 0.1, g);
  f.box(0.5, 0.8, 0.1, mats.dark, 3.8, 2.8, 0.72, 0.05, g);
  f.box(0.5, 0.4, 0.1, mats.paint("#2f7f99"), 4.7, 3.2, 0.72, 0.05, g);
  f.cyl(0.07, 2.6, mats.chrome, 6, 3.7, 0, g);
  f.ball(0.18, mats.paint("#d2352c"), 6, 5.05, 0, g);
  g.scale.x = side;
  return g;
}
