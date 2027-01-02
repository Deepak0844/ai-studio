import { describe, expect, it } from "vitest";
import { KnownFailure } from "@/server/core/paid-call";
import type { FilmBrief } from "@/server/mango/prompts";
import { newFilmState, runFilm, type AiRequest, type FilmDeps, type FilmState } from "@/server/mango/steps";

// A new 2D film: script and storyboard (stop), voice, one picture a shot (stop), movement on the same drawing, render.
const brief: FilmBrief = { topic: "How a microwave heats food", size: "1080x1920", seconds: [60, 90], lang: "en", style: "whiteboard", checkPictures: true };
const ids = ["n01", "n02", "n03"];
const shot = (n: number, o: object = {}) => ({ id: `s0${n}`, lines: [`n0${n}`], kind: "scene", framing: ["wide", "medium", "close-up"][n % 3], where: "kitchen", shows: "an oven", start: "cold soup", action: "waves shake the water", end: "hot soup", why: "water turns", cast: [], headline: "", labels: [], learns: "water gets hot", ...o });
const board = (shots = [shot(1), shot(2), shot(3)]) => JSON.stringify({ form: "flat", topic: "microwave", cast: [], shots });
type Answer = Awaited<ReturnType<FilmDeps["ai"]>>;
const ok = (text?: string): Answer => ({ ok: true, usd: 0.1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.1 }, turns: 1, chatTokens: 1000, ...(text !== undefined && { text }) });
const fault = (line: string, wrong = "no steam") => JSON.stringify([{ line, wrong, show: "draw it" }]);

const nameOf = (r: AiRequest): string =>
  r.step !== "review" ? r.step : r.prompt.includes("LEFT is the one the owner approved") ? "kept-check" : r.prompt.includes("one finished picture per shot") ? "picture-check" : r.inputs["storyboard.json"] ? "board-check" : "script-check";

function world(o: { answers?: Partial<Record<string, (Answer | undefined)[]>>; files?: Record<string, string>; brief?: FilmBrief } = {}) {
  const runs: AiRequest[] = [], saved: FilmState[] = [];
  const files: Record<string, string> = { "film/FACTS.md": "- fact | sourced | https://x", "film/TREATMENT.md": "# T", "film/lines.json": JSON.stringify(ids.map((id) => ({ id, text: "Hi." }))), "film/ANSWER.json": '{"answer":"n03"}', "film/STORYBOARD.json": board(), ...o.files };
  const seen = { sheets: [] as (string[] | undefined)[], framed: [] as number[][], compared: [] as number[][], measured: [] as string[][] };
  let n = 0;
  const deps: FilmDeps = {
    async ai(r) {
      runs.push(structuredClone(r));
      const name = nameOf(r);
      if (name === "look") files["film/index.html"] = "<page>";
      return o.answers?.[name]?.shift() ?? ok(name.endsWith("check") ? "[]" : undefined);
    },
    readWork: async (rel) => files[rel] ?? null,
    voice: async () => ({ durations: { n01: 1, n02: 1, n03: 1 }, words: { n01: [], n02: [], n03: [] }, warnings: [], spentMicroUsd: 0 }),
    shotStills: async () => [0.9, 1.9, 2.9],
    stillsSheet: async (only) => { seen.sheets.push(only); return true; },
    measuredFaults: async () => (seen.measured.shift() ?? []).map((line) => ({ line, wrong: "no time", show: "fix" })),
    builtLook: async (times) => { seen.compared.push(times); return true; },
    frames: async (times) => { seen.framed.push(times); return times.map((t) => `t_${t}.jpg`); },
    render: async () => ({ finalPath: "final.mp4", failures: [] }),
    save: async (s) => { saved.push(structuredClone(s)); },
    now: () => saved.length * 1000,
    newId: () => `0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e${String(++n).padStart(2, "0")}`,
  };
  const s = newFilmState(o.brief ?? brief);
  const names = () => runs.map(nameOf);
  return { deps, runs, saved, files, seen, s, names };
}
const toPictures = async (w: ReturnType<typeof world>) => {
  await runFilm(w.deps, w.s);
  w.runs.length = 0;
  return runFilm(w.deps, w.s, { approve: true });
};

describe("a new 2D film's switch", () => {
  it("is on for a film started with pictures, never for an older one, a language version, 3D or stop-motion", () => {
    expect(newFilmState(brief)).toMatchObject({ flatBoard: true, reviewFrames: true });
    expect(newFilmState(brief)).not.toHaveProperty("storyboard");
    expect(newFilmState({ ...brief, checkPictures: undefined })).not.toHaveProperty("flatBoard");
    expect(newFilmState({ ...brief, source: { videoId: "x" } })).not.toHaveProperty("flatBoard");
    expect(newFilmState({ ...brief, style: "cutaway-3d" })).not.toHaveProperty("flatBoard");
    expect(newFilmState({ ...brief, style: "clay" })).not.toHaveProperty("flatBoard");
  });
  it("leaves an older 2D film exactly as it was: script, then the whole film", async () => {
    const w = world({ brief: { ...brief, checkPictures: undefined } });
    await runFilm(w.deps, w.s);
    await runFilm(w.deps, w.s, { approve: true });
    expect(w.names()).toEqual(["treatment", "build"]);
  });
});

