import { describe, expect, it } from "vitest";
import type { FilmBrief } from "@/server/mango/prompts";
import type { Finding } from "@/server/mango/review";
import { BIG_CHAT_TOKENS, CHAT_WARM_MS, CUT_OFF_CHAT_TOKENS, newFilmState, runFilm, type AiRequest, type FilmDeps } from "@/server/mango/steps";

// The cheaper Cutaway film (2026-12-25): a drawing chat goes on while it is warm and small, a cut-off run is carried on, a
// picture round gets one AI look and one fix, and what follows is measured free.
const brief: FilmBrief = { topic: "How a wheel turns", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
const object = (name: string) => ({ name, what: "a ring", size: [1, 1, 0.1], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [] });
const shot = (id: string, line: string) => ({ id, line, type: "cutaway", place: "road", shows: "a wheel", startState: "wheel still", action: "wheel spins", endState: "wheel turned", moves: ["none"], causes: "it turns", parts: ["wheel", "axle"], headline: "", labels: [], learns: "wheels turn" });
type Out = Awaited<ReturnType<FilmDeps["ai"]>>;
const ok = (text?: string, chatTokens?: number): Out => ({ ok: true, usd: 0.1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.1 }, turns: 3, ...(text !== undefined && { text }), ...(chatTokens !== undefined && { chatTokens }) });
const cutOff = (chatTokens: number): Out => ({ ok: false, limit: false, message: "Stopped: this film reached about ₹534, over its ₹500 limit.", usd: 0.4, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.4 }, turns: 9, noSession: false, chatTokens });
const isLook = (r: AiRequest) => r.prompt.includes("one still picture per shot");

function make(o: { ai?: (r: AiRequest) => Out | undefined; stills?: () => Finding[]; motion?: () => Finding[]; object?: (name: string) => string[]; gap?: number } = {}) {
  const runs: AiRequest[] = [], sheets: string[] = [];
  let ids = 0, clock = 0, on = "";
  const files: Record<string, string> = { "film/FACTS.md": "- fact | sourced | https://x", "film/TREATMENT.md": "# T", "film/lines.json": '[{"id":"n01","text":"Hi."},{"id":"n02","text":"Bye."}]', "film/ANSWER.json": '{"answer":"n02"}', "film/STORYBOARD.json": JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects: [object("wheel"), object("axle")], shots: [shot("s01", "n01"), shot("s02", "n02")] }) };
  const deps: FilmDeps = {
    async ai(r) { runs.push(structuredClone(r)); return o.ai?.(r) ?? ok(r.step === "review" ? "[]" : undefined, r.step === "review" ? undefined : 30_000); },
    readWork: async (rel) => files[rel] ?? null,
    voice: async () => ({ durations: { n01: 2, n02: 2 }, words: { n01: [], n02: [] }, warnings: [], spentMicroUsd: 0 }),
    frames: async (times) => times.map((t) => `frame_${t}.jpg`),
    render: async () => ({ finalPath: "final.mp4", failures: [] }),
    save: async () => undefined,
    now: () => clock,
    newId: () => `0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e${String(++ids).padStart(2, "0")}`,
    partNames: ["person"],
    objectSheet: async (name) => { sheets.push(`object ${name}`); clock += o.gap ?? 0; return { faults: o.object?.(name) ?? [] }; },
    shotStills: async () => [1, 3],
    stillsSheet: async (only) => { on = "stills"; sheets.push(`stills ${only?.join() ?? "all"}`); return true; },
    motionSheet: async (only) => { on = "motion"; sheets.push(`motion ${only?.join() ?? "all"}`); return true; },
    measuredFaults: async () => (on === "stills" ? o.stills?.() : o.motion?.()) ?? [],
  };
  const s = newFilmState(brief);
  const toStills = async () => { await runFilm(deps, s); runs.length = 0; return runFilm(deps, s, { approve: true }); };
  return { deps, runs, sheets, files, s, toStills, wait: (ms: number) => { clock += ms; } };
}
const drawing = (runs: AiRequest[]) => runs.filter((r) => r.step !== "review");

