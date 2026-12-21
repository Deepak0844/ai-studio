export function make(f, parent, { color = "#c9a86a" } = {}) {
  const g = new f.THREE.Group();
  parent.add(g);
  const { mats } = f;
  f.box(70, 0.5, 40, mats.paint(color), 0, -1.45, -10, 0.1, g);
  // Placed by a fixed rule, never at random: every frame is drawn alone.
  for (let i = 0; i < 26; i++) {
    const x = ((i * 7.3) % 34) - 17, z = -2 - ((i * 4.7) % 18), r = 0.25 + ((i * 3) % 5) * 0.14;
    f.ball(r, mats.paint(i % 3 ? "#8b7a63" : "#6f8f80"), x, -1.2 + r * 0.45, z, g).scale.y = 0.6;
  }
  return g;
}
