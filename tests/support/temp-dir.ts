import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PREFIX = "aist-";

/** One temp folder for the whole test run, removed when it ends: the tests' own folders held 16 GB of a full disk (2026-12-25). */
export default function setup() {
  const before = process.env.TMPDIR, outside = tmpdir();
  // A run that was killed never cleaned up; a day later nothing can still be using its folder.
  for (const n of readdirSync(outside)) if (n.startsWith(PREFIX) && Date.now() - statSync(path.join(outside, n)).mtimeMs > 86_400_000) rmSync(path.join(outside, n), { recursive: true, force: true });
  const dir = mkdtempSync(path.join(outside, PREFIX));
  process.env.TMPDIR = dir;
  return () => {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
    rmSync(dir, { recursive: true, force: true });
  };
}
