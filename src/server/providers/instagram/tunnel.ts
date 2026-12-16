// A short-lived public link so Instagram can fetch a file from this computer (Instagram-login accounts, and covers).
// A local server on 127.0.0.1 serves ONLY the given files, each at a long random path; a Cloudflare quick tunnel
// (no account) makes it reachable. Everything closes on close(), on failure, or by itself after maxMs.
import { spawn as nodeSpawn } from "node:child_process";
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Readable } from "node:stream";
import { randomToken } from "@/server/core/youtube-oauth";
import { TUNNEL_MAX_MS } from "@/server/core/instagram-rules";

export interface TunnelProc { stdout: Readable | null; stderr: Readable | null; kill(): boolean; on(ev: "exit" | "error", fn: () => void): unknown }
export type SpawnFn = (cmd: string, args: string[]) => TunnelProc;
export interface PublicFiles { urls: string[]; close(): Promise<void> }

// The tunnel's own address (never cloudflared's api.trycloudflare.com), and the line that says Cloudflare can serve it.
const URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;
const READY_RE = /Registered tunnel connection/;
export const TUNNEL_FAILED = "Could not open the public link for Instagram";

type Opts = { spawn?: SpawnFn; maxMs?: number; urlTimeoutMs?: number; bin?: string; probe?: (url: string) => Promise<boolean>; dnsTimeoutMs?: number; tries?: number; pollMs?: number; settleMs?: number; retryWaitMs?: number };

/** Asks Cloudflare's public resolver directly (over HTTPS), so this computer's own cached "no such name" cannot hide a name Instagram can already see. */
async function resolvesPublicly(url: string): Promise<boolean> {
  const host = new URL(url).hostname;
  const r = await fetch(`https://1.1.1.1/dns-query?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5_000) });
  const j = (await r.json()) as { Status?: number; Answer?: { type: number }[] };
  return j.Status === 0 && (j.Answer ?? []).some((a) => a.type === 1);
}

/**
 * Opens the link, and only hands it out once its name resolves on public DNS: Instagram fetches the video the moment the
 * post is created, and a name that is "registered" but not yet public makes it fail with "Media upload has failed" (2207077).
 * A tunnel whose name never appears is closed and a fresh one is tried.
 */
export async function openPublicFile(files: { path: string; contentType: string }[], opts: Opts = {}): Promise<PublicFiles> {
  const tries = opts.tries ?? (opts.spawn ? 1 : 3);
  for (let i = 1; ; i++) {
    try {
      return await openOnce(files, opts);
    } catch (e) {
      if (i >= tries) throw e;
      // Cloudflare's free tunnels refuse (429) when asked too often: give it a pause before asking again.
      await new Promise((r) => setTimeout(r, opts.retryWaitMs ?? 20_000));
    }
  }
}

async function openOnce(files: { path: string; contentType: string }[], opts: Opts): Promise<PublicFiles> {
  const token = randomToken();
  const routes = new Map(files.map((f, i) => [`/${token}/${i}`, f]));
  const server = createServer((req, res) => {
    const f = routes.get((req.url ?? "").split("?")[0] ?? "");
    if (!f) return void res.writeHead(404).end();
    if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405).end();
    let size: number;
    try {
      size = statSync(f.path).size;
    } catch {
      return void res.writeHead(404).end();
    }
    // Instagram's downloader may fetch in byte ranges; a server that only sends the whole file can end in error 2207077.
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? "").trim());
    let start = 0;
    let end = size - 1;
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) return void res.writeHead(416, { "content-range": `bytes */${size}` }).end();
    }
    const partial = start !== 0 || end !== size - 1;
    res.writeHead(partial ? 206 : 200, {
      "content-type": f.contentType,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
      ...(partial ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
    });
    if (req.method === "HEAD") return void res.end();
    createReadStream(f.path, { start, end }).on("error", () => res.destroy()).pipe(res);
  });
  await new Promise<void>((ok, bad) => server.once("error", bad).listen(0, "127.0.0.1", ok));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const spawn: SpawnFn = opts.spawn ?? ((cmd, args) => nodeSpawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] }));
  let proc: TunnelProc | null = null;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;
  const close = async () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    try {
      proc?.kill();
    } catch {
      /* already gone */
    }
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  };

  try {
    proc = spawn(opts.bin ?? "cloudflared", ["tunnel", "--url", local, "--no-autoupdate"]);
    const p = proc;
    const base = await new Promise<string>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(TUNNEL_FAILED)), opts.urlTimeoutMs ?? 30_000);
      let url: string | null = null;
      let registered = false;
      // Hand out the address only once Cloudflare has registered the tunnel: before that, Instagram's fetch would fail.
      const look = (chunk: Buffer | string) => {
        const text = String(chunk);
        url ??= URL_RE.exec(text)?.[0] ?? null;
        registered ||= READY_RE.test(text);
        if (url && registered) {
          clearTimeout(t);
          ok(url);
        }
      };
      p.stdout?.on("data", look);
      p.stderr?.on("data", look);
      const fail = () => {
        clearTimeout(t);
        bad(new Error(TUNNEL_FAILED));
      };
      p.on("exit", fail);
      p.on("error", fail); // e.g. cloudflared is not installed
    });
    // "Registered" does not mean the public name exists yet (it can take a minute or more). Wait until public DNS has it.
    // Asked of 1.1.1.1 directly: this computer's resolver may cache an early "no such name". A name that never appears is a dead tunnel.
    const probe = opts.probe ?? (opts.spawn ? null : resolvesPublicly);
    if (probe) {
      const until = Date.now() + (opts.dnsTimeoutMs ?? 150_000);
      let seen = false;
      while (!(seen = await probe(`${base}/${token}/0`).catch(() => false)) && Date.now() < until) await new Promise((r) => setTimeout(r, opts.pollMs ?? 3_000));
      if (!seen) throw new Error(TUNNEL_FAILED);
      await new Promise((r) => setTimeout(r, opts.settleMs ?? 3_000)); // the edge needs a moment after the name appears
    }
    timer = setTimeout(() => void close(), opts.maxMs ?? TUNNEL_MAX_MS);
    timer.unref?.();
    return { urls: files.map((_, i) => `${base}/${token}/${i}`), close };
  } catch {
    await close();
    throw new Error(TUNNEL_FAILED);
  }
}
