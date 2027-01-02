import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activeLessonRules, addLesson, deleteLesson, formatLessons, MAX_LESSONS, parseLessonRules, parseMeasuredFaults, scriptLessonPrompt, objectPageFault, placePageFault, setLessonActive } from "@/server/mango/lessons";

let root: string;
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), "lessons-")); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the lesson taken from a note on a script", () => {
  it("asks for writing rules for any topic, and names the ones already known", () => {
    const p = scriptLessonPrompt("Line 8 is unclear", '[{"id":"n08","text":"So you add a sheet."}]', ["Known rule."]);
    for (const need of ["Line 8 is unclear", "So you add a sheet.", "- Known rule.", "any other topic", "Answer with JSON only"]) expect(p).toContain(need);
    expect(scriptLessonPrompt("n", "[]", [])).not.toContain("Already known");
  });
});

describe("lessons store", () => {
  it("adds, deduplicates, pauses, resumes, and deletes generic rules", async () => {
    expect(await activeLessonRules(root, "cutaway-3d")).toEqual([]);
    const a = await addLesson(root, "cutaway-3d", { rule: "Use dense parallel runs for coils.", source: "send_back" });
    expect(a).toHaveLength(1);
    const dup = await addLesson(root, "cutaway-3d", { rule: "use dense parallel runs for coils", source: "fault" });
    expect(dup).toHaveLength(1);
    expect(dup[0]!.seenCount).toBe(2);

    const id = dup[0]!.id;
    await setLessonActive(root, "cutaway-3d", id, false);
    expect(await activeLessonRules(root, "cutaway-3d")).toEqual([]);
    await setLessonActive(root, "cutaway-3d", id, true);
    expect(await activeLessonRules(root, "cutaway-3d")).toEqual(["Use dense parallel runs for coils."]);
    await deleteLesson(root, "cutaway-3d", id);
    expect(await activeLessonRules(root, "cutaway-3d")).toEqual([]);
  });

  it("caps stored rules at MAX_LESSONS", async () => {
    for (let i = 0; i < MAX_LESSONS + 5; i++) {
      await addLesson(root, "cutaway-3d", { rule: `Generic engineering rule number ${i + 1}`, source: "owner" });
    }
    expect((await activeLessonRules(root, "cutaway-3d")).length).toBe(MAX_LESSONS);
  });

  it("ignores symlinked lessons files", async () => {
    const target = path.join(root, "secret.json");
    writeFileSync(target, '[{"id":"x","rule":"bad secret","source":"owner","seenCount":1,"active":true,"createdAt":"2026-01-01"}]');
    const dir = path.join(root, "lessons");
    mkdirSync(dir, { recursive: true });
    symlinkSync(target, path.join(dir, "cutaway-3d.json"));
    expect(await activeLessonRules(root, "cutaway-3d")).toEqual([]);
  });
});

describe("lesson formatting and parsing", () => {
  it("formats active lessons cleanly or empty string when none", () => {
    expect(formatLessons([])).toBe("");
    expect(formatLessons(["Keep arrows sleek"])).toContain("- Keep arrows sleek");
  });

  it("parses at most two lesson rules from model JSON output", () => {
    expect(parseLessonRules('Here you go: ["Keep coils dense", "Use real-world colours", "Ignored third"]')).toEqual(["Keep coils dense", "Use real-world colours"]);
    expect(parseLessonRules("no json")).toEqual([]);
    // Eight of nine send-backs lost both rules because one was over 240 characters.
    expect(parseLessonRules(JSON.stringify(["a".repeat(336), "b".repeat(286)]))).toHaveLength(2);
    expect(parseLessonRules(JSON.stringify(["a".repeat(900), "Keep coils dense"]))).toEqual(["Keep coils dense"]);
  });

  it("parses SHOT and MOTION measured fault lines from review/lines.txt", () => {
    const out = parseMeasuredFaults('1 s01\n2 s02\nSHOT s01: "LV output" overlaps "Volts"\nMOTION s02: only 0.2% changed');
    expect(out.map((f) => [f.line, f.wrong])).toEqual([
      ["s01", '"LV output" overlaps "Volts"'],
      ["s02", "only 0.2% changed"],
    ]);
  });

});

describe("a place page that cannot load", () => {
  const failed = (lines: string) => `The pictures could not be drawn (exit 1). Last lines: ${lines}`;
  it("is a fault in the place's own code, sent to the place fix", () => {
    const said = placePageFault("chest", failed("[page] 404 http://127.0.0.1:4/@film/app/app/shape.js | the page needs /@film/app/app/shape.js (a script) but the server answered 404 | [pageerror] Failed to fetch dynamically imported module: http://127.0.0.1:4/@film/app/places/ready-chest.js"));
    expect(said).toContain("the page could not load, so nothing was drawn");
    expect(said).toContain("[page] 404 http://127.0.0.1:4/@film/app/app/shape.js");
    expect(said).toContain("film/places/chest.js runs as app/places/ready-chest.js, beside ready-kit.js: the kit's own files are one folder up (../shape.js)");
    expect(placePageFault("chest", failed("[pageerror] TypeError: t.box is not a function"))).toContain("TypeError: t.box is not a function");
  });
  it("leaves a failure outside the page (the browser, the machine) to the free run again", () => {
    expect(placePageFault("chest", failed("Target page, context or browser has been closed"))).toBeNull();
    expect(placePageFault("chest", "spawn chromium ENOENT")).toBeNull();
  });
});

describe("an object page that cannot load", () => {
  it("is a fault in the object's own code, sent to the object fix; a failure outside the page is not", () => {
    const said = objectPageFault("germ", "The pictures could not be drawn (exit 1). Last lines: [pageerror] ReferenceError: R is not defined");
    expect(said).toContain("the page could not load, so nothing was drawn ([pageerror] ReferenceError: R is not defined): fix film/objects/germ.js so it loads");
    expect(objectPageFault("germ", "The pictures could not be drawn (exit 1). Last lines: Target page, context or browser has been closed")).toBeNull();
  });
});