describe("a 2D film from script to video", () => {
  it("gives the owner's note on the script to the storyboard, its check and its correction", async () => {
    const w = world({ answers: { "board-check": [ok("[]"), ok(fault("n02"))] } });
    await runFilm(w.deps, w.s);
    w.runs.length = 0;
    await runFilm(w.deps, w.s, { notes: "Show a water bottle." });
    const told = w.runs.filter((r) => r.step === "board" || r.inputs["storyboard.json"]);
    expect(told.map(nameOf)).toEqual(["board", "board-check", "board"]);
    for (const r of told) expect([r.inputs["notes.md"], r.prompt.includes("input/notes.md")]).toEqual(["Show a water bottle.", true]);
  });
  // As airbag film 7f7325a1 did in 3D: a correction that drops what a shot must have never stops the film.
  it("puts back what the storyboard's correction deleted from a shot and goes on", async () => {
    const w = world({ answers: { "board-check": [ok(fault("n02"))] } });
    const { shows, ...cut } = shot(2);
    const real = w.deps.ai;
    w.deps.ai = async (r) => {
      const said = await real(r);
      if (w.names().filter((n) => n === "board").length === 2) w.files["film/STORYBOARD.json"] = JSON.stringify({ form: "flat", topic: "microwave", cast: [], shots: [shot(1), cut, shot(3)] });
      return said;
    };
    w.deps.writeBoard = async (text) => { w.files["film/STORYBOARD.json"] = text; };
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(w.names()).toEqual(["treatment", "board", "board-check", "board"]);
    expect(JSON.parse(w.files["film/STORYBOARD.json"]!).shots[1].shows).toBe(shows);
  });
  it("runs in this order, with the owner asked twice", async () => {
    const w = world();
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(w.names()).toEqual(["treatment", "board", "board-check"]);
    expect(await runFilm(w.deps, w.s, { approve: true })).toEqual({ status: "waiting", gate: "look", files: ["t_0.9.jpg", "t_1.9.jpg", "t_2.9.jpg"] });
    expect(w.names().slice(3)).toEqual(["look", "picture-check"]);
    expect(await runFilm(w.deps, w.s, { approve: true })).toMatchObject({ status: "done" });
    expect(w.names().slice(5)).toEqual(["build", "kept-check"]);
    expect(w.seen.compared).toEqual([[0.9, 1.9, 2.9]]);
  });
  it("starts each step's own chat and tells it only its own step", async () => {
    const w = world();
    await runFilm(w.deps, w.s);
    await runFilm(w.deps, w.s, { approve: true });
    await runFilm(w.deps, w.s, { approve: true });
    const by = (name: string) => w.runs[w.names().indexOf(name)]!;
    expect(new Set(["treatment", "board", "look", "build"].map((n) => by(n).session.id)).size).toBe(4);
    expect(by("board").prompt).toContain("You are planning the pictures of one 2D film");
    expect(by("look").prompt).toContain("one finished picture for every shot");
    expect(by("build").prompt).toContain("on the same drawing");
    for (const n of ["board", "look", "build"]) expect(by(n).prompt).not.toContain("Cutaway");
    expect(by("picture-check").inputs["storyboard.json"]).toBe(board());
  });
  it("gives the storyboard check the script type's own file and rules", async () => {
    const w = world({ brief: { ...brief, shape: "story", theme: "kindness" }, files: { "film/lines.json": JSON.stringify(["n01", "n02", "n03", "n04"].map((id) => ({ id, text: "Pip hops on." }))), "film/STORY.json": '{"character":"Pip","problem":"rain","moral":"a kind act returns"}', "film/STORYBOARD.json": JSON.stringify({ form: "flat", cast: [{ name: "Pip", what: "a bird" }], shots: [shot(1), shot(2), shot(3), shot(4)] }) } });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting", gate: "treatment" });
    const check = w.runs[w.names().indexOf("board-check")]!;
    expect(Object.keys(check.inputs).sort()).toEqual(["brief.md", "facts.md", "lines.json", "story.json", "storyboard.json"]);
    expect(check.prompt).toContain("Nothing scary");
  });
});

