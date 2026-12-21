import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { webStreamFrom } from "@/server/storage/web-stream";

let dir: string;
let file: string;
const SIZE = 4 * 1024 * 1024;
const bytes = Buffer.from(Array.from({ length: SIZE }, (_, i) => i % 251));

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "web-stream-"));
  file = path.join(dir, "a.bin");
  writeFileSync(file, bytes);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function fileStream(start: number, end: number) {
  const fh = await open(file);
  return fh.createReadStream({ start, end, autoClose: true, highWaterMark: 16 * 1024 });
}

describe("webStreamFrom", () => {
  it("delivers exactly the requested byte range", async () => {
    const body = new Response(webStreamFrom(await fileStream(1000, 300_000)));
    expect(Buffer.from(await body.arrayBuffer()).equals(bytes.subarray(1000, 300_001))).toBe(true);
  });

  it("a client that goes away mid-download raises no uncaught error and frees the file", async () => {
    const uncaught: unknown[] = [];
    const onUncaught = (e: unknown) => uncaught.push(e);
    process.on("uncaughtException", onUncaught);
    try {
      for (let i = 0; i < 50; i++) {
        const src = await fileStream(0, SIZE - 1);
        const reader = webStreamFrom(src).getReader();
        await reader.read();
        if (i % 2) src.destroy(); // the route's abort handler
        await reader.cancel().catch(() => undefined);
        expect(src.destroyed).toBe(true);
      }
      await new Promise((r) => setTimeout(r, 100));
    } finally {
      process.off("uncaughtException", onUncaught);
    }
    expect(uncaught).toEqual([]);
  });

  it("a source destroyed mid-read ends the read with an error, not a crash", async () => {
    const uncaught: unknown[] = [];
    const onUncaught = (e: unknown) => uncaught.push(e);
    process.on("uncaughtException", onUncaught);
    try {
      const src = await fileStream(0, SIZE - 1);
      const reader = webStreamFrom(src).getReader();
      await reader.read();
      src.destroy();
      await expect((async () => { for (;;) if ((await reader.read()).done) return; })()).rejects.toBeTruthy();
      await new Promise((r) => setTimeout(r, 50));
    } finally {
      process.off("uncaughtException", onUncaught);
    }
    expect(uncaught).toEqual([]);
  });
});
