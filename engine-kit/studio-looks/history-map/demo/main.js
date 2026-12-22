// The sample film: "The Chola Navy" (the raid on Srivijaya, c. 1025). One example among many: learn the technique
// (toolkit calls, moves on spoken words, labels that place themselves), never its story, shots or timings.
import { createMap, C } from "./draw.js";
import { ease, road } from "./map.js";
import { cue } from "./cue.js";

const canvas = document.getElementById("c");
canvas.width = innerWidth; canvas.height = innerHeight;
const ctx = canvas.getContext("2d");
const [data50, data110, voice] = await Promise.all(["world-50m.json", "world-110m.json", "words.json"].map((f) => fetch(f).then((r) => r.json())));
await document.fonts.ready;

const LAT0 = 8; // the film's own latitude: east-west distances shrink by its cosine
const M = createMap(ctx, { data50, data110, lat0: LAT0, lang: "en" });
const at = (line, word, nth = 1) => cue(voice.words, line, voice.starts[line], word, nth);
const on = (t, t0, d = 0.35) => { const u = Math.max(0, Math.min(1, (t - t0) / d)); return u * u * (3 - 2 * u); };

// Lines, in film time. Each shot runs from its line's start to the next line's start.
const LINES = {
  n01: "A thousand years ago, a Tamil king sent his navy across an ocean.",
  n02: "Rajendra Chola ruled South India's coast, and grew rich on sea trade.",
  n03: "But every ship bound for China passed one narrow gate: the Strait of Malacca.",
  n04: "The Srivijaya kingdom held that gate, and taxed everyone who used it.",
  n05: "Around 1025, Chola ships crossed the Bay of Bengal and struck its ports, even Kadaram.",
  n06: "It was a raid, not a conquest, but it showed how far Tamil ships could reach.",
};
const HEAD = { n01: "The Chola Navy", n02: "Rajendra Chola", n03: "The narrow gate", n04: "Srivijaya's toll", n05: "The raid of 1025", n06: "How far they reached" };
const IDS = Object.keys(LINES), DUR = 36.17;
const starts = IDS.map((id) => voice.starts[id]), ends = [...starts.slice(1), DUR];

// Every move lands on its word.
const T = {
  thousand: at("n01", "thousand"), king: at("n01", "king"), navy: at("n01", "navy"), across: at("n01", "across"),
  chola: at("n02", "Chola"), coast: at("n02", "coast"), rich: at("n02", "rich"),
  ship: at("n03", "ship"), bound: at("n03", "bound"), china: at("n03", "China"), narrow: at("n03", "narrow"), gate: at("n03", "gate"), strait: at("n03", "Strait"),
  srivijaya: at("n04", "Srivijaya"), held: at("n04", "held"), taxed: at("n04", "taxed"),
  year: at("n05", "1025"), ships: at("n05", "ships"), crossed: at("n05", "crossed"), struck: at("n05", "struck"), ports: at("n05", "ports"), kadaram: at("n05", "Kadaram"),
  raid: at("n06", "raid"), conquest: at("n06", "conquest"), far: at("n06", "far"), reach: at("n06", "reach"),
};

const P = { thanjavur: [79.14, 10.79], naga: [79.84, 10.77], kadaram: [100.37, 5.65], palembang: [104.75, -2.98], malayu: [103.6, -1.6], pannai: [100.2, 2.75], gate: [101.0, 2.75] };
// Borders c. 1025 are approximate (the note says so on screen); each is trimmed to the real coastline.
const CHOLA = { poly: [[76.3, 8.2], [75.9, 10.5], [74.6, 13.2], [75.6, 14.6], [77.5, 15.6], [80, 16.4], [82.3, 17.4], [84.6, 19.2], [86.2, 19.8], [84.4, 16], [81.6, 15.2], [80.6, 13.8], [80.4, 11], [80.2, 10.1], [80.4, 9.9], [81.9, 7.6], [81.6, 6.3], [80.2, 6.1], [79.7, 7.5], [79.6, 8.9], [78.5, 8], [77.5, 7.8]], from: P.thanjavur, color: C.sides[0] };
const SRI = { poly: [[98.3, 7.6], [100.8, 7.2], [102.2, 5.6], [104.6, 1.0], [106.9, -3.2], [106.4, -6.3], [104.4, -6.3], [101.3, -4.2], [98.3, -0.6], [95, 3.6], [94.8, 6.3], [97, 6.1]], from: P.palembang, color: C.sides[1] };
const chinaRoad = road([[80.6, 10.8], [86, 8.6], [92, 7], [96.6, 6.4], [99.2, 4.6], [101, 2.75], [103.4, 1.25], [105.2, 3], [107.8, 8.5], [110.6, 14], [112.6, 19], [113.2, 22.2]], LAT0);
const fleetRoad = road([[80.6, 10.9], [86, 11.2], [92, 9.6], [96.5, 7.4], [99.3, 6.1]], LAT0);
const westRoad = road([[79.9, 10.2], [78.2, 7.2], [75.5, 8.6], [70, 12], [62, 17]], LAT0);
const eastRoad = road([[87, 9], [83.5, 10.2], [80.4, 10.8]], LAT0);
const homeRoad = road([[99.3, 6.6], [95.5, 9], [90, 12.4], [85, 12.6], [80.7, 11.2]], LAT0);
const strikeRoads = ["pannai", "malayu", "palembang", "kadaram"].map((k) => ({ k, rd: road([[99.3, 6.1], [(99.3 + P[k][0]) / 2 + 1.2, (6.1 + P[k][1]) / 2], P[k]], LAT0, 60) }));
const strikeAt = { pannai: T.struck, malayu: T.struck + 0.12, palembang: T.ports, kadaram: T.kadaram };