describe("a drawing chat goes on", () => {
  it("draws the next object in the chat that drew the last one, and says not to read again", async () => {
    const w = make();
    await w.toStills();
    const [wheel, axle, look] = drawing(w.runs);
    expect(wheel!.session.resume).toBe(false);
    expect(axle!.session).toEqual({ id: wheel!.session.id, resume: true });
    expect(axle!.prompt).toContain("do not read it again");
    expect(axle!.prompt).toContain("film/objects/axle.js");
    // Another step has other tools, so its chat would be paid for whole again: it starts its own.
    expect(look!.session.resume).toBe(false);
  });
  it("fixes the pictures in the chat that drew them", async () => {
    let looks = 0;
    const w = make({ ai: (r) => (isLook(r) && ++looks === 1 ? ok('[{"line":"s01","wrong":"the wheel floats","show":"on the road"}]') : undefined) });
    await w.toStills();
    const [first, fix] = drawing(w.runs).filter((r) => r.step === "look");
    expect(fix!.session).toEqual({ id: first!.session.id, resume: true });
  });
  it.each([["too big", BIG_CHAT_TOKENS + 1, 0], ["gone cold", 30_000, CHAT_WARM_MS + 1], ["of unknown size", undefined, 0]])("starts a new chat when the old one is %s", async (_, tokens, ms) => {
    const w = make({ gap: ms, ai: (r) => (r.step === "object" ? ok(undefined, tokens) : undefined) });
    await w.toStills();
    const [wheel, axle] = drawing(w.runs);
    expect(axle!.session.resume).toBe(false);
    expect(axle!.session.id).not.toBe(wheel!.session.id);
    expect(axle!.prompt).toContain("You are drawing one Cutaway 3D film");
  });
});

// Airbag film 5d4802d6: seven runs stopped at the money limit cost $10.60, and every Retry started the step over in a new chat.
describe("a run the money limit cut off", () => {
  const stopped = async (step: string, tokens: number) => {
    let cut = true;
    const w = make({ ai: (r) => (r.step === step && cut ? ((cut = false), cutOff(tokens)) : undefined) });
    const out = await w.toStills();
    const was = w.runs.at(-1)!;
    expect(out).toMatchObject({ status: "failed" });
    w.runs.length = 0;
    w.wait(3 * CHAT_WARM_MS); // the owner allows more hours later
    await runFilm(w.deps, w.s);
    return { was, next: w.runs[0]! };
  };
  it.each(["object", "look"])("carries on in its own chat on Retry (%s)", async (step) => {
    const { was, next } = await stopped(step, 90_000);
    expect(next).toMatchObject({ step, session: { id: was.session.id, resume: true } });
    expect(next.prompt.startsWith("You were stopped part way")).toBe(true);
  });
  it("starts a new chat when the old one is too big to reopen, and is told to finish what is there", async () => {
    const { was, next } = await stopped("look", CUT_OFF_CHAT_TOKENS + 1);
    expect(next.session.resume).toBe(false);
    expect(next.session.id).not.toBe(was.session.id);
    expect(next.prompt).toContain("An earlier run of this task was stopped part way");
    expect(next.prompt).toContain("Your task now: one still picture");
  });
  it("carries the storyboard on too", async () => {
    let cut = true;
    const w = make({ ai: (r) => (r.step === "board" && cut ? ((cut = false), cutOff(40_000)) : undefined) });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "failed" });
    const was = w.runs.at(-1)!;
    w.runs.length = 0;
    await runFilm(w.deps, w.s);
    expect(w.runs[0]).toMatchObject({ step: "board", session: { id: was.session.id, resume: true } });
    expect(w.runs[0]!.prompt.startsWith("You were stopped part way")).toBe(true);
  });
});

