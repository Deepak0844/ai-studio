// Draws the three algorithm samples of tests/fixtures/algo, free: no AI, no voice, no app running. Each film is laid and its shots
// are written by the app's own code, then drawn in a browser on this machine.
//   npx tsx scripts/algo-sample.ts <out> [--stills] [name ...]
// Prints every SHOT and OBJECT fault the pages measure and the time for one picture. --stills: one picture per shot, no video.
// Needs: npm run mango:setup, ffmpeg.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { parseAlgo } from "@/server/mango/algo";
import { parseRun } from "@/server/mango/algo-run";
import { lay, layObjectPage, placesIndex } from "@/server/mango/anything-renderer";
import { objectTimes, objectViews } from "@/server/mango/object-draw";
import { draftShots, foundCameras, moving, withCamera } from "@/server/mango/shot-drafts";
import { startsAgain } from "@/server/mango/algo-board";
import { parseStoryboard, placeChoices, shotTimes } from "@/server/mango/storyboard";
import { parseLines, standInVoice } from "@/server/mango/voice";

const SAMPLES = path.resolve("tests/fixtures/algo"), KIT = path.resolve("engine-kit/anything-3d/starter-cutaway"), MODULES = path.resolve("engine-kit/mango/node_modules");
const FPS = 30, WORKERS = 4;
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary", ".jpg": "image/jpeg", ".png": "image/png" };
const args = process.argv.slice(2), stills = args.includes("--stills"), [out, ...asked] = args.filter((a) => a !== "--stills");
if (!out) throw new Error("Say where to put the samples: npx tsx scripts/algo-sample.ts <out>");
const root = path.resolve(out);

/** The films under <out> and the engine's three.js, on this machine only. */
async function serve(): Promise<{ url: string; close(): void }> {
  const server = http.createServer((req, res) => {
    const want = path.normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
    const base = want.startsWith("/node_modules/") ? path.dirname(MODULES) : root, file = path.join(base, want);
    try {
      if (!file.startsWith(base + path.sep)) throw new Error("outside");
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

async function open(browser: Browser, url: string, said: Set<string>, [width, height] = [1080, 1920]): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: width!, height: height! } });
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) said.add(m.text()); });
  page.on("pageerror", (e) => said.add(`PAGE ${e.message}`));
  await page.goto(url);
  await page.waitForFunction("window.READY === true", undefined, { timeout: 60_000 });
  return page;
}
const draw = async (page: Page, t: number, file?: string): Promise<Buffer> => {
  await page.evaluate((at) => (window as unknown as { render(t: number): void }).render(at), t);
  return page.screenshot({ type: "jpeg", quality: 92, ...(file && { path: file }) });
};
const psnr = (a: string, b: string): string => {
  const said = execFileSync("sh", ["-c", 'ffmpeg -hide_banner -i "$0" -i "$1" -lavfi psnr -f null - 2>&1', a, b]).toString();
  return /average:(\S+)/.exec(said)?.[1] ?? "?";
};

