import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { validateR2 } from "@/server/core/r2";
import { checkR2, openR2Files, presign, type R2Creds } from "@/server/providers/instagram/r2";
import type { MetaHttp } from "@/server/net/meta-http";

const creds: R2Creds = { accountId: "a".repeat(32), bucket: "reels", accessKeyId: "b".repeat(32), secretAccessKey: "c".repeat(64) };
const dir = mkdtempSync(path.join(tmpdir(), "r2-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const video = path.join(dir, "final.mp4");
const cover = path.join(dir, "cover.jpg");
writeFileSync(video, "VIDEO");
writeFileSync(cover, "JPEG!!");
const files = [{ path: video, contentType: "video/mp4" }, { path: cover, contentType: "image/jpeg" }];

async function drain(body: unknown): Promise<string> {
  if (!body) return "";
  if (typeof body === "string") return body;
  const out: Buffer[] = [];
  for await (const c of body as AsyncIterable<Buffer>) out.push(Buffer.from(c));
  return Buffer.concat(out).toString();
}
function fake(answer: (method: string, n: number) => number | Error = () => 200) {
  const calls: { method: string; url: URL; body: string; length: string | null }[] = [];
  const http: MetaHttp = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url: new URL(url), body: await drain(init?.body), length: new Headers(init?.headers).get("content-length") });
    const a = answer(method, calls.length);
    if (a instanceof Error) throw a;
    return new Response(a === 204 ? null : "x", { status: a });
  };
  return { http, calls };
}
const opts = { retryWaitMs: 0 };

describe("presign", () => {
  it("matches AWS's published Signature V4 query-string example", () => {
    const url = presign(
      { method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"), accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", expiresSec: 86400 },
      new Date("2013-05-24T00:00:00Z"),
    );
    expect(new URL(url).searchParams.get("X-Amz-Signature")).toBe("aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });
});

describe("openR2Files", () => {
  it("uploads each file whole, hands out signed download links, and close() deletes them", async () => {
    const f = fake();
    const link = await openR2Files(creds, files, { ...opts, http: f.http });
    expect(f.calls.map((c) => [c.method, c.body, c.length])).toEqual([["PUT", "VIDEO", "5"], ["PUT", "JPEG!!", "6"]]);
    expect(link.urls).toHaveLength(2);
    const u = new URL(link.urls[0]!);
    expect(u.host).toBe(`${creds.accountId}.r2.cloudflarestorage.com`);
    expect(u.pathname).toMatch(/^\/reels\/instagram-posting\/[\w-]+\/0$/);
    expect(u.searchParams.get("X-Amz-Expires")).toBe("7200");
    expect(link.urls.join()).not.toContain(creds.secretAccessKey);
    await link.close();
    expect(f.calls.slice(2).map((c) => c.method)).toEqual(["DELETE", "DELETE"]);
  });
  it("retries a dropped connection and a 5xx, with the whole file again", async () => {
    const f = fake((_m, n) => (n === 1 ? new Error("reset") : n === 2 ? 503 : 200));
    await openR2Files(creds, files.slice(0, 1), { ...opts, http: f.http });
    expect(f.calls.map((c) => c.body)).toEqual(["VIDEO", "VIDEO", "VIDEO"]);
  });
  it("does not retry a refusal, and the error carries no key or signature", async () => {
    const f = fake(() => 403);
    const e = (await openR2Files(creds, files.slice(0, 1), { ...opts, http: f.http }).catch((x: Error) => x)) as Error;
    expect(e.message).toBe("Cloudflare R2 refused the upload (HTTP 403)");
    expect(f.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });
  it("gives a safe message when the network error names the signed address", async () => {
    const f = fake(() => new Error(`failed https://x/?X-Amz-Signature=abc ${creds.accessKeyId}`));
    const e = (await openR2Files(creds, files.slice(0, 1), { ...opts, http: f.http }).catch((x: Error) => x)) as Error;
    expect(e.message).toBe("Could not reach Cloudflare R2");
  });
  it("deletes what already went up when a later file fails", async () => {
    const f = fake((m, n) => (m === "PUT" && n > 1 ? 403 : 200));
    await expect(openR2Files(creds, files, { ...opts, http: f.http })).rejects.toThrow("403");
    expect(f.calls.filter((c) => c.method === "DELETE").map((c) => c.url.pathname.split("/").at(-1))).toContain("0");
  });
  it("close() never throws", async () => {
    const f = fake((m) => (m === "DELETE" ? new Error("offline") : 200));
    const link = await openR2Files(creds, files, { ...opts, http: f.http });
    await expect(link.close()).resolves.toBeUndefined();
  });
});

describe("checkR2", () => {
  it("writes, reads back and deletes a test object", async () => {
    const f = fake();
    expect(await checkR2(creds, f.http)).toBeNull();
    expect(f.calls.map((c) => c.method)).toEqual(["PUT", "GET", "DELETE"]);
  });
  it.each(["PUT", "GET", "DELETE"])("reports a token that cannot %s", async (bad) => {
    const f = fake((m) => (m === bad ? 403 : 200));
    expect(await checkR2(creds, f.http)).toContain("HTTP 403");
  });
});

describe("validateR2", () => {
  it("accepts trimmed values in Cloudflare's formats", () => {
    expect(validateR2({ ...creds, bucket: " reels " })).toEqual({ ok: true, value: creds });
  });
  it("names each bad field without echoing it", () => {
    const r = validateR2({ accountId: "nope-1", bucket: "No Spaces", accessKeyId: "nope-2", secretAccessKey: "nope-3" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["accessKeyId", "accountId", "bucket", "secretAccessKey"]);
    expect(JSON.stringify(r)).not.toMatch(/nope|No Spaces/);
  });
});