describe("one AI look and one fix", () => {
  const float = { line: "s01", wrong: "SHOT s01: only 8% of the focus can be seen", show: "turn the camera" };
  const seen = '[{"line":"s02","wrong":"the wheel is a plate","show":"spokes","where":"object/wheel"}]';
  it("buys no look at an object alone: the page measures it, and the one look at the pictures judges it", async () => {
    const w = make({ object: (n) => (n === "wheel" && w.sheets.filter((x) => x === "object wheel").length === 1 ? ["OBJECT wheel: rim does not touch ground"] : []) });
    await w.toStills();
    expect(w.runs.filter((r) => r.step === "review")).toHaveLength(1);
    expect(w.sheets.filter((x) => x === "object wheel")).toHaveLength(2);
    expect(w.s.objects?.wheel).toMatchObject({ stage: "passed", faults: [] });
  });
  it("sends measured and seen faults back together, once, then looks once more as an object was drawn again", async () => {
    let n = 0, looks = 0;
    const w = make({ stills: () => (++n === 1 ? [float] : []), ai: (r) => (isLook(r) ? ok(++looks === 1 ? seen : "[]") : undefined) });
    w.files["film/objects/wheel.js"] = "good";
    expect(await w.toStills()).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.runs.filter(isLook)).toHaveLength(2);
    expect(w.runs.filter((r) => r.fixRound).map((r) => r.step)).toEqual(["object", "look"]);
    expect(w.s.review).toMatchObject({ stage: "done", checked: true, open: [], measured: "clear", picture: "found", redrawn: [{ line: "s02", wrong: "the wheel is a plate" }] });
  });
  it("gives a fix of the pictures the storyboard of its shots only", async () => {
    let n = 0;
    const w = make({ stills: () => (++n === 1 ? [float] : []) });
    await w.toStills();
    const fix = w.runs.find((r) => r.step === "look" && r.fixRound)!;
    expect(JSON.parse(fix.inputs["shots.json"]!).shots.map((x: { id: string }) => x.id)).toEqual(["s01", "s02"]);
    expect(w.runs.find((r) => r.step === "look" && !r.fixRound)!.inputs).not.toHaveProperty(["shots.json"]);
  });
  it("shows the owner what still measures wrong after the fix", async () => {
    const w = make({ stills: () => [float] });
    await w.toStills();
    expect(w.runs.filter(isLook)).toHaveLength(2); // the shots with a measured fault are looked at too, and again after the fix
    expect(w.s.review).toMatchObject({ measured: "found", open: [float] });
    expect(w.s.review).not.toHaveProperty("redrawn");
  });
  it("measures the movement and fixes it once, with no AI judge of it", async () => {
    let n = 0;
    const jump = { line: "s02", wrong: "MOTION s02: nothing moves", show: "" };
    const w = make({ motion: () => (++n === 1 ? [jump] : []) });
    await w.toStills();
    w.runs.length = 0;
    expect(await runFilm(w.deps, w.s, { approve: true })).toMatchObject({ status: "done" });
    expect(w.runs.map((r) => r.step)).toEqual(["build", "build"]);
    expect(w.runs[1]!.prompt).toContain("nothing moves");
    expect(w.runs[1]!.session).toEqual({ id: w.runs[0]!.session.id, resume: true });
    expect(w.s.motionLeft).toBeUndefined();
  });
  // Car wash film e82b4cb3: two changed shots hid the mirror, and the app rendered them unmeasured.
  describe("a finished film sent back", () => {
    const hidden = (line: string) => ({ line, wrong: `SHOT ${line}: in the middle of the shot only 16% of the focus can be seen`, show: "" });
    async function sentBack(o: { touches?: string[]; motion?: () => ReturnType<typeof hidden>[]; stopAfterChange?: boolean } = {}) {
      let back = false, stop = !!o.stopAfterChange;
      const w = make({
        motion: () => (back ? o.motion?.() ?? [] : []),
        ai: (r) => {
          if (r.step === "change") for (const f of o.touches ?? []) w.files[f] = `${w.files[f] ?? ""} changed`;
          if (back && r.step === "build" && stop) { stop = false; return cutOff(20_000); }
          return undefined;
        },
      });
      w.files["film/shots/s01.js"] = "one"; w.files["film/shots/s02.js"] = "two";
      await w.toStills();
      await runFilm(w.deps, w.s, { approve: true });
      w.runs.length = 0; w.sheets.length = 0; back = true;
      const out = await runFilm(w.deps, w.s, { change: "s02: show the mirror" });
      return { w, out };
    }
    it("measures the shots the note changed, redraws them once with the note, and measures again", async () => {
      let n = 0;
      const { w, out } = await sentBack({ touches: ["film/shots/s02.js"], motion: () => (++n === 1 ? [hidden("s02"), hidden("s01")] : []) });
      expect(out).toMatchObject({ status: "done" });
      expect(w.runs.map((r) => r.step)).toEqual(["change", "build"]);
      expect(w.sheets).toEqual(["motion s02", "motion s02"]);
      expect(w.runs[1]!.prompt).toContain("s02");
      expect(w.runs[1]!.prompt).not.toContain("SHOT s01"); // the note left that shot alone
      expect(w.runs[1]!.inputs["notes.md"]).toContain("show the mirror");
      expect(w.s).toMatchObject({ notes: null, motionLeft: [expect.stringContaining("s01")] });
      expect(w.s.changing).toBeUndefined();
      expect(w.s.sentBack).toBeUndefined();
    });
    it("pays for one redraw only, and tells the owner what is still wrong", async () => {
      const { w } = await sentBack({ touches: ["film/shots/s02.js"], motion: () => [hidden("s02")] });
      expect(w.runs.map((r) => r.step)).toEqual(["change", "build"]);
      expect(w.s.motionLeft?.[0]).toContain("s02");
    });
    it("redraws nothing when the changed shots measure right, or when the note changed no picture", async () => {
      expect((await sentBack({ touches: ["film/shots/s02.js"] })).w.runs.map((r) => r.step)).toEqual(["change"]);
      const sound = await sentBack({ touches: ["film/bed.py"], motion: () => [hidden("s01")] });
      expect(sound.w.runs.map((r) => r.step)).toEqual(["change"]);
      expect(sound.w.sheets).toEqual([]);
    });
    it("does not buy the change again when the redraw was cut off", async () => {
      let n = 0;
      const { w } = await sentBack({ touches: ["film/shots/s02.js"], motion: () => (++n === 1 ? [hidden("s02")] : []), stopAfterChange: true });
      await runFilm(w.deps, w.s);
      expect(w.runs.filter((r) => r.step === "change")).toHaveLength(1);
      expect(w.s.changing).toBeUndefined();
      expect(w.s.finalPath).toBe("final.mp4");
    });
  });
  it("reads the storyboard once: after its fix the owner sees what was changed, and no second read is bought", async () => {
    const wrong = [{ line: "s01", kind: "place", wrong: "a phone under water", show: "on land" }, { line: "facts", kind: "facts", wrong: "the coils spin", show: "the shell spins" }];
    const w = make({ ai: (r) => (r.inputs["storyboard.json"] && r.seed === "script" ? ok(JSON.stringify(wrong)) : undefined) });
    expect(await runFilm(w.deps, w.s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(w.runs.filter((r) => r.inputs["storyboard.json"])).toHaveLength(1);
    expect(w.runs.filter((r) => r.step === "board")).toHaveLength(2);
    expect(w.s.boardOpen).toEqual([wrong[0]]);
    expect(w.s.boardFacts).toEqual([wrong[1]]);
  });
});

describe("the new objects are looked at before any shot is made with them", () => {
  const isEarly = (r: AiRequest) => r.prompt.includes("no shot is made with them yet");
  const plate = '[{"line":"wheel","wrong":"the wheel is a plate","show":"spokes","where":"object/wheel"},{"line":"s01","wrong":"too dark","show":"light","where":"shot"}]';
  const early = (o: Parameters<typeof make>[0] = {}) => {
    const w = make(o), asked: string[][] = [];
    w.files["film/objects/wheel.js"] = "good";
    w.deps.sourcesSheet = async (objects, place) => { asked.push([...objects, ...(place ? [place] : [])]); return true; };
    return { ...w, asked };
  };
  it("puts a wrong object right first, then draws the shots; what is no object's or place's is left to the shots", async () => {
    const w = early({ ai: (r) => (isEarly(r) ? ok(plate) : undefined) });
    expect(await w.toStills()).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.asked).toEqual([["wheel", "axle"]]);
    expect(w.runs.map((r) => `${r.step}${r.fixRound ? " fix" : ""}`)).toEqual(["object", "object", "review", "object fix", "look", "review"]);
    expect(w.runs[3]!.prompt).toContain("the wheel is a plate");
    expect(w.runs[3]!.prompt).not.toContain("too dark");
    expect(JSON.parse(w.runs[2]!.inputs["storyboard.json"]!)).not.toHaveProperty("shots");
    expect(w.s.sourceCheck).toBe("done");
  });
  it("goes on to the shots when nothing is wrong or the look gives no answer", async () => {
    for (const said of ["[]", "sorry"]) {
      const w = early({ ai: (r) => (isEarly(r) ? ok(said) : undefined) });
      expect(await w.toStills()).toMatchObject({ status: "waiting", gate: "look" });
      expect(w.runs.filter((r) => r.fixRound)).toEqual([]);
    }
  });
  it("is bought once: not after the owner's note, nor on a run that goes on after a restart in the middle of it", async () => {
    const w = early();
    await w.toStills();
    await runFilm(w.deps, w.s, { notes: "Make the wheel red." });
    expect(w.runs.filter(isEarly)).toHaveLength(1);
    const cut = early({ ai: (r) => { if (isEarly(r)) throw new Error("the worker stopped"); return undefined; } });
    await expect(cut.toStills()).rejects.toThrow("the worker stopped");
    expect(cut.s.sourceCheck).toBe("checking");
    await runFilm(cut.deps, cut.s);
    expect(cut.runs.filter(isEarly)).toHaveLength(1);
    expect(cut.runs.some((r) => r.step === "look")).toBe(true);
  });
  it("looks at nothing that came from the library, and never starts on a film whose pictures were begun", async () => {
    const w = early();
    w.deps.savedObjects = async () => [object("wheel"), object("axle")] as never;
    w.deps.useSaved = async (name) => object(name) as never;
    await w.toStills();
    expect(w.asked).toEqual([]);
    const begun = early();
    begun.files["film/index.html"] = "<html>";
    await begun.toStills();
    expect(begun.asked).toEqual([]);
  });
});

describe("the owner's note on the pictures", () => {
  it("changes what the note names, and does not ask for every shot again", async () => {
    const w = make();
    await w.toStills();
    w.files["film/index.html"] = "<html>";
    w.runs.length = 0;
    await runFilm(w.deps, w.s, { notes: "s02: the wheel should be red" });
    const p = w.runs.find((r) => r.step === "look")!.prompt;
    expect(p).toContain("Change only what the note asks for");
    expect(p).not.toContain("write every shot first");
  });
});
