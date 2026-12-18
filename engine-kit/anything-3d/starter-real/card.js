// A flat card over the 3D world, for a rule, a comparison, a number or a step to take. Written over before every drawing job.
//   import { makeCard } from "./app/card.js";
//   const card = makeCard(renderer.domElement);          // once
//   in render(t): const g = card.show(k);                // k 0 to 1: blurs the world behind, fades the card in; 0 puts it away
//                 if (g) { ...draw on g... }             // a clean 2D canvas, 1080 x 1920, whatever the frame's size
//   card.tick(x, y, r)   card.cross(x, y, r)   card.arrow([x, y], [x, y], colour)
// Draw from 320 down to 1400: the headline is above, the captions below. Words drawn on g are part of the picture: large and few.
export function makeCard(world) {
  const canvas = document.body.appendChild(document.createElement("canvas"));
  canvas.width = 1080;
  canvas.height = 1920;
  canvas.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1;display:none";
  const g = canvas.getContext("2d");
  const line = (points, colour, width = 18) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  const dot = (x, y, r, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  return {
    show(k) {
      const on = Math.min(1, Math.max(0, k));
      canvas.style.display = on ? "block" : "none";
      canvas.style.opacity = on;
      world.style.filter = on ? `blur(${1.6 * on}vmin) brightness(${1 - 0.55 * on})` : "";
      world.style.transform = on ? "scale(1.06)" : ""; // the blur's soft edge stays outside the frame
      if (!on) return null;
      g.clearRect(0, 0, 1080, 1920);
      return g;
    },
    tick(x, y, r = 70) {
      dot(x, y, r, "#1fbf66");
      line([[x - r * 0.48, y], [x - r * 0.11, y + r * 0.4], [x + r * 0.5, y - r * 0.37]], "#fff", r / 4);
    },
    cross(x, y, r = 70) {
      dot(x, y, r, "#ff4d5e");
      for (const side of [1, -1]) line([[x - r * 0.4, y - r * 0.4 * side], [x + r * 0.4, y + r * 0.4 * side]], "#fff", r / 4);
    },
    arrow(from, to, colour = "#fff", width = 18) {
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0]), head = width * 2.6;
      line([from, to], colour, width);
      line([-0.6, 0.6].map((s) => [to[0] - head * Math.cos(angle + s), to[1] - head * Math.sin(angle + s)]).toSpliced(1, 0, to), colour, width);
    },
  };
}