// Cameras: { lon, lat, span } eased between, each move started by a word.
function camera(i, t) {
  switch (i) {
    case 0: return ease({ lon: 93, lat: 9, span: 52 }, { lon: 92, lat: 8, span: 46 }, starts[0], ends[0], t);
    case 1: return ease({ lon: 80.6, lat: 13.5, span: 21 }, { lon: 80.2, lat: 12.4, span: 17.5 }, starts[1], ends[1], t);
    case 2: return ease({ lon: 96, lat: 11, span: 46 }, { lon: 101, lat: 3.2, span: 15 }, T.narrow, T.narrow + 0.9, t);
    case 3: return ease({ lon: 101.6, lat: 1.6, span: 17 }, { lon: 102, lat: 0.6, span: 15 }, starts[3], ends[3], t);
    case 4: return t < T.struck ? ease({ lon: 89, lat: 8, span: 34 }, { lon: 94, lat: 6.5, span: 32 }, T.crossed, T.crossed + 1.5, t) : ease({ lon: 94, lat: 6.5, span: 32 }, { lon: 100.5, lat: 2.4, span: 21 }, T.struck, T.struck + 1.1, t);
    default: return ease({ lon: 90.5, lat: 7.6, span: 30 }, { lon: 90.2, lat: 8, span: 33 }, starts[5], ends[5], t);
  }
}
const kingdoms = (i, t) => [
  { ...CHOLA, grow: i === 0 ? on(t, T.king, 0.8) : i === 1 ? on(t, T.chola, 1.0) : 1 },
  { ...SRI, grow: i < 3 ? 0 : i === 3 ? on(t, T.srivijaya, 1.0) : 1 },
];

