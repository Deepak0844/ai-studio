// Puts a Reel's files in the owner's private Cloudflare R2 bucket and hands out short-lived signed links, so Instagram
// downloads from Cloudflare and not from this computer. close() deletes the files; a bucket lifecycle rule covers a crash.
// Error messages are fixed text: a signed address or key must never reach a post's reason or a log.
import { createHash, createHmac } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import type { R2Creds } from "@/server/core/r2";
import { defaultMetaHttp, type MetaHttp } from "@/server/net/meta-http";
import { randomToken } from "@/server/core/youtube-oauth";
import type { PublicFiles } from "./tunnel";

export type { R2Creds };

/** How long Instagram may use a download link. */
const LINK_SEC = 2 * 3600;
const UPLOAD_TIMEOUT_MS = 15 * 60_000;
const UPLOAD_TRIES = 3;

const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** AWS Signature V4, query-string form, signing the host header only. */
export function presign(o: { method: string; url: URL; accessKeyId: string; secretAccessKey: string; region: string; expiresSec: number }, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = stamp.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const query = (
    [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${o.accessKeyId}/${scope}`],
      ["X-Amz-Date", stamp],
      ["X-Amz-Expires", String(o.expiresSec)],
      ["X-Amz-SignedHeaders", "host"],
    ] as const
  )
    .map(([k, v]) => `${k}=${enc(v)}`)
    .join("&");
  const request = [o.method, o.url.pathname, query, `host:${o.url.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, createHash("sha256").update(request).digest("hex")].join("\n");
  const key = [day, o.region, "s3", "aws4_request"].reduce<string | Buffer>(hmac, `AWS4${o.secretAccessKey}`);
  return `${o.url.origin}${o.url.pathname}?${query}&X-Amz-Signature=${hmac(key, toSign).toString("hex")}`;
}

const signed = (c: R2Creds, method: string, key: string, expiresSec: number) =>
  presign({ method, url: new URL(`https://${c.accountId}.r2.cloudflarestorage.com/${c.bucket}/${key}`), accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, region: "auto", expiresSec });

/** One request. Returns the HTTP status, or null when there was no answer. */
async function call(http: MetaHttp, url: string, init: RequestInit, timeoutMs: number): Promise<number | null> {
  try {
    const res = await http(url, init, { timeoutMs });
    await res.body?.cancel().catch(() => undefined);
    return res.status;
  } catch {
    return null;
  }
}
const ok = (status: number | null) => status !== null && status >= 200 && status < 300;
const remove = (c: R2Creds, http: MetaHttp, key: string) => call(http, signed(c, "DELETE", key, 300), { method: "DELETE" }, 15_000);

async function upload(c: R2Creds, http: MetaHttp, key: string, file: { path: string; contentType: string }, retryWaitMs: number): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const body = createReadStream(file.path);
    const status = await call(
      http,
      signed(c, "PUT", key, UPLOAD_TIMEOUT_MS / 1000),
      { method: "PUT", headers: { "content-type": file.contentType, "content-length": String(statSync(file.path).size) }, body: body as unknown as BodyInit, duplex: "half" } as RequestInit,
      UPLOAD_TIMEOUT_MS,
    );
    body.destroy();
    if (ok(status)) return;
    // A refusal (bad key, no such bucket) will not change on a second try. Writing the same key again is safe otherwise.
    const refused = status !== null && status < 500 && status !== 408 && status !== 429;
    if (refused || attempt >= UPLOAD_TRIES) throw new Error(status === null ? "Could not reach Cloudflare R2" : `Cloudflare R2 refused the upload (HTTP ${status})`);
    await new Promise((r) => setTimeout(r, retryWaitMs));
  }
}

export async function openR2Files(c: R2Creds, files: { path: string; contentType: string }[], opts: { http?: MetaHttp; retryWaitMs?: number } = {}): Promise<PublicFiles> {
  const http = opts.http ?? defaultMetaHttp;
  const prefix = `instagram-posting/${randomToken()}`;
  const keys = files.map((_, i) => `${prefix}/${i}`);
  const close = async () => void (await Promise.all(keys.map((k) => remove(c, http, k))));
  try {
    for (const [i, f] of files.entries()) await upload(c, http, keys[i]!, f, opts.retryWaitMs ?? 5_000);
  } catch (e) {
    await close();
    throw e;
  }
  return { urls: keys.map((k) => signed(c, "GET", k, LINK_SEC)), close };
}

/** Proves the saved details can do what posting needs: write, read and delete. Returns a message for the owner, or null. */
export async function checkR2(c: R2Creds, http: MetaHttp = defaultMetaHttp): Promise<string | null> {
  const key = `instagram-posting/connection-check-${randomToken()}`;
  const steps = [
    ["add a file to", "PUT", { method: "PUT", body: "ok" }],
    ["read from", "GET", { method: "GET" }],
    ["delete from", "DELETE", { method: "DELETE" }],
  ] as const;
  for (const [what, method, init] of steps) {
    const status = await call(http, signed(c, method, key, 300), init, 15_000);
    if (ok(status)) continue;
    if (method === "GET") await remove(c, http, key);
    if (status === null) return "Could not reach Cloudflare R2. Check the account ID and your internet connection.";
    return `Could not ${what} the bucket (HTTP ${status}). Check the bucket name, and that the token has Object Read & Write on it.`;
  }
  return null;
}