async function sample(name: string, browser: Browser, base: string): Promise<void> {
  const from = path.join(SAMPLES, name), film = path.join(root, name, "film"), pictures = path.join(root, name, "pictures");
  rmSync(path.join(root, name), { recursive: true, force: true });
  mkdirSync(pictures, { recursive: true });
  cpSync(from, film, { recursive: true });
  const read = (f: string) => readFileSync(path.join(film, f), "utf8"), board = parseStoryboard(read("STORYBOARD.json")), sheet = parseAlgo(read("ALGO.json")), run = parseRun(read("RUN.json"));
  if (!board || !sheet.ok || !run.ok) throw new Error(`${name}: its files do not read`);
  for (const o of board.objects) if (!readdirSync(from).includes("objects") || !readdirSync(path.join(from, "objects")).includes(`${o.name}.js`)) { mkdirSync(path.join(film, "objects"), { recursive: true }); cpSync(path.join(KIT, "objects", o.name, "object.js"), path.join(film, "objects", `${o.name}.js`)); }
  const lines = parseLines(read("lines.json")), voice = await standInVoice(lines, "en", film);

  // The object alone, as the app checks it before any shot.
  const places = await placesIndex();
  for (const spec of board.objects) {
    const dir = path.join(root, name, `object-${spec.name}`), views = objectViews(board, spec.name, places), said = new Set<string>();
    await layObjectPage(dir, film, Object.assign({}, spec, { views }));
    const page = await open(browser, `${base}/${name}/object-${spec.name}/index.html`, said, [720, 1280]);
    for (const t of objectTimes(spec, views)) await draw(page, t, path.join(pictures, `object-${t}.jpg`));
    await page.close();
    console.log(`${name}: ${spec.name}: ${said.size ? [...said].join("\n  ") : "no fault"}`);
  }

  // The shots as the app writes them; the page finds each camera once, and it is written down.
  const { files, todo } = draftShots(board, voice.durations, { sides: Object.fromEntries(placeChoices(places).map((p) => [p.name, p.sides])), algo: { algo: sheet.value, run: run.run } });
  for (const [rel, text] of Object.entries(files)) { const to = path.join(root, name, rel); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, text); }
  const starts = JSON.parse(/^const starts = (\{.*?\});/m.exec(files["film/index.html"]!)![1]!) as Record<string, number>;
  writeFileSync(path.join(film, "cues.json"), JSON.stringify(lines.map((l) => ({ t0: starts[l.id], t1: starts[l.id]! + voice.durations[l.id]!, text: l.text }))));
  await lay(film, 3, false, true);
  const url = `${base}/${name}/film/index.html`, first = new Set<string>(), page = await open(browser, url, first), dur = await page.evaluate("window.DUR") as number;
  const times = shotTimes(board.shots, starts, dur);
  for (const [i, t] of times.entries()) await draw(page, t, path.join(pictures, `still-${board.shots[i]!.id}.jpg`));
  await page.close();
  const { cameras, faults } = foundCameras([...first]);
  console.log(`${name}: ${Object.keys(cameras).length} cameras found; left to do by eye: ${todo.join("; ") || "nothing"}\n  ${faults.join("\n  ") || "stills: no fault"}`);
  for (const [id, camera] of Object.entries(cameras)) { const f = path.join(film, "shots", `${id}.js`), text = withCamera(readFileSync(f, "utf8"), camera); writeFileSync(f, moving(text) ?? text); }

  const said = new Set<string>(), one = await open(browser, url, said), at: number[] = [];
  for (const t of times) for (const again of [0, 1, 2]) { const t0 = Date.now(); await one.evaluate(`window.render(${t + again / 30}); (() => { const gl = document.querySelector("canvas").getContext("webgl2"); gl && gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); })()`); if (again) at.push(Date.now() - t0); }
  const mid = dur * 0.55, a = path.join(pictures, "same-a.png"), b = path.join(pictures, "same-b.png");
  for (const [before, file] of [[0, a], [dur * 0.95, b]] as const) { await draw(one, before); await one.evaluate(`window.render(${mid})`); await one.screenshot({ path: file }); }
  await one.close();
  // Where a way starts anew the thing is whole again: the app lets that cut be.
  for (const f of said) if (startsAgain(board.shots, /^SHOT (s\d+): at the cut/.exec(f)?.[1] ?? "")) said.delete(f);
  console.log(`${name}: ${dur.toFixed(1)} s; one picture takes about ${at.sort((x, y) => x - y)[Math.floor(at.length / 2)]} ms; the same moment drawn from two starts: ${psnr(a, b)} dB\n  ${[...said].join("\n  ") || "movement: no fault"}`);
  if (stills) return;

  const frames = path.join(root, name, "frames"), total = Math.floor(dur * FPS), t0 = Date.now();
  mkdirSync(frames);
  await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
    const p = await open(browser, url, new Set());
    for (let i = Math.floor((w * total) / WORKERS); i < Math.floor(((w + 1) * total) / WORKERS); i++) await draw(p, i / FPS, path.join(frames, `${String(i).padStart(5, "0")}.jpg`));
    await p.close();
  }));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frames, "%05d.jpg"), "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(root, `${name}.mp4`)]);
  rmSync(frames, { recursive: true });
  console.log(`${name}: ${total} pictures in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${path.join(root, `${name}.mp4`)}`);
}

async function main() {
  const names = asked.length ? asked : readdirSync(SAMPLES), web = await serve(), browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  try { for (const name of names) await sample(name, browser, web.url); } finally { await browser.close(); web.close(); }
  writeFileSync(path.join(root, "index.html"), `<!doctype html><meta charset="utf-8"><title>Algorithm samples</title><body style="margin:24px;display:flex;gap:24px;flex-wrap:wrap;font:16px system-ui">${names.map((n) => `<figure style="margin:0"><video src="${n}.mp4" controls loop width="360"></video><figcaption>${n}</figcaption></figure>`).join("")}`);
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.stack : e); process.exit(1); });