function render(t) {
  let i = 0; while (i < IDS.length - 1 && t >= ends[i]) i++;
  const id = IDS[i], out = 1 - on(t, ends[i] - 0.25, 0.25), a = on(t, starts[i] - 0.05, 0.3) * out;
  M.frame(camera(i, t), kingdoms(i, t));
  const S = M.S, SM = M.SM;

  if (i === 0) {
    M.region("BAY OF BENGAL", 89, 14.5, { a: on(t, 0.3, 0.6) });
    M.region("INDIAN OCEAN", 85, -2, { a: on(t, 0.3, 0.6) });
    const [kx, ky] = S(...P.thanjavur); M.crown(kx, ky - 30, 30 * on(t, T.king, 0.3));
    for (let k = 0; k < 4; k++) { const [x, y] = S(81.2 + k * 0.5, 11.6 - k * 0.7); M.ship(x, y, 22, 0, C.sides[0], on(t, T.navy + k * 0.08, 0.28)); }
    M.route(fleetRoad, 0, on(t, T.across, 1.3), { color: C.sides[0], width: 14, head: 30 });
  }
  if (i === 1) {
    M.city("Thanjavur", ...P.thanjavur, { side: -1, a: on(t, starts[1], 0.3), priority: 3 });
    const [kx, ky] = S(...P.thanjavur); M.crown(kx, ky - 34, 32 * on(t, starts[1] + 0.1, 0.3));
    M.region("CHOLA", 78, 12.6, { a: on(t, T.chola + 0.3, 0.4), size: 1.5, color: "rgba(255,255,255,.95)", priority: 2 });
    const coast = road([[80.3, 15.8], [80.2, 13.2], [79.9, 11.4], [79.9, 10.3]], LAT0);
    M.route(coast, 0, on(t, T.coast, 0.5), { color: C.gold, width: 9, glow: true });
    const g = on(t, T.rich, 0.6);
    if (g > 0) {
      M.route(westRoad, 0, 1, { color: `rgba(255,246,222,${0.7 * g})`, width: 5, dash: [14, 12] });
      M.route(eastRoad, 0, 1, { color: `rgba(255,246,222,${0.7 * g})`, width: 5, dash: [14, 12] });
      for (let k = 0; k < 5; k++) { const f = ((t - T.rich) * 0.35 + k / 5) % 1; M.coin(...SM(westRoad.at(1 - f)), 13, g); M.coin(...SM(eastRoad.at(f)), 13, g); }
    }
  }
  if (i === 2 || i === 3) {
    M.route(chinaRoad, 0, i === 2 ? on(t, T.bound, 0.9) : 1, { color: "rgba(255,246,222,.85)", width: 6, dash: [16, 12] });
    if (i === 2) {
      const away = 1 - on(t, T.narrow + 0.5, 0.3);
      M.region("CHINA", 109, 25.5, { a: on(t, T.ship, 0.3) * away, size: 1.2, color: "#fff", priority: 2 });
      M.region("INDIA", 78.5, 18, { a: on(t, starts[2] + 0.2, 0.4) * away, size: 1.2, color: "#fff", priority: 2 });
      M.region("STRAIT OF MALACCA", 99.6, 4.6, { a: on(t, T.gate, 0.3), color: "#fff", priority: 3 });
    }
    const n = i === 2 ? 1 : 6;
    for (let k = 0; k < n; k++) {
      const f = i === 2 ? 0.02 + 0.5 * on(t, T.ship, 4.5) : (0.33 + ((t - starts[3]) * 0.028 + k * 0.035)) % 1;
      const [x, y, h] = chinaRoad.at(f), [sx, sy] = SM([x, y]);
      M.ship(sx, sy, i === 2 ? 26 : 30, h, "#F4EBD6", i === 2 ? on(t, T.ship, 0.3) : 1);
      if (i === 3 && t > T.taxed) { const past = f - 0.505; if (past > 0 && past < 0.06) M.coin(sx, sy - 50 - 50 * (past / 0.06), 15, 1 - past / 0.06); }
    }
    const [gx, gy] = S(...P.gate), gs = (i === 2 ? on(t, T.gate, 0.3) : 1) * 34;
    if (gs > 0) M.fort(gx + 40, gy - 20, gs, i === 3 ? C.sides[1] : "#F4EBD6", i === 3 ? on(t, T.held, 0.4) : 0);
    if (i === 3) {
      M.city("Palembang", ...P.palembang, { a: on(t, T.srivijaya, 0.3), priority: 3 });
      M.region("SRIVIJAYA", 102.6, -1.0, { a: on(t, T.srivijaya + 0.6, 0.3), size: 1.3, color: "#fff", priority: 2 });
      const tax = on(t, T.taxed, 0.3); if (tax > 0) M.text("TOLL", gx + 40, gy + 34, { size: M.L.label, weight: 800, color: C.gold, align: "center", alpha: tax });
    }
  }
  if (i === 4) {
    M.region("BAY OF BENGAL", 88.5, 14.5, { a: on(t, starts[4] + 0.2, 0.5) * (1 - on(t, T.crossed - 0.2, 0.4)) });
    M.region("SRIVIJAYA", 102.8, -1.2, { a: on(t, T.struck + 0.2, 0.4), size: 1.2, color: "#fff", priority: 1 });
    M.city("Nagapattinam", ...P.naga, { a: on(t, starts[4] + 0.3, 0.3) * (1 - on(t, T.struck + 0.5, 0.3)), priority: 2 });
    const f = on(t, T.crossed, 1.5);
    M.route(fleetRoad, 0, f, { color: C.sides[0], width: 14 });
    M.fleet(fleetRoad, f, 7, C.sides[0], on(t, T.ships, 0.4));
    for (const { k, rd } of strikeRoads) {
      const go = on(t, strikeAt[k] - 0.3, 0.3); if (go <= 0) continue;
      M.route(rd, 0, go, { color: C.sides[0], width: 8, head: go < 1 ? 18 : 0 });
      const k01 = Math.max(0, Math.min(1, (t - strikeAt[k]) / 0.7));
      if (t >= strikeAt[k]) M.burst(...P[k], k === "kadaram" ? 62 : 40, 0.1 + 0.9 * k01);
    }
    M.city("Kadaram (Kedah)", ...P.kadaram, { side: -1, a: on(t, T.kadaram, 0.3), priority: 4 });
    M.city("Palembang", ...P.palembang, { a: on(t, T.ports, 0.3), priority: 3 });
    const d = on(t, T.year, 0.25); if (d > 0) M.dateStamp("1025 CE", d * (1 - on(t, T.crossed, 0.4)), d);
  }
  if (i === 5) {
    M.route(fleetRoad, 0, 1, { color: C.sides[0], width: 12, head: 26 });
    const back = on(t, T.conquest + 0.2, 1.0); M.route(homeRoad, 0, back, { color: "#FFF6DE", width: 6, dash: [14, 10], head: back > 0.02 ? 20 : 0 });
    M.region("SRIVIJAYA", 102.2, 0.2, { size: 1.0, color: "rgba(255,255,255,.9)", priority: 1 });
    M.region("CHOLA", 77.6, 14.2, { size: 1.2, color: "rgba(255,255,255,.92)", priority: 1 });
    const raid = on(t, T.raid, 0.25); if (raid > 0) { const [x, y] = S(93, 2.6); M.text("RAID, NOT CONQUEST", x, y, { size: M.L.label * 1.05 * (1.3 - 0.3 * raid), weight: 800, align: "center", alpha: raid }); }
    const r = on(t, T.far, 0.8);
    if (r > 0) {
      const [ax, ay] = S(...P.naga), [bx, by] = S(...P.kadaram), ex = ax + (bx - ax) * r, ey = ay + (by - ay) * r;
      ctx.save(); ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.setLineDash([4, 10]); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(ax, ay - 150); ctx.lineTo(ex, ey - 150); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(ax, ay - 165); ctx.lineTo(ax, ay - 135); ctx.moveTo(ex, ey - 165); ctx.lineTo(ex, ey - 135); ctx.stroke(); ctx.restore();
      M.text("about 2,300 km of open sea", (ax + bx) / 2, (ay + by) / 2 - 190, { size: M.L.label, weight: 700, color: C.gold, align: "center", alpha: on(t, T.far + 0.5, 0.3) });
    }
    const pulse = t - T.reach; if (pulse > 0) { const [x, y] = S(...P.kadaram); for (let k = 0; k < 2; k++) { const q = (pulse * 0.8 + k * 0.5) % 1; ctx.save(); ctx.globalAlpha = 1 - q; ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 14 + q * 70, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); } }
    M.city("Kadaram (Kedah)", ...P.kadaram, { side: -1, priority: 4 });
    M.city("Nagapattinam", ...P.naga, { priority: 3 });
  }

  M.labels();
  // Polish: who is who, and when.
  const sides = [{ color: C.sides[0], text: "Chola", letter: "C" }, ...(i >= 3 ? [{ color: C.sides[1], text: "Srivijaya", letter: "S" }] : [])];
  M.legend(i >= 1 ? sides : [], on(t, starts[1] + 0.3, 0.4));
  const now = i <= 1 ? 1014 + 6 * on(t, starts[1], ends[1] - starts[1]) : i < 4 ? 1020 + 4 * on(t, starts[2], ends[3] - starts[2]) : 1025;
  M.timeline([{ year: 1014, label: "1014 crowned" }, { year: 1025, label: "1025 raid" }, { year: 1044, label: "1044" }], now, [1005, 1050], on(t, T.thousand, 0.4) * (i < 5 ? 1 : 1 - on(t, ends[5] - 0.4, 0.4)));
  M.note();
  M.headline(HEAD[id], a);
  if (i === 0) M.text("c. 1025 CE", canvas.width / 2, M.L.safe.top + M.L.head * 1.75, { size: M.L.label, weight: 700, color: C.gold, align: "center", alpha: on(t, T.thousand, 0.3) * out, spacing: 3 });
  M.caption(LINES[id], on(t, starts[i], 0.2) * out);
}

window.DUR = DUR;
window.render = render;
window.TEXTS = (t) => { render(t); return M.texts(); };
window.EV = [
  { t: T.thousand, type: "ding" }, { t: T.navy, type: "pop" }, { t: T.across, type: "whoosh" }, { t: T.chola, type: "thump" }, { t: T.rich, type: "click" },
  { t: T.china, type: "pop" }, { t: T.narrow, type: "whoosh" }, { t: T.gate, type: "thump" }, { t: T.srivijaya, type: "thump" }, { t: T.held, type: "clack" }, { t: T.taxed, type: "click" },
  { t: T.year, type: "thump" }, { t: T.ships, type: "pop" }, { t: T.crossed, type: "whoosh" }, { t: T.struck, type: "crash" }, { t: T.ports, type: "crash" }, { t: T.kadaram, type: "crash" },
  { t: T.raid, type: "thump" }, { t: T.far, type: "ding" },
];
window.READY = true;
