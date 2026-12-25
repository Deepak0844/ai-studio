import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export function parseDf(out: string): { totalBytes: number; freeBytes: number } {
  const m = /\s(\d+)\s+\d+\s+(\d+)\s+\d+%/.exec(out);
  if (!m) throw new Error("the free disk space could not be read");
  return { totalBytes: Number(m[1]) * 1024, freeBytes: Number(m[2]) * 1024 };
}

/** The size and free space of the disk a folder is on. Not Node's statfs: for a Mac folder shared into Docker it gives no usable
 *  block size, and 20 GB free read as 5,183 GB (2026-12-25, when a full disk stopped the database without a warning). */
export async function diskSpace(dir: string): Promise<{ totalBytes: number; freeBytes: number }> {
  return parseDf((await run("df", ["-Pk", dir], { timeout: 5_000 })).stdout);
}
