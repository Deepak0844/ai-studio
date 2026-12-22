import { mkdir, mkdtemp, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isOpen3d, isReal3d, versionOk } from "@/server/core/film-form";
import { anythingRenderer, lay } from "@/server/mango/anything-renderer";
import { builtHere } from "@/server/mango/credits";
import { PROMPTS } from "@/server/mango/prompts";
import { seedsFor } from "@/server/mango/seeds";
import { newFilmState } from "@/server/mango/steps";

/** A binary glTF holding only its JSON part. */
const glb = async (json: object): Promise<string> => {
  const body = Buffer.from(JSON.stringify(json));
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + body.length, 8);
  head.writeUInt32LE(body.length, 12);
  head.write("JSON", 16, "latin1");
  const file = path.join(await mkdtemp(path.join(tmpdir(), "real-")), "a.glb");
  await writeFile(file, Buffer.concat([head, body]));
  return file;
};

describe("realistic-3d", () => {
  it("is a free-form 3D look on the current kit", () => {
    expect([isOpen3d("realistic-3d"), isReal3d("realistic-3d"), isReal3d("anything-3d"), versionOk("realistic-3d")]).toEqual([true, true, false, true]);
    expect(newFilmState({ topic: "lifts", size: "1080x1920", seconds: [30, 60], lang: "en", style: "realistic-3d" }).kit).toBe(3);
  });

  it("gives the AI its own guide and demo", async () => {
    const scratch = await mkdtemp(path.join(tmpdir(), "seed-"));
    await seedsFor("film", scratch, "realistic-3d", undefined, 3);
    const guide = await readFile(path.join(scratch, "style", "STYLE.md"), "utf8");
    expect(guide).toContain("# Realistic 3D");
    expect(guide).toContain("the way the real one is made");
    expect(guide).toContain("## The frame");
    for (const part of ["world.js", "look.js", "Every film looks different", "True sizes", "plate()", "changes with the story", "3D or a flat card", "Understood with the sound off", "card.js"]) expect(guide).toContain(part);
    expect(guide).not.toMatch(/No floor|plank|mend\(\)/); // the demo has no mend(): finish() mends
    const demo = await readFile(path.join(scratch, "style", "demo", "index.html"), "utf8");
    for (const part of ["headline(", "./app/world.js", "makeWorld(", "flight(", "plate(", "makeCard("]) expect(demo).toContain(part);
    expect(demo).not.toContain("planks(");
    expect(await readdir(path.join(scratch, "style"))).toEqual(expect.arrayContaining(["STYLE.md", "demo"]));
  });

  it("puts the room photo beside the page of a realistic film", async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), "lay-")));
    const id = "00000000-0000-0000-0000-000000000001";
    const film = path.join(root, "videos", id, "mango");
    await mkdir(film, { recursive: true });
    let laid: string[] = [];
    const inner = { run: async () => { laid = await readdir(path.join(film, "app")); throw new Error("stop here"); }, finish: async () => { throw new Error("unused"); } };
    await expect(anythingRenderer({ root, helper: null, runner: {} as never, inner, kitVersion: 3, real: true }).run({} as never, { videoId: id, size: "1080x1920", job: { kind: "events" } })).rejects.toThrow("stop here");
    expect(laid).toEqual(expect.arrayContaining(["room.hdr", "look.js", "world.js", "flight.js", "card.js"]));
    expect(await readFile(path.join(film, "app", "captions.js"), "utf8")).toContain("bottom:13%");
  });

  it("seeds a Cutaway 3D film with its own guide and starter", async () => {
    const scratch = await mkdtemp(path.join(tmpdir(), "seed-"));
    await seedsFor("film", scratch, "cutaway-3d", undefined, 3);
    expect(await readFile(path.join(scratch, "style", "STYLE.md"), "utf8")).toContain("# Cutaway 3D");
    expect(await readFile(path.join(scratch, "style", "demo", "index.html"), "utf8")).toContain("./app/kit.js");
    expect(await readFile(path.join(scratch, "style", "demo", "index.html"), "utf8")).toContain("stage(f, ");
    expect(await readFile(path.join(scratch, "style", "STYLE.md"), "utf8")).toContain("headline()");
  });

  // A film failed at its test pictures (2026-12-20): the guide sends the AI to ./app/kit.js, which only the drawing copy had.
  it("lets the AI read the files its page imports from ./app/", async () => {
    for (const [style, files] of [["cutaway-3d", ["kit.js", "layout.js", "hero.js", "captions.js"]], ["realistic-3d", ["people.js", "world.js", "look.js", "card.js"]]] as const) {
      const scratch = await mkdtemp(path.join(tmpdir(), "seed-"));
      await seedsFor("film", scratch, style, undefined, 3);
      const app = await readdir(path.join(scratch, "style", "demo", "app"));
      expect(app).toEqual(expect.arrayContaining([...files]));
      expect(app.filter((f) => !f.endsWith(".js") && f !== "parts" && f !== "places")).toEqual([]); // no models or photos in what the AI reads
      expect(PROMPTS.look(style, undefined, 3)).toContain("ref/style/demo/app/");
    }
  });

  it("lays the reading copy without ever copying the models or the photo", async () => {
    for (const real of [false, true]) {
      const dir = await mkdtemp(path.join(tmpdir(), "read-"));
      await lay(dir, 3, real, !real, true);
      const app = await readdir(path.join(dir, "app"));
      expect(app.length).toBeGreaterThan(0);
      expect(app.filter((f) => !f.endsWith(".js") && f !== "parts" && f !== "places")).toEqual([]);
    }
  });

  it("lays the cutaway kit beside the page", async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), "lay-")));
    const id = "00000000-0000-0000-0000-000000000002";
    const film = path.join(root, "videos", id, "mango");
    await mkdir(film, { recursive: true });
    let laid: string[] = [];
    const inner = { run: async () => { laid = await readdir(path.join(film, "app")); throw new Error("stop here"); }, finish: async () => { throw new Error("unused"); } };
    await expect(anythingRenderer({ root, helper: null, runner: {} as never, inner, kitVersion: 3, cutaway: true }).run({} as never, { videoId: id, size: "1080x1920", job: { kind: "events" } })).rejects.toThrow("stop here");
    expect(laid).toEqual(expect.arrayContaining(["kit.js", "layout.js", "hero.js", "limb.js", "captions.js"]));
    expect(laid).not.toContain("people.js");
    expect(await readFile(path.join(film, "app", "captions.js"), "utf8")).toBe(await readFile("engine-kit/anything-3d/starter-real/captions.js", "utf8"));
  });

  it("speaks of the lifelike people, not the cartoon kit", () => {
    const all = [PROMPTS.here("realistic-3d", 3), PROMPTS.look("realistic-3d", undefined, 3), PROMPTS.build(false, "realistic-3d", undefined, 3), PROMPTS.build(true, "realistic-3d", undefined, 3)].join("\n");
    expect(all).toContain("./app/people.js");
    expect(all).toContain("build yourself with Sculta");
    expect(all).toContain("could pass for a photograph");
    expect(all).toContain("yourself with Sculta in your box");
    expect(all).not.toContain("call find_model and use the closest model");
    expect(all).not.toMatch(/hero\.js|the hero only|stay cartoon|People stay small|box_get refuses one/);
    expect(PROMPTS.build(false, "anything-3d", undefined, 3)).toContain("./app/hero.js");
  });

  it("takes as its own only a picture-free Sculta model", async () => {
    expect(await builtHere(await glb({ asset: { generator: "sculta-core 0.4.7" } }))).toBe(true);
    expect(await builtHere(await glb({ asset: { generator: "Sketchfab" } }))).toBe(false);
    expect(await builtHere(await glb({ asset: { generator: "sculta-core" }, images: [{}] }))).toBe(false);
    expect(await builtHere(await glb({ asset: { generator: "sculta-core" }, buffers: [{ uri: "x.bin" }] }))).toBe(false);
  });

  it("has a cartoon sibling: the same Sculta models, its own guide and starter", async () => {
    expect([isOpen3d("cartoon-3d"), isReal3d("cartoon-3d")]).toEqual([true, true]);
    const scratch = await mkdtemp(path.join(tmpdir(), "seed-"));
    await seedsFor("film", scratch, "cartoon-3d", undefined, 3);
    expect(await readFile(path.join(scratch, "style", "STYLE.md"), "utf8")).toContain("# 3D Cartoon Explainer");
    expect(await readFile(path.join(scratch, "style", "demo", "index.html"), "utf8")).toContain("OutlineEffect");
    const all = [PROMPTS.here("cartoon-3d", 3), PROMPTS.look("cartoon-3d", undefined, 3), PROMPTS.build(false, "cartoon-3d", undefined, 3)].join("\n");
    expect(all).toContain("yourself with Sculta in your box");
    expect(all).toContain("reads as a clean cartoon");
    expect(all).not.toMatch(/photograph|lifelike/);
  });
});
