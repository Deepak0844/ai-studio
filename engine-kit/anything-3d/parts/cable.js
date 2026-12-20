export function make(f, parent, { length = 7, cut = true } = {}) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats } = f;
  // Each layer is shorter than the one inside it, so the near (+x) end shows them all.
  const layer = (r, short, mat) => { const m = f.cyl(r, length - short, mat, -short / 2, 0, 0, g); m.rotation.z = Math.PI / 2; return m; };
  const step = cut ? 0.7 : 0;
  layer(0.55, step * 4, mats.dark);
  layer(0.34, step * 2, mats.copper);
  const glow = new f.THREE.MeshStandardMaterial({ color: 0x8ff6ff, emissive: 0x33d6ee, emissiveIntensity: 0.9 });
  layer(0.13, 0, glow);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const wire = f.cyl(0.075, length - step * 3, mats.chrome, -step * 1.5, Math.cos(a) * 0.43, Math.sin(a) * 0.43, g);
    wire.rotation.z = Math.PI / 2;
  }
  return g;
}
