import { describe, expect, it } from "vitest";
import { missingFile } from "../../engine-kit/mango/core/render/missing-file.mjs";

// A film once failed because a helper in the film's top folder imported "../app/places.js": the old message told the AI
// to use absolute URLs and never said which file was wrong, so it never found the line to fix.
describe("the message for a file the page must have but is missing", () => {
  it("names the file whose import is wrong, and the folder its path counts from", () => {
    const said = missingFile({ path: "/app/places.js", type: "script", status: 404, from: "http://127.0.0.1:5000/wheelset.js" });
    expect(said).toContain("the page needs /app/places.js (a script) but the server answered 404.");
    expect(said).toContain("/wheelset.js asked for it");
    expect(said).toContain("counts from the folder of the file that holds it (/)");
    expect(said).not.toContain("absolute URL");
  });
  it("keeps the old advice when the page itself, or nothing known, asked for it", () => {
    for (const from of [null, "http://127.0.0.1:5000/film/index.html", "not a url"]) {
      const said = missingFile({ path: "/core/lib.js", type: "script", status: 404, from });
      expect(said).toContain("an absolute URL counts from the library root (like /core/lib.js, see core/README.md)");
      expect(said).not.toContain("asked for it");
    }
  });
  it("does not blame a file for asking for itself", () => {
    expect(missingFile({ path: "/film/a.js", type: "script", status: 404, from: "http://h/film/a.js" })).not.toContain("asked for it");
  });
});
