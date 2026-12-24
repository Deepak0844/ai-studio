import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The Cutaway guide is what every drawing run reads as ref/style/STYLE.md: it must agree with the storyboard and the
// measured framing check, and carry the owner's taste, which the terminal gets from memory and the app does not.
const guide = readFileSync(path.resolve("engine-kit/anything-3d/GUIDE-cutaway.md"), "utf8");

describe("the Cutaway guide", () => {
  it("leaves the shots to the storyboard", () => {
    expect(guide).not.toContain("You have a free hand");
    expect(guide).toContain("The storyboard fixes the shots");
  });

  it("asks for the size the framing check measures", () => {
    expect(guide).not.toContain("60 to 90% of the width");
    expect(guide).toContain("45% of the width or 30% of the height");
  });

  it("holds the owner's taste", () => {
    const at = guide.indexOf("## What the owner wants");
    expect(at).toBeGreaterThan(0);
    const section = guide.slice(at, guide.indexOf("\n## ", at + 1));
    for (const said of ["sound off", "Indian", "3 painted metal blades", "real place", "never in place of motion", "No person in the background", "hangs from its wires"]) expect(section).toContain(said);
  });

  it("shows how to draw curved and living things with worked examples", () => {
    const at = guide.indexOf("## Drawing curved and living things");
    expect(at).toBeGreaterThan(0);
    const section = guide.slice(at, guide.indexOf("\n## ", at + 1) < 0 ? undefined : guide.indexOf("\n## ", at + 1));
    for (const said of ["fish", "jug", "peach", "hand", "ticket machine", "shape.loft", "wall:", "shape.layer", "pattern(", "cut:", "blob(", "device(", 'f.light("body")', "mats.xray"]) expect(section, said).toContain(said);
  });
});
