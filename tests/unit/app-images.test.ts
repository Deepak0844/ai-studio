import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Next's image resizer fetches the picture from this app again, without the owner's session cookie, so the login proxy
// answers with the sign-in page and the resizer gives 400 (the New film page's style pictures, 2026-12-24). Every picture
// here is behind the login, so each <Image> loads its file as it is.
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []));

describe("pictures behind the login", () => {
  it("every next/image <Image> is unoptimized", () => {
    const resized = files("src").flatMap((f) => {
      const src = readFileSync(f, "utf8");
      if (!src.includes('from "next/image"')) return [];
      return [...src.matchAll(/<Image\b[^>]*>/g)].filter((m) => !/\bunoptimized\b/.test(m[0])).map((m) => `${f}: ${m[0].slice(0, 60)}`);
    });
    expect(resized).toEqual([]);
  });
});
