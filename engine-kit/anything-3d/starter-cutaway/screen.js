// A device with a real, sharp screen: a phone, a card machine, a ticket machine, a dashboard panel. The screen is drawn
// with Canvas 2D, so its words stay crisp from any camera, and it never goes grey under the film's light.
//   import { device } from "../app/screen.js";
//   const phone = device(f, { w, h, d, radius, frame: "metal" | "plastic", parent, draw: (ui) => { ... } });
//   phone.redraw((ui) => { ... })    a new screen (the next step of the app)
// Sizes in metres (a phone: w 0.076, h 0.158, d 0.0085). In draw, every size is in % of the screen's width:
//   ui.status(time)                       the top line: time, signal, battery
//   ui.title(text)                        the screen's title, top left
//   ui.card(x, y, w, h)                   a white rounded card
//   ui.text(str, x, y, { size, weight, color, align, max })   shrinks to fit max (% wide), then ends in "…"
//   ui.button(label, y, { color })        a wide rounded button
//   ui.avatar(letter, x, y, r, color)     a round badge with a letter
//   ui.row(title, sub, y)                 a list row: a card with a title and a grey line under it
//   ui.bar()                              the home bar at the bottom
//   ui.ctx, ui.u, ui.W, ui.H              the canvas itself, for anything else (u = 1% of the width in pixels)
// The screen height in % of its width is ui.H / ui.u (a phone: about 205).

const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, 'Noto Sans Tamil', sans-serif";

/** Drawing helpers on a 2D context of W x H pixels; sizes in % of W. */
export function makeUi(ctx, W, H) {
  const u = W / 100;
  const font = (size, weight) => { ctx.font = `${weight} ${size * u}px ${FONT}`; };
  const round = (x, y, w, h, r) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x * u, y * u, w * u, h * u, r * u);
    else ctx.rect(x * u, y * u, w * u, h * u);
  };
  const ui = {
    ctx, u, W, H,
    /** Fills the whole screen. */
    fill(color = "#f6f7fb") { ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); },
    /** Text that never spills: shrinks in 0.25 steps down to size 2.5, then is cut with "…". */
    text(str, x, y, { size = 4, weight = 500, color = "#1b1f2a", align = "left", max = 88 } = {}) {
      // never past the screen edge: the room left from x, the way the text runs
      const edge = align === "right" ? x : align === "center" ? 2 * Math.min(x, 100 - x) : 100 - x;
      const room = Math.max(0, Math.min(max, edge)) * u;
      let s = String(str), k = size;
      font(k, weight);
      while (ctx.measureText(s).width > room && k > 2.5) { k = Math.max(2.5, k - 0.25); font(k, weight); }
      if (ctx.measureText(s).width > room) {
        const chars = [...s];
        while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > room) chars.pop();
        s = `${chars.join("").trimEnd()}…`;
      }
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(s, x * u, y * u);
      ctx.textAlign = "left";
      return ui;
    },
    status(time = "9:41") {
      ui.text(time, 7, 7.5, { size: 3.6, weight: 600, max: 30 });
      ui.text("▮▮▮  84%", 93, 7.5, { size: 3.2, weight: 600, align: "right", max: 30 });
      return ui;
    },
    title(text) { return ui.text(text, 6, 19, { size: 5.2, weight: 700 }); },
    card(x, y, w, h) {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(20,30,60,0.10)";
      ctx.shadowBlur = 4 * u;
      ctx.shadowOffsetY = 1 * u;
      round(x, y, w, h, Math.min(5, h / 2));
      ctx.fill();
      ctx.restore();
      return ui;
    },
    button(label, y, { color = "#1fae6b" } = {}) {
      ctx.fillStyle = color;
      round(6, y, 88, 14, 7);
      ctx.fill();
      return ui.text(label, 50, y + 9, { size: 5, weight: 700, color: "#ffffff", align: "center", max: 80 });
    },
    avatar(letter, x, y, r, color = "#ffb703") {
      ctx.beginPath();
      ctx.arc(x * u, y * u, r * u, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      return ui.text(letter, x, y + r * 0.37, { size: r, weight: 700, color: "#ffffff", align: "center", max: r * 2 });
    },
    row(title, sub, y) {
      ui.card(6, y, 88, 16);
      ui.text(title, 10, y + 7, { size: 3.8, weight: 600, max: 80 });
      return ui.text(sub, 10, y + 12, { size: 3.1, color: "#6b7280", max: 80 });
    },
    bar() {
      ctx.fillStyle = "#c5c9d3";
      round(35, H / u - 3.5, 30, 1.2, 0.6);
      ctx.fill();
      return ui;
    },
  };
  return ui;
}

/** A rounded rectangle outline, centred on 0. */
function roundedRect(THREE, w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
/** A flat rounded face whose uv runs 0 to 1 across it, so a picture fills it exactly. */
function face(THREE, w, h, r) {
  const g = new THREE.ShapeGeometry(roundedRect(THREE, w, h, r), 24), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

/** A device with a drawn screen, facing +z, centred on its own middle. Returns a THREE.Group with redraw(draw).
 *  @param {any} f
 *  @param {{ w?: number, h?: number, d?: number, radius?: number, frame?: string, draw?: (ui: any) => void, px?: number, parent?: any }} [options] */
export function device(f, { w = 0.076, h = 0.158, d = 0.0085, radius = 0.011, frame = "metal", draw = () => {}, px = 1200, parent = null } = {}) {
  const { THREE } = f;
  const group = new THREE.Group();
  group.name = "device";
  const edge = Math.min(d * 0.47, radius, w / 2.01, h / 2.01);
  const body = f.RoundedBoxGeometry ? new f.RoundedBoxGeometry(w, h, d, 10, edge) : new THREE.BoxGeometry(w, h, d);
  const metal = frame === "metal";
  const shell = new THREE.Mesh(body, new THREE.MeshPhysicalMaterial(metal
    ? { color: 0x9aa3ab, metalness: 0.9, roughness: 0.28, clearcoat: 0.3 }
    : { color: frame === "plastic" ? 0x2a2d33 : frame, metalness: 0, roughness: 0.5 }));
  shell.name = "frame";
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);
  const lip = Math.min(w, h) * 0.008, step = d * 0.012;
  const black = new THREE.Mesh(face(THREE, w - lip, h - lip, radius), new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.3 }));
  black.name = "face";
  black.position.z = d / 2 + step;
  group.add(black);
  const sw = w - lip * 4, sh = h - lip * 4;
  const W = Math.round(px), H = Math.round((px * sh) / sw);
  const canvas = f.makeCanvas?.(W, H) ?? Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const screen = new THREE.Mesh(face(THREE, sw, sh, Math.max(0, radius - lip * 2)), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.name = "screen";
  screen.position.z = d / 2 + step * 2;
  group.add(screen);
  const glass = new THREE.Mesh(face(THREE, w - lip, h - lip, radius), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false }));
  glass.name = "glass";
  glass.position.z = d / 2 + step * 4;
  glass.material.userData.seeThrough = true;
  group.add(glass);
  group.userData.screen = { w: sw, h: sh };
  group.redraw = (paint = draw) => {
    const ui = makeUi(ctx, W, H);
    ctx.clearRect?.(0, 0, W, H);
    ui.fill();
    paint(ui);
    tex.needsUpdate = true;
    return group;
  };
  group.redraw(draw);
  if (parent) parent.add(group);
  return group;
}
