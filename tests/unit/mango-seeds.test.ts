import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lookDir, seedsFor } from "@/server/mango/seeds";

let scratch: string;
beforeEach(() => { scratch = mkdtempSync(path.join(tmpdir(), "mango-seed-")); });
afterEach(() => rmSync(scratch, { recursive: true, force: true }));

describe("where a flat look's folder is", () => {
  it("finds the two studio looks in their own folder and every other look in the pinned kit", () => {
    expect(lookDir("history-map")).toBe(path.resolve("engine-kit/studio-looks/history-map"));
    expect(lookDir("code-data")).toBe(path.resolve("engine-kit/studio-looks/code-data"));
    expect(lookDir("chalkboard")).toBe(path.resolve("engine-kit/mango/styles/chalkboard"));
  });
  it("gives the drawing run the studio look's whole folder as ref/style", async () => {
    const s = await seedsFor("film", scratch, "code-data");
    expect(s.refDirs).toContainEqual({ from: path.resolve("engine-kit/studio-looks/code-data"), to: "style" });
  });
  it("gives the other runs the studio look's own STYLE.md", async () => {
    const s = await seedsFor("treatment", scratch, "history-map");
    const style = s.refDirs!.find((d) => d.to === "style")!.from;
    expect(readFileSync(path.join(style, "STYLE.md"), "utf8")).toBe(readFileSync("engine-kit/studio-looks/history-map/STYLE.md", "utf8"));
  });
});
