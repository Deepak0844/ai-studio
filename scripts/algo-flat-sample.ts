// Draws the three algorithm samples of tests/fixtures/algo as app-drawn 2D films, free: no AI, no app running.
//   npx tsx scripts/algo-flat-sample.ts <out> [--stills] [name ...]
// --stills: the test pictures only. The voice is this Mac's `say`. Needs: npm run mango:setup, ffmpeg.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { chromium } from "playwright-core";
import { flatTimes } from "@/server/mango/algo-flat";
import { layFlat, readFlat } from "@/server/mango/algo-flat-lay";
import { spokenCaptions } from "@/server/mango/spoken-captions";
import { parseLines } from "@/server/mango/voice";

const SAMPLES = path.resolve("tests/fixtures/algo"), FPS = 30;
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
const args = process.argv.slice(2), stills = args.includes("--stills"), [out, ...asked] = args.filter((a) => a !== "--stills");
if (!out) throw new Error("Say where to put the samples: npx tsx scripts/algo-flat-sample.ts <out>");
const root = path.resolve(out);
const seconds = (file: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());

async function main() {
  const server = http.createServer((req, res) => {
    const file = path.join(root, path.normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)));
    try {
      if (!file.startsWith(root + path.sep)) throw new Error("outside");
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, browser = await chromium.launch();
  try {
    for (const name of asked.length ? asked : readdirSync(SAMPLES)) {
      const film = path.join(root, name, "film"), voice = path.join(film, "voice"), pictures = path.join(root, name, "pictures");
      rmSync(path.join(root, name), { recursive: true, force: true });
      cpSync(path.join(SAMPLES, name), film, { recursive: true });
      mkdirSync(voice, { recursive: true });
      mkdirSync(pictures);
      const lines = parseLines(readFileSync(path.join(film, "lines.json"), "utf8")), durations: Record<string, number> = {};
      for (const l of lines) {
        const wav = path.join(voice, `${l.id}.wav`);
        execFileSync("say", ["-v", "Aman", "-o", wav, "--data-format=LEI16@24000", l.say ?? l.text]);
        durations[l.id] = seconds(wav);
      }
      writeFileSync(path.join(voice, "dur.json"), JSON.stringify(durations));
      writeFileSync(path.join(voice, "words.json"), JSON.stringify(Object.fromEntries(lines.map((l) => [l.id, []]))));
      await layFlat(film);
      const data = await readFlat(film), starts = Object.fromEntries(data.shots.map((s) => [s.line, s.t0]));
      const spoken = await spokenCaptions(film, data.dur, starts, "the page", 1, true);
      writeFileSync(path.join(film, "cues.json"), JSON.stringify(spoken.cues));

      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } }), said = new Set<string>();
      page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) said.add(m.text()); });
      page.on("pageerror", (e) => said.add(e.message));
      await page.goto(`${base}/${name}/film/index.html`);
      await page.waitForFunction("window.READY === true", undefined, { timeout: 30_000 });
      const draw = async (t: number, file: string) => { await page.evaluate(`window.render(${t})`); await page.screenshot({ type: "jpeg", quality: 92, path: file }); };
      for (const [i, t] of flatTimes(data).entries()) await draw(t, path.join(pictures, `${String(i).padStart(2, "0")}.jpg`));
      if (!stills) {
        const frames = path.join(root, name, "frames"), total = Math.floor(data.dur * FPS);
        mkdirSync(frames);
        for (let i = 0; i < total; i++) await draw(i / FPS, path.join(frames, `${String(i).padStart(5, "0")}.jpg`));
        const mix = data.shots.map((s, i) => `[${i + 1}]adelay=${Math.round(s.t0 * 1000)}:all=1[a${i}]`).join(";");
        execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frames, "%05d.jpg"), ...data.shots.flatMap((s) => ["-i", path.join(voice, `${s.line}.wav`)]),
          "-filter_complex", `${mix};${data.shots.map((_, i) => `[a${i}]`).join("")}amix=inputs=${data.shots.length}:normalize=0[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-t", String(data.dur), path.join(root, `${name}.mp4`)]);
        rmSync(frames, { recursive: true });
      }
      await page.close();
      console.log(`${name}: ${data.dur.toFixed(1)} s; ${[...said].join("; ") || "no page fault"}`);
    }
  } finally { await browser.close(); server.close(); }
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.stack : e); process.exit(1); });