describe("the storyboard's one check and one fix", () => {
  it("fixes what the check and the app found together, once, and shows the owner what changed", async () => {
    const w = world({ answers: { "board-check": [ok(fault("s02"))] }, files: { "film/STORYBOARD.json": board([shot(1, { action: "", end: "" }), shot(2), shot(3)]) } });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting" });
    expect(w.names()).toEqual(["treatment", "board", "board-check", "board"]);
    expect(w.runs[3]!.prompt).toContain("no steam");
    expect(w.runs[3]!.prompt).toContain("s01 does not say what changes");
    expect(w.s.boardOpen).toMatchObject([{ line: "s02", wrong: "no steam" }]);
  });
  it("stops when a line still has no shot after the fix; Run again fixes once more and never writes or checks it again", async () => {
    const w = world({ files: { "film/STORYBOARD.json": board([shot(1), shot(2)]) } });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "failed", message: expect.stringContaining("line n03 has no shot") });
    w.files["film/STORYBOARD.json"] = board();
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting" });
    expect(w.names()).toEqual([]);
  });
  it("stops on a check with no answer, and asks again only on Run again", async () => {
    const w = world({ answers: { "board-check": [{ ok: false, limit: false, message: "it broke", usd: 0.1 }] } });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "failed", message: expect.stringContaining("gave no answer") });
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting" });
    expect(w.names()).toEqual(["board-check"]);
  });
  it("is written again when the owner sends the script back", async () => {
    const w = world();
    await runFilm(w.deps, w.s);
    w.runs.length = 0;
    await runFilm(w.deps, w.s, { notes: "Make line 2 shorter." });
    expect(w.names()).toEqual(["treatment", "board", "board-check"]);
  });
});

describe("the pictures' one look and one fix", () => {
  it("draws the faults again once, looks once more, and tells the owner what was drawn again", async () => {
    const w = world({ answers: { "picture-check": [ok(fault("s02"))] } });
    await toPictures(w);
    expect(w.names()).toEqual(["look", "picture-check", "look", "picture-check"]);
    expect(w.runs[2]!.prompt).toContain("s02: no steam");
    expect(w.seen.sheets).toEqual([undefined, ["s02"]]);
    expect(w.s.review).toMatchObject({ stage: "done", picture: "found", open: [], redrawn: [{ line: "s02" }] });
  });
  it("sends a time the app measured as wrong into the same fix", async () => {
    const w = world();
    w.seen.measured = [["s03"]];
    await toPictures(w);
    expect(w.names()).toEqual(["look", "picture-check", "look", "picture-check"]);
    expect(w.runs[2]!.prompt).toContain("s03: no time");
  });
  it("changes only what a note asks for: the pictures are looked at again, and what is seen is told, not drawn over", async () => {
    const w = world();
    await toPictures(w);
    w.runs.length = 0;
    const again = world({ answers: { "picture-check": [ok(fault("s01", "too small"))] } });
    Object.assign(again.s, structuredClone(w.s));
    again.files["film/index.html"] = "<page>";
    expect(await runFilm(again.deps, again.s, { notes: "Make the soup red." })).toMatchObject({ status: "waiting", gate: "look" });
    expect(again.names()).toEqual(["look", "picture-check"]);
    expect(again.runs[0]!.prompt).toContain("Change only what the note asks for");
    expect(again.runs[0]!.inputs["notes.md"]).toBe("Make the soup red.");
    expect(again.s.review).toMatchObject({ stage: "done", open: [{ line: "s01", wrong: "too small" }] });
    expect(again.s.review).not.toHaveProperty("redrawn");
    expect(again.s.chat).toMatchObject([{ gate: "look", note: "Make the soup red." }]);
  });
  it("does not buy the drawing again when only the last frames failed", async () => {
    const w = world();
    const frames = w.deps.frames;
    w.deps.frames = async () => { throw new KnownFailure("the helper is away"); };
    expect(await toPictures(w)).toEqual({ status: "failed", message: "the helper is away" });
    w.deps.frames = frames;
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.names()).toEqual([]);
  });
  it("draws again on Run again when the page itself could never be drawn", async () => {
    const w = world();
    w.deps.stillsSheet = async () => false;
    w.deps.shotStills = async () => { throw new KnownFailure("the page has no length"); };
    expect(await toPictures(w)).toMatchObject({ status: "failed" });
    w.deps.shotStills = async () => [1, 2, 3];
    w.runs.length = 0;
    await runFilm(w.deps, w.s);
    expect(w.names()).toEqual(["look"]);
  });
});

describe("the movement", () => {
  it("is held to the approved pictures with one fix, and what is still lost is told to the owner", async () => {
    const lost = '[{"line":"t1.9","wrong":"the oven is gone","show":"bring it back"}]';
    const w = world({ answers: { "kept-check": [ok(lost), ok(lost)] } });
    await toPictures(w);
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s, { approve: true })).toMatchObject({ status: "done" });
    expect(w.names()).toEqual(["build", "kept-check", "build", "kept-check"]);
    expect(w.s.lookDrift?.[0]).toContain("the oven is gone");
  });
  it("is not bought again when the app stops after it", async () => {
    const w = world();
    await toPictures(w);
    const { builtLook } = w.deps;
    w.deps.builtLook = async () => { throw new Error("worker stopped"); };
    await expect(runFilm(w.deps, w.s, { approve: true })).rejects.toThrow("worker stopped");
    w.deps.builtLook = builtLook;
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "done" });
    expect(w.names()).toEqual(["kept-check"]);
  });
});
