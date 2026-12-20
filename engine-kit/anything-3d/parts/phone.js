export function make(f, parent, { screen = "#7fd4e8", lit = true } = {}) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats } = f;
  f.box(1.5, 2.9, 0.22, mats.dark, 0, 1.45, 0, 0.22, g);
  f.box(1.3, 2.5, 0.05, mats.paint(lit ? screen : "#35474d"), 0, 1.45, 0.12, 0.12, g);
  f.box(0.45, 0.09, 0.06, mats.dark, 0, 2.6, 0.13, 0.04, g);
  f.disc(0.3, 0.05, mats.paint("#ffffff"), 0, 1.6, 0.16, g);
  f.box(0.8, 0.14, 0.05, mats.paint("#ffffff"), 0, 1.0, 0.16, 0.06, g);
  return g;
}
