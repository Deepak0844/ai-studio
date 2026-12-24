import { createHash } from "node:crypto";
import { KnownFailure } from "@/server/core/paid-call";
import { describe, expect, it } from "vitest";
import type { FilmBrief } from "@/server/mango/prompts";
import { BIG_CHAT_USD, newFilmState, ownerWarnings, report, runFilm, type AiRequest, type FilmDeps, type FilmState } from "@/server/mango/steps";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { filmWarnings } from "@/server/core/film-view";
import { FilmWarnings } from "@/app/(app)/videos/[id]/film-warnings";
import { cutawayHere } from "@/server/mango/cutaway-prompts";
import { objectPageFault, placePageFault } from "@/server/mango/lessons";
import { WORK_WRITABLE } from "@/server/mango/deps";
import { SHOT_RULES } from "@/server/mango/storyboard";
import { type Finding, LADDER_CHECK, ladderReviewPrompt, scriptReviewPrompt, storyboardRecheckPrompt, storyboardReviewPrompt } from "@/server/mango/review";

// The order of a film's steps, what each AI run may see, the two approval stops, pauses and the single fix round.
const brief: FilmBrief = { topic: "How a microwave heats food", size: "1080x1920", seconds: [60, 90], lang: "en" };

function world(o: { failRender?: number; ai?: (r: AiRequest, n: number) => Awaited<ReturnType<FilmDeps["ai"]>> | undefined; files?: Record<string, string> } = {}) {
  const runs: AiRequest[] = [];
  const voiced: string[][] = [];
  const saved: FilmState[] = [];
  let renders = 0;
  let ids = 0;
  const files: Record<string, string> = { "film/FACTS.md": "- fact | sourced | https://x", "film/TREATMENT.md": "# T", "film/lines.json": '[{"id":"n01","text":"Hi."}]', "film/FRAMES.json": "[1, 5, 9]", "film/ANSWER.json": '{"answer":"n01"}', ...o.files };
  const deps: FilmDeps = {
    async ai(r) {
      runs.push(structuredClone({ ...r }));
      return o.ai?.(r, runs.length) ?? { ok: true, usd: 0.5, usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheCreationTokens: 4, costUsdEquiv: 0.5 }, turns: 5 };
    },
    readWork: async (rel) => files[rel] ?? null,
    voice: async (lines) => { voiced.push(lines.map((l) => l.id)); return { durations: { n01: 2 }, words: { n01: [] }, warnings: [], spentMicroUsd: 0 }; },
    frames: async (times) => times.map((t) => `frame_${t}.jpg`),
    render: async () => ({ finalPath: "final.mp4", failures: renders++ < (o.failRender ?? 0) ? ["too quiet: -20 LUFS"] : [] }),
    save: async (s) => { saved.push(structuredClone(s)); },
    now: () => saved.length * 60_000,
    newId: () => `0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e9${++ids}`,
  };
  return { deps, runs, voiced, saved, files };
}
const steps = (runs: AiRequest[]) => runs.map((r) => r.step);

// Brake film 2a450fe0: a fix round left shots/_fix.js, the next copy refused its name, and the film failed without the AI
// ever hearing why.
describe("a drawing the app cannot copy", () => {
  const refused = "The film folder was not copied: shots/_fix.js has a name that is not allowed.";
  it("tells the AI why once, and carries on when it fixes it", async () => {
    const w = world();
    const said = [refused, null];
    let asked = 0;
    w.deps.copyProblem = async () => (said[asked++] ?? null);
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done" });
    expect(steps(w.runs)).toEqual(["treatment", "build", "build"]);
    expect(w.runs[2]!.prompt).toContain(refused);
    expect(w.runs[2]!.prompt).toContain("rename the file and fix what imports it, or delete it if nothing uses it");
  });
  it("stops the film with the app's reason when the one fix does not clear it", async () => {
    const w = world();
    w.deps.copyProblem = async () => refused;
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "failed", message: refused });
    expect(steps(w.runs)).toEqual(["treatment", "build", "build"]);
  });
});

describe("runFilm", () => {
  it("keeps the render's warnings for the owner without paying for a fix round", async () => {
    const w = world();
    w.deps.render = async () => ({ finalPath: "final.mp4", failures: [], warnings: ["assets/a.glb: no source given."] });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done", failures: [] });
    expect(s.warnings).toEqual(["assets/a.glb: no source given."]);
    expect(steps(w.runs)).not.toContain("fix");
  });

  it("one run researches and writes the treatment, with web search and without the demo, then stops for the owner", async () => {
    const w = world();
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toEqual({ status: "waiting", gate: "treatment", files: ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json"] });
    expect(steps(w.runs)).toEqual(["treatment"]);
    expect(w.runs[0]).toMatchObject({ seed: "treatment", search: true, keepWork: false, session: { resume: false } });
    expect(w.runs[0]).not.toHaveProperty("effort"); // Claude Code's default: "high" doubled a build (film 32b8a81d)
    expect(w.runs[0]!.inputs["brief.md"]).toContain("How a microwave heats food");
    expect(w.runs[0]!.inputs["facts.md"]).toBeUndefined();
    expect(w.runs[0]!.prompt).not.toMatch(/DEMO\.md|style\/demo/);
    expect(w.voiced).toEqual([]);
  });

  it("notes at the stop go back to the same session, which may search again", async () => {
    const w = world();
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { notes: "Make the hook faster" })).toMatchObject({ status: "waiting", gate: "treatment" });
    const redo = w.runs.at(-1)!;
    expect(redo).toMatchObject({ step: "treatment", search: true, keepWork: true, session: { id: w.runs[0]!.session.id, resume: true } });
    expect(redo.inputs["notes.md"]).toBe("Make the hook faster");
  });

  it("by default approval goes straight to the finished film, in a new session that keeps the film's files, without web search", async () => {
    const w = world();
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done", finalPath: "final.mp4", failures: [] });
    expect(steps(w.runs)).toEqual(["treatment", "build"]);
    expect(w.voiced).toEqual([["n01"]]);
    // The drawing does not carry the research conversation: it starts fresh from the approved files.
    expect(w.runs[1]).toMatchObject({ seed: "film", search: false, keepWork: true, session: { resume: false } });
    expect(w.runs[1]!.session.id).not.toBe(w.runs[0]!.session.id);
    for (const need of ["This app runs the guides' commands for you", "film/TREATMENT.md, film/FACTS.md and film/lines.json"]) expect(w.runs[1]!.prompt).toContain(need);
    expect(w.runs[1]!.inputs["durations.json"]).toBe('{"n01":2}');
    expect(w.runs[1]!.prompt).toContain("ref/style/DEMO.md"); // with no frame step, the build is where the demo is first read
  });

  it("with frame review asked for, the sample frames start the drawing session and the build continues it", async () => {
    const w = world();
    const s = newFilmState(brief, { reviewFrames: true });
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "waiting", gate: "look", files: ["frame_1.jpg", "frame_5.jpg", "frame_9.jpg"] });
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done" });
    expect(steps(w.runs)).toEqual(["treatment", "look", "build"]);
    expect(w.runs[1]!.session).toMatchObject({ resume: false });
    expect(w.runs[1]!.session.id).not.toBe(w.runs[0]!.session.id);
    expect(w.runs[2]!.session).toEqual({ id: w.runs[1]!.session.id, resume: true });
    expect(w.runs.map((r) => r.search)).toEqual([true, false, false]);
    expect(w.runs[2]!.prompt).toContain("approved the frames");
  });

  it("a whiteboard film's drawing run gets the whiteboard instructions", async () => {
    const w = world();
    const s = newFilmState({ ...brief, style: "whiteboard" });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(w.runs[0]!.inputs["brief.md"]).toContain("Style: Whiteboard");
    expect(w.runs[1]!.prompt).toContain("ref/style/demo/engine/wb.js");
  });

  it("an answer without a stop waiting changes nothing, and a stop needs an answer", async () => {
    const w = world();
    const s = newFilmState(brief);
    await expect(runFilm(w.deps, s, { approve: true })).rejects.toThrow(/nothing is waiting/);
    await runFilm(w.deps, s);
    const n = w.runs.length;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(w.runs).toHaveLength(n);
  });

  it("failed checks get exactly one fix round; what is still wrong is reported", async () => {
    for (const [failRender, left] of [[1, 0], [9, 1]] as const) {
      const w = world({ failRender });
      const s = newFilmState(brief);
      await runFilm(w.deps, s);
      const out = await runFilm(w.deps, s, { approve: true });
      expect(out).toMatchObject({ status: "done" });
      expect((out as { failures: string[] }).failures).toHaveLength(left);
      expect(steps(w.runs).filter((x) => x === "fix")).toHaveLength(1);
      expect(w.runs.at(-1)).toMatchObject({ search: false, session: { id: w.runs[1]!.session.id, resume: true } });
      expect(w.runs.at(-1)!.inputs["checks.md"]).toContain("too quiet");
    }
  });

  it("a usage limit pauses; the next call continues the same session and repeats nothing finished", async () => {
    const resumeAt = new Date("2026-11-30T10:00:00Z");
    const w = world({ ai: (r, n) => (r.step === "treatment" && n === 1 ? { ok: false, limit: true, resumeAt, usd: 0.2 } : undefined) });
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toEqual({ status: "paused", until: resumeAt });
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.session).toEqual({ id: w.runs[0]!.session.id, resume: true });
    expect(w.runs[1]!.prompt).toMatch(/^You were stopped/);
    expect(s.spentUsd).toBeCloseTo(0.7);
  });

  // A run stopped by the limit once showed Rs 89 against 0 turns and 0 tokens.
  it("reports the turns and tokens of a run the limit stopped", async () => {
    const usage = { inputTokens: 5, outputTokens: 900, costUsdEquiv: 0.9, cacheReadTokens: 5900, cacheCreationTokens: 238_000 };
    const w = world({ ai: () => ({ ok: false, limit: true, resumeAt: new Date("2026-11-30T10:00:00Z"), usd: 0.9, usage, turns: 7 }) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(s.rows).toMatchObject([{ step: "treatment", turns: 7, input: 5, output: 900, cacheRead: 5900, cacheWrite: 238_000, usd: 0.9 }]);
  });

  it("a failed first run keeps what was spent and its session, so Retry does not pay for the research again", async () => {
    const w = world({ ai: (r, n) => (n === 1 ? { ok: false, limit: false, message: "Stopped: this film reached about ₹410, over its ₹400 limit.", usd: 3.8, turns: 12 } : undefined) });
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toEqual({ status: "failed", message: "Stopped: this film reached about ₹410, over its ₹400 limit." });
    expect(s.spentUsd).toBeCloseTo(3.8);
    expect(s.session).toBe(w.runs[0]!.session.id);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting" });
    expect(w.runs[1]!.session).toEqual({ id: w.runs[0]!.session.id, resume: true });
    expect(w.runs[1]!.keepWork).toBe(true);
  });

  it("a first run that never reached Claude (no turns, no usage) starts a new session next time", async () => {
    const w = world({ ai: (r, n) => (n === 1 ? { ok: false, limit: false, message: "Claude Code stopped with an error.", usd: 0 } : undefined) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(s.session).toBeUndefined();
    await runFilm(w.deps, s);
    expect(w.runs[1]!.session.resume).toBe(false);
  });

  it("a run refused before it starts (over the limit) keeps the cut-off step open, so Allow more carries on", async () => {
    const w = world({ ai: (r, n) => (n === 2 ? { ok: false, limit: true, resumeAt: new Date("2026-11-30T10:00:00Z"), usd: 1 } : n === 3 ? { ok: false, limit: false, notStarted: true, message: "Stopped: over its ₹400 limit.", usd: 0 } : undefined) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "paused" });
    const rows = s.rows.length;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed", message: "Stopped: over its ₹400 limit." });
    expect(s.open).toBe("build");
    expect(s.rows).toHaveLength(rows);
    await runFilm(w.deps, s);
    expect(w.runs.at(-1)!.prompt).toContain("You were stopped part way");
  });

  it("a failed first run whose session Claude says is gone starts a new one next time", async () => {
    const w = world({ ai: (r, n) => (n === 1 ? { ok: false, limit: false, message: "No conversation found", noSession: true, usd: 0 } : undefined) });
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed" });
    expect(s.session).toBeUndefined();
    await runFilm(w.deps, s);
    expect(w.runs[1]!.session.resume).toBe(false);
  });

  it("says which file the AI did not write", async () => {
    for (const missing of ["film/FACTS.md", "film/TREATMENT.md"]) {
      const w = world({ files: { [missing]: "" } });
      expect(await runFilm(w.deps, newFilmState(brief))).toEqual({ status: "failed", message: `The AI did not write ${missing}.` });
    }
  });

  it("a film started under the old two-session layout says plainly that it cannot go on", async () => {
    const w = world();
    const old = { ...newFilmState(brief), sessions: { a: "x" } };
    expect(await runFilm(w.deps, old)).toEqual({ status: "failed", message: "This film was started before the one-session change and cannot be continued. Start a new one." });
    expect(w.runs).toEqual([]);
  });

  it("report: per step and in total, against the terminal film", async () => {
    const w = world();
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    const md = report(s, 95.05);
    expect(md).toContain("| treatment |");
    expect(md).toContain("New memory");
    expect(md).toMatch(/\*\*Total\*\*.*₹48/);
    expect(md).toContain("Terminal film: 24 min, ₹174 with its 4 searches. Target: close to it; up to ₹200 counts as close.");
  });
});

describe("runFilm: spoken-line checks on an explainer", () => {
  it("an explainer with a 17-word line gets one fix round with that problem", async () => {
    const long = Array.from({ length: 17 }, (_, i) => `w${i}`).join(" ") + ".";
    const w = world({ files: { "film/lines.json": JSON.stringify([{ id: "n01", text: "Hi." }, { id: "n02", text: long }]) } });
    w.deps.ai = ((orig) => async (r: AiRequest) => {
      if (r.prompt.includes("found problems")) w.files["film/lines.json"] = JSON.stringify([{ id: "n01", text: "Hi." }, { id: "n02", text: "Short now." }]);
      return orig(r);
    })(w.deps.ai);
    expect(await runFilm(w.deps, newFilmState(brief))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain("n02");
    expect(w.runs[1]!.prompt).toContain("14 or fewer");
  });
});

describe("runFilm: an explainer answers its hook late", () => {
  const lines = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: `n${String(i + 1).padStart(2, "0")}`, text: `Line ${i + 1}.` })));
  const answered = (id: string) => JSON.stringify({ answer: id });
  const make = (answer: string) => world({ files: { "film/lines.json": lines, "film/ANSWER.json": answer } });

  it("passes when the answer is in the second half", async () => {
    const w = make(answered("n08"));
    expect(await runFilm(w.deps, newFilmState(brief))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment"]);
  });
  it("sends an early answer back once, naming the line and the file", async () => {
    const w = make(answered("n03"));
    w.deps.ai = ((orig) => async (r: AiRequest) => {
      if (r.prompt.includes("found problems")) w.files["film/ANSWER.json"] = answered("n09");
      return orig(r);
    })(w.deps.ai);
    expect(await runFilm(w.deps, newFilmState({ ...brief, shape: "explain" }))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain('line "n03", too early');
    expect(w.runs[1]!.prompt).toContain("film/ANSWER.json");
    expect(w.runs[1]!.prompt).toContain("film/TREATMENT.md");
  });
  it.each(["", "not json", "{}", answered("n99")])("asks for the file when it is %j", async (raw) => {
    const w = make(raw);
    expect(await runFilm(w.deps, newFilmState(brief))).toMatchObject({ status: "failed", message: expect.stringContaining("film/ANSWER.json") });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
  });
  it("a ladder is not asked for it", async () => {
    const w = world({ files: { "film/ANSWER.json": "" } });
    await runFilm(w.deps, newFilmState({ ...brief, shape: "ladder" }));
    expect(w.runs.map((r) => r.prompt).join("\n")).not.toContain("ANSWER.json");
  });
});

describe("runFilm: a script sent back", () => {
  it("is asked to read the new note, not given the first task again, every time", async () => {
    const w = world();
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    for (const [n, note] of ["First note.", "Second note."].entries()) {
      expect(await runFilm(w.deps, s, { notes: note })).toMatchObject({ status: "waiting", gate: "treatment" });
      const run = w.runs.filter((r) => r.step === "treatment")[n + 1]!;
      expect(run.inputs["notes.md"]).toBe(note);
      expect(run.prompt).toContain("sent the script back");
      expect(run.prompt).toContain("Never answer that it is already done");
      expect(run.prompt).not.toContain("You are making one film");
    }
  });
});

describe("runFilm: films started before the fresh drawing session", () => {
  it("a film whose sample frames were already approved builds in that same session", async () => {
    const w = world();
    const s = newFilmState(brief, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    delete (s as { drawing?: boolean }).drawing; // as saved by the app before this change
    await runFilm(w.deps, s, { approve: true });
    expect(w.runs[2]!.session).toEqual({ id: w.runs[1]!.session.id, resume: true });
  });

  it("a build cut off part way carries on in its session", async () => {
    const resumeAt = new Date("2026-11-30T10:00:00Z");
    const w = world({ ai: (r, n) => (r.step === "build" && n === 2 ? { ok: false, limit: true, resumeAt, usd: 0.2 } : undefined) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toEqual({ status: "paused", until: resumeAt });
    await runFilm(w.deps, s);
    expect(w.runs[2]!.session).toEqual({ id: w.runs[1]!.session.id, resume: true });
  });
});

describe("runFilm when Claude has no saved session", () => {
  const gone = (n: number) => (_r: AiRequest, i: number) => (i === n ? { ok: false as const, limit: false as const, message: "Claude had not saved this film's session. Press Run again to start a new one.", noSession: true, usd: 0 } : undefined);

  it("after a limit before the first session was saved, the next try starts a new one instead of failing for ever", async () => {
    const w = world({ ai: (r, i) => (i === 1 ? { ok: false, limit: true, resumeAt: new Date("2026-11-30T10:00:00Z"), usd: 0 } : gone(2)(r, i)) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed", message: expect.stringContaining("had not saved") });
    expect(s.session).toBeUndefined();
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting" });
    expect(w.runs[2]!.session).toMatchObject({ resume: false });
    expect(w.runs[2]!.session.id).not.toBe(w.runs[0]!.session.id);
  });

  it("a session lost after the plan is replaced too, and the new one is told how this app works", async () => {
    const w = world({ ai: gone(2) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "failed" });
    expect(s.session).toBeUndefined();
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "done" });
    // Both drawing sessions are new ones, so each is told how this app works and what to read first.
    expect(w.runs[2]!).toMatchObject({ step: "build", keepWork: true, session: { resume: false } });
    expect(w.runs[2]!.prompt).toContain("You are making one film");
    expect(w.runs[2]!.prompt).toContain("This app runs the guides' commands for you");
    // The task says the guides were read already: in a new session they were not.
    for (const need of ["first read ref/guides/DIRECTOR.md, ref/style/STYLE.md, input/brief.md, film/TREATMENT.md, film/FACTS.md and film/lines.json", "even where the task below says"]) expect(w.runs[2]!.prompt).toContain(need);
    expect(w.runs[1]!.prompt).toContain("first read ref/guides/DIRECTOR.md, ref/style/STYLE.md");
  });
});

describe("runFilm: ladder shape", () => {
  const ladder: FilmBrief = { ...brief, shape: "ladder", niche: "objects" };
  const turns = (n: number) => JSON.stringify({ turns: Array.from({ length: n }, (_, i) => ({ line: `n0${2 * i + 2}`, problem: `p${i}`, fix: `f${i}`, fixLine: `n0${2 * i + 3}`, leaves: `w${i}` })), payoff: "A lock.", answer: "n011" });
  const narration = JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ id: `n0${i + 1}`, text: `Line ${i + 1}.` })));
  const world5 = () => world({ files: { "film/lines.json": narration } });

  it("reads TURNS.json after the treatment and stops at the gate with it listed", async () => {
    const w = world5();
    w.files["film/TURNS.json"] = turns(5);
    expect(await runFilm(w.deps, newFilmState(ladder))).toEqual({ status: "waiting", gate: "treatment", files: ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json", "film/TURNS.json"] });
    expect(steps(w.runs)).toEqual(["treatment"]);
    expect(w.runs[0]!.prompt).toContain("This film is a LADDER");
  });

  it("asks once for a repair when the ladder fails, then goes on when the repair passes", async () => {
    const w = world5();
    w.files["film/TURNS.json"] = turns(2);
    w.deps.ai = ((orig) => async (r: AiRequest) => {
      if (r.prompt.includes("found problems")) w.files["film/TURNS.json"] = turns(5);
      return orig(r);
    })(w.deps.ai);
    expect(await runFilm(w.deps, newFilmState(ladder))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain("at least 3 turns");
  });

  it("fails after one repair that still fails", async () => {
    const bad = world5();
    bad.files["film/TURNS.json"] = turns(2);
    expect(await runFilm(bad.deps, newFilmState(ladder))).toMatchObject({ status: "failed", message: expect.stringContaining("at least 3 turns") });
    expect(steps(bad.runs)).toEqual(["treatment", "treatment"]);
  });

  it("Retry after a failed repair checks the plan again instead of repairing an old list", async () => {
    const w = world5();
    w.files["film/TURNS.json"] = turns(2);
    const s = newFilmState(ladder);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed" });
    expect(s.shapeFix?.[0]).toContain("at least 3 turns");
    w.files["film/TURNS.json"] = turns(5); // fixed by hand between the tries
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]); // no research again and no paid repair
    expect(s.shapeFix).toBeUndefined();
  });

  it("asks for a repair when TURNS.json is missing, then fails if it is still missing", async () => {
    const none = world5();
    expect(await runFilm(none.deps, newFilmState(ladder))).toMatchObject({ status: "failed", message: expect.stringContaining("film/TURNS.json is missing") });
    expect(steps(none.runs)).toEqual(["treatment", "treatment"]);
  });

  it("a repair stopped by the usage limit resumes as a repair, not as the research", async () => {
    const w = world5();
    w.files["film/TURNS.json"] = turns(2);
    let n = 0;
    const orig = w.deps.ai;
    w.deps.ai = async (r) => (++n === 2 ? ({ ok: false, usd: 0, limit: true, resumeAt: "later", message: "limit" } as never) : orig(r));
    const s = newFilmState(ladder);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "paused" });
    expect(s.shapeFix?.[0]).toContain("at least 3 turns");
    w.files["film/TURNS.json"] = turns(5);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    // the stopped repair call is not recorded by the fake; what ran after the pause is the repair, resumed, and no second research
    expect(w.runs.map((r) => r.prompt.includes("found problems"))).toEqual([false, true]);
    expect(w.runs[1]!.prompt).toContain("You were stopped part way");
    expect(s.shapeFix).toBeUndefined();
  });

  it("a ladder passes tease and lang to the shape check", async () => {
    const w = world5();
    w.files["film/TURNS.json"] = turns(5);
    expect(await runFilm(w.deps, newFilmState({ ...ladder, tease: true }))).toMatchObject({ status: "failed" });
    expect(w.runs[1]!.prompt).toContain('"next"');
  });

  it("an explainer never reads TURNS.json", async () => {
    const w = world();
    expect(await runFilm(w.deps, newFilmState(brief))).toMatchObject({ status: "waiting", files: ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json"] });
    expect(w.runs[0]!.prompt).not.toContain("LADDER");
  });
});

describe("runFilm: story shape", () => {
  const story: FilmBrief = { ...brief, seconds: [15, 30], shape: "story" };
  const lines = JSON.stringify(["The ant was thirsty by the river.", "She leaned too far and fell in.", "A dove saw her and dropped a leaf.", "The ant climbed on and floated to shore.", "Later a hunter crept up on the dove.", "The ant bit his foot and the dove flew away.", "One kind act can come back to you."].map((text, i) => ({ id: `n${i + 1}`, text })));
  const good = JSON.stringify({ character: "A small ant", problem: "She falls in the river", moral: "Kindness comes back." });

  it("reads STORY.json after the treatment and stops at the gate with it listed", async () => {
    const w = world();
    w.files["film/lines.json"] = lines;
    w.files["film/STORY.json"] = good;
    expect(await runFilm(w.deps, newFilmState(story))).toEqual({ status: "waiting", gate: "treatment", files: ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json", "film/STORY.json"] });
    expect(w.runs[0]!.prompt).toContain("children's STORY");
    expect(steps(w.runs)).toEqual(["treatment"]);
  });

  it("repairs once when the story fails, then stops if it still fails", async () => {
    const w = world();
    w.files["film/lines.json"] = lines;
    w.files["film/STORY.json"] = JSON.stringify({ character: "A small ant", problem: "She falls", moral: "Kind" });
    expect(await runFilm(w.deps, newFilmState(story))).toMatchObject({ status: "failed", message: expect.stringContaining("moral must be a short sentence") });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain("film/lines.json and film/STORY.json");
  });
});

describe("runFilm: a language version", () => {
  const sibling: FilmBrief = { ...brief, lang: "ta", source: { videoId: "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e00" } };
  const seed = { lines: [{ id: "n01", text: "Hi." }], treatment: "# T", facts: "- f", turns: null, texts: { tap: "Tap" } };
  const version = (files: Record<string, string> = {}) => {
    const w = world({ files: { "film/lines.json": '[{"id":"n01","text":"வணக்கம்."}]', "film/labels.json": '{"tap":"குழாய்"}', ...files } });
    const log: string[] = [];
    const voice = w.deps.voice;
    const render = w.deps.render;
    w.deps.voice = async (lines) => (log.push("voice"), voice(lines));
    w.deps.render = async () => (log.push("render"), render());
    w.deps.seed = seed;
    w.deps.useSeed = async () => void log.push("seed");
    w.deps.retime = async (durations) => void log.push(`retime ${JSON.stringify(durations)}`);
    return { ...w, log };
  };

  it("translates the main film's lines and labels without searching, then stops for the owner", async () => {
    const w = version();
    const s = newFilmState(sibling);
    expect(await runFilm(w.deps, s)).toEqual({ status: "waiting", gate: "treatment", files: ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json", "film/labels.json"] });
    expect(steps(w.runs)).toEqual(["treatment"]);
    expect(w.runs[0]).toMatchObject({ search: false });
    expect(w.runs[0]!.prompt).toContain("input/source-lines.json");
    expect(w.runs[0]!.prompt).not.toContain("WebSearch");
    expect(JSON.parse(w.runs[0]!.inputs["source-lines.json"]!)).toEqual(seed.lines);
    expect(JSON.parse(w.runs[0]!.inputs["source-texts.json"]!)).toEqual(seed.texts);
    expect(w.runs[0]!.inputs["source-treatment.md"]).toBe("# T");
    expect(Object.keys(w.runs[0]!.inputs).every((n) => /^[a-z0-9][a-z0-9_.-]{0,60}\.(json|md|txt)$/.test(n))).toBe(true);
    expect(w.log).toEqual(["seed"]);
  });

  it("after approval it voices, retimes to the new voice and renders, with no more AI and no fix round", async () => {
    const w = version();
    const s = newFilmState(sibling);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done", finalPath: "final.mp4" });
    expect(steps(w.runs)).toEqual(["treatment"]);
    expect(w.log).toEqual(["seed", "voice", 'retime {"n01":2}', "render"]);
    expect(s.done).toEqual(["treatment", "voice", "retime", "render"]);
  });

  it("does not give a failed check a fix round: the voice decided the length, not the drawing", async () => {
    const w = version();
    w.deps.render = async () => ({ finalPath: "final.mp4", failures: ["too quiet: -20 LUFS"] });
    const s = newFilmState(sibling);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done", failures: ["too quiet: -20 LUFS"] });
    expect(steps(w.runs)).toEqual(["treatment"]);
  });

  it("a language version with a 13-word Tamil line is sent back in the translateFix round", async () => {
    const long = Array.from({ length: 13 }, () => "சொல்").join(" ") + ".";
    const w = version({ "film/lines.json": JSON.stringify([{ id: "n01", text: long }]) });
    w.deps.ai = ((orig) => async (r: AiRequest) => {
      if (r.prompt.includes("checked your translation")) w.files["film/lines.json"] = '[{"id":"n01","text":"வணக்கம்."}]';
      return orig(r);
    })(w.deps.ai);
    expect(await runFilm(w.deps, newFilmState(sibling))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain("11 or fewer");
  });

  it("a retelling too long for the 180 s final check is sent back in the translateFix round", async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ id: `n${String(i + 1).padStart(2, "0")}`, text: Array.from({ length: 10 }, () => "சொல்").join(" ") + "." }));
    const w = version({ "film/lines.json": JSON.stringify(lines) });
    const s = newFilmState({ ...sibling, seconds: [120, 150] });
    await runFilm(w.deps, s);
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]!.prompt).toContain("at most 170 s");
  });

  it("asks once for a repair when a line or label id is not kept, then fails if it is still wrong", async () => {
    const w = version({ "film/lines.json": '[{"id":"n09","text":"x"}]' });
    const s = newFilmState(sibling);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed", message: expect.stringContaining("The lines must be exactly n01 in this order; you wrote n09.") });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
    expect(w.runs[1]).toMatchObject({ search: false, session: { resume: true } });
    expect(w.runs[1]!.prompt).toContain("The lines must be exactly n01");
    expect(w.log).toEqual([]);
  });

  it("goes on when the repair puts it right", async () => {
    const w = version({ "film/labels.json": '{"other":"x"}' });
    w.deps.ai = async (r) => {
      w.runs.push(structuredClone({ ...r }));
      if (w.runs.length === 2) w.files["film/labels.json"] = '{"tap":"குழாய்"}';
      return { ok: true, usd: 0.5, usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheCreationTokens: 4, costUsdEquiv: 0.5 }, turns: 5 };
    };
    expect(await runFilm(w.deps, newFilmState(sibling))).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "treatment"]);
  });

  it("says plainly when it has no main film's plan to start from", async () => {
    const w = version();
    w.deps.seed = null;
    expect(await runFilm(w.deps, newFilmState(sibling))).toMatchObject({ status: "failed", message: expect.stringContaining("no plan to start from") });
    expect(w.runs).toEqual([]);
  });

  it("an ordinary film never searches less, retimes or reads a seed", async () => {
    const w = world();
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(w.runs.map((r) => r.search)).toEqual([true, false]);
    expect(s.done).toEqual(["treatment", "voice", "build", "render"]);
  });
});

describe("the director check", () => {
  const cartoon: FilmBrief = { ...brief, style: "cartoon-world" };
  const fault = '[{"line":"n01","wrong":"no ferry","show":"a ferry"}]';
  const usage = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheCreationTokens: 4, costUsdEquiv: 0.1 };
  async function drawn(answer: (n: number) => Awaited<ReturnType<FilmDeps["ai"]>>, b: FilmBrief = cartoon) {
    let reviews = 0;
    const w = world({ ai: (r) => (r.step === "review" ? answer(++reviews) : undefined) });
    w.deps.reviewSheet = async () => true;
    const s = newFilmState(b, { reviewFrames: true });
    await runFilm(w.deps, s);
    const out = await runFilm(w.deps, s, { approve: true });
    return { w, s, out };
  }
  const says = (text: string) => ({ ok: true as const, usd: 0.1, usage, turns: 1, text });

  it("goes straight to the owner when nothing is wrong", async () => {
    const { w, s, out } = await drawn(() => says("[]"));
    expect(steps(w.runs)).toEqual(["treatment", "look", "review"]);
    expect(out).toMatchObject({ status: "waiting", gate: "look" });
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("redraws once when the second look is clean", async () => {
    const { w, s } = await drawn((n) => says(n === 1 ? fault : "[]"));
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look", "review"]);
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("does not pay for a second redraw when the first cleared none of the faults", async () => {
    const { w, s } = await drawn(() => says(fault));
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look", "review"]);
    expect(s.review).toMatchObject({ stage: "done", checked: true });
    expect(s.review!.open).toHaveLength(1);
  });
  it("does not redraw for a fault that only says two stills look the same", async () => {
    const { w, s } = await drawn(() => says('[{"line":"n05","wrong":"The barrel looks the same in both pictures, so the sinking is not visible","show":"x"}]'));
    expect(steps(w.runs)).toEqual(["treatment", "look", "review"]);
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("redraws once at most, in the drawing session, even when the faults change", async () => {
    const { w, s } = await drawn((n) => says(`[{"line":"n0${n}","wrong":"no ferry","show":"a ferry"}]`));
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look", "review"]);
    const [, draw, check, redraw] = w.runs;
    expect(redraw!.session).toEqual({ id: draw!.session.id, resume: true });
    expect(check!.session.id).not.toBe(draw!.session.id);
    expect(check).toMatchObject({ seed: "review", keepWork: false, inputs: {} });
    expect(redraw!.prompt).toContain("no ferry");
    expect(s.review!.open).toHaveLength(1);
    expect(s.spentUsd).toBeCloseTo(0.5 * 3 + 0.2);
  });
  it("redraws up to 3 times for a style that checks its look, while faults keep falling", async () => {
    const four = (left: number) => says(JSON.stringify(["n01", "n02", "n03", "n04"].slice(0, left).map((line) => ({ line, wrong: "loose part", show: "fix it" }))));
    const { w, s } = await drawn((n) => four(5 - n), { ...brief, style: "realistic-3d" });
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look", "review", "look", "review", "look", "review"]);
    expect(s.review!.open).toHaveLength(1);
  });
  it("stops a 3-round style as soon as a round fixes nothing", async () => {
    const { w } = await drawn(() => says(fault), { ...brief, style: "realistic-3d" });
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look", "review"]);
  });
  it("checks Anything in 3D pictures too, with the realism checklist", async () => {
    const { w, s } = await drawn(() => says("[]"), { ...brief, style: "anything-3d" });
    expect(steps(w.runs)).toEqual(["treatment", "look", "review"]);
    expect(w.runs.find((r) => r.step === "review")!.prompt).toMatch(/close cartoon face/);
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("sends an Anything in 3D page back once when it bypasses the kit without paying for judge first", async () => {
    const bypass = { line: "kit", wrong: "14 hand-made materials", show: "use mat.*" };
    let calls = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says("[]") : undefined) });
    w.deps.reviewSheet = async () => true;
    w.deps.kitBypass = async () => (++calls === 1 ? bypass : null);
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(steps(w.runs)).toEqual(["treatment", "look", "look", "review"]);
    expect(w.runs[2]!.prompt).toContain("14 hand-made materials");
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("keeps the kit finding when the second page still bypasses it, and still looks at the pictures", async () => {
    const bypass = { line: "kit", wrong: "still hand-made", show: "use mat.*" };
    const w = world({ ai: (r) => (r.step === "review" ? says("[]") : undefined) });
    w.deps.reviewSheet = async () => true;
    w.deps.kitBypass = async () => bypass;
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(steps(w.runs)).toEqual(["treatment", "look", "look", "review"]); // no second paid try at the kit finding
    expect(s.review).toEqual({ stage: "done", checked: true, open: [bypass], picture: "clear" });
  });
  it("preserves the treatment session into drawing for Anything in 3D and checks kitBypass after build too", async () => {
    const bypass = { line: "kit", wrong: "post-look raw materials", show: "use mat.*" };
    let calls = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says("[]") : undefined) });
    w.deps.reviewSheet = async () => true;
    w.deps.kitBypass = async () => (++calls === 2 ? bypass : null);
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(w.runs[1]!.session).toEqual({ id: w.runs[0]!.session.id, resume: true });
    await runFilm(w.deps, s, { approve: true });
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "build", "build"]);
    expect(w.runs[4]!.prompt).toContain("post-look raw materials");
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("never turns an unanswered look into checked when the build fixes a kit bypass", async () => {
    const bypass = { line: "kit", wrong: "post-look raw materials", show: "use mat.*" };
    let calls = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says("fine") : undefined) });
    w.deps.reviewSheet = async () => true;
    w.deps.kitBypass = async () => (++calls === 2 ? bypass : null);
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    await runFilm(w.deps, s, { approve: true });
    expect(s.review).toEqual({ stage: "done", checked: false, open: [], picture: "failed" });
  });
  it("never runs the kit check for Cartoon world", async () => {
    let calls = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says("[]") : undefined) });
    w.deps.reviewSheet = async () => true;
    w.deps.kitBypass = async () => { calls++; return { line: "kit", wrong: "x", show: "y" }; };
    const s = newFilmState(cartoon, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(calls).toBe(0);
  });
  it("skips the check for Anything in 3D when no reviewer is wired, and still waits for the owner", async () => {
    const w = world();
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    const out = await runFilm(w.deps, s);
    expect(steps(w.runs)).not.toContain("review");
    expect(out).toMatchObject({ status: "waiting" });
  });
  it("never fails the film: a broken answer or no room under the limit means not checked", async () => {
    for (const answer of [says("fine"), { ok: false as const, limit: false as const, notStarted: true, message: "over", usd: 0 }]) {
      const { s, out } = await drawn(() => answer);
      expect(out).toMatchObject({ status: "waiting", gate: "look" });
      expect(s.review).toEqual({ stage: "done", checked: false, open: [], picture: "failed" });
    }
  });
  it("is not run again, nor is the film redrawn, after a restart in the middle of it", async () => {
    const { w, s } = await drawn(() => says("[]"));
    s.gate = null;
    s.review = { stage: "checking", checked: false, open: [] };
    const before = w.runs.length;
    await runFilm(w.deps, s);
    expect(w.runs).toHaveLength(before);
    expect(s.review.stage).toBe("done");
  });
  it("checks the owner's redraw too, against the note, before showing it", async () => {
    const { w, s } = await drawn(() => says("[]"));
    const before = w.runs.length;
    await runFilm(w.deps, s, { notes: "closer" });
    expect(steps(w.runs.slice(before))).toEqual(["look", "review"]);
    expect(w.runs.at(-1)!.inputs).toMatchObject({ "notes.md": "closer" });
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], picture: "clear" });
  });
  it("shows the pictures when there is no room left for the redraw", async () => {
    let looks = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says(fault) : r.step === "look" && ++looks === 2 ? { ok: false, limit: false, notStarted: true, message: "over", usd: 0 } : undefined) });
    w.deps.reviewSheet = async () => true;
    const s = newFilmState(cartoon, { reviewFrames: true });
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "waiting", gate: "look" });
    expect(s.review).toMatchObject({ stage: "done", checked: true, open: [{ line: "n01" }], unfixed: "over" });
    expect(s.open).toBeNull();
    expect(w.runs.at(-1)).toMatchObject({ step: "look", fixRound: true });
  });
  it("says a redraw that was cut off did not finish, and pays for no second look", async () => {
    let looks = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says(fault) : r.step === "look" && ++looks === 2 ? { ok: false, limit: false, message: "Stopped: over its limit.", usd: 0.4 } : undefined) });
    w.deps.reviewSheet = async () => true;
    const s = newFilmState(cartoon, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(steps(w.runs)).toEqual(["treatment", "look", "review", "look"]);
    expect(s.review).toMatchObject({ stage: "done", unfixed: "Stopped: over its limit.", open: [{ line: "n01" }] });
  });
  it("is only for the cartoon world", async () => {
    const { w } = await drawn(() => says("[]"), brief);
    expect(steps(w.runs)).toEqual(["treatment", "look"]);
  });
});

describe("the finished film against the approved test pictures", () => {
  const lost = '[{"line":"t1","wrong":"the sea is a flat colour","show":"the seabed under water"}]';
  const usage = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheCreationTokens: 4, costUsdEquiv: 0.1 };
  const says = (text: string) => ({ ok: true as const, usd: 0.1, usage, turns: 1, text });
  async function made(answers: string[], o: { refuseFix?: boolean } = {}) {
    let looks = 0;
    const w = world({ ai: (r) => (r.step === "review" ? says(answers[looks++] ?? "[]") : r.step === "build" && o.refuseFix && w.runs.filter((x) => x.step === "build").length === 2 ? { ok: false, limit: false, notStarted: true, message: "Stopped: too little money.", usd: 0 } : undefined) });
    w.deps.builtLook = async () => true;
    const s = newFilmState({ ...brief, style: "anything-3d" }, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true }); // the plan
    await runFilm(w.deps, s, { approve: true }); // the test pictures
    return { w, s };
  }
  it("fixes nothing when the film kept what was approved", async () => {
    const { w, s } = await made(["[]"]);
    expect(steps(w.runs)).toEqual(["treatment", "look", "build", "review"]);
    expect(s.lookDrift).toBeUndefined();
  });
  it("fixes a lost setting once and looks again", async () => {
    const { w, s } = await made([lost, "[]"]);
    expect(steps(w.runs)).toEqual(["treatment", "look", "build", "review", "build", "review"]);
    expect(w.runs[4]).toMatchObject({ fixRound: true });
    expect(w.runs[4]!.prompt).toContain("the sea is a flat colour");
    expect(s.lookDrift).toBeUndefined();
  });
  it("tells the owner when the second look still finds it lost, without a second fix", async () => {
    const { w, s } = await made([lost, lost]);
    expect(steps(w.runs).filter((x) => x === "build")).toHaveLength(2);
    expect(s.lookDrift?.[0]).toContain("no longer matches the approved test pictures");
    expect(s.lookDrift?.[0]).toContain("the sea is a flat colour");
  });
  it("tells the owner why when the fix could not start", async () => {
    const { s } = await made([lost], { refuseFix: true });
    expect(s.lookDrift?.[0]).toContain("The fix did not run: Stopped: too little money.");
  });
});

describe("a finished film sent back", () => {
  async function made(ai?: Parameters<typeof world>[0]) {
    const w = world(ai);
    const s = newFilmState({ ...brief, style: "cartoon-world" });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    return { w, s };
  }
  it("makes one change in the drawing session, then renders, each time it is sent back", async () => {
    const { w, s } = await made();
    expect(await runFilm(w.deps, s, { change: "add ramps" })).toMatchObject({ status: "done" });
    expect(steps(w.runs)).toEqual(["treatment", "build", "change"]);
    expect(w.runs[2]!.session).toEqual({ id: w.runs[1]!.session.id, resume: true });
    expect(w.runs[2]!.inputs["notes.md"]).toBe("add ramps");
    expect(s).toMatchObject({ notes: null });
    expect(s.changing).toBeUndefined();
    await runFilm(w.deps, s, { change: "brighter" });
    expect(w.runs[3]!.inputs["notes.md"]).toBe("brighter");
  });
  it("keeps the note when the limit refuses the run, and applies it on the next try", async () => {
    let refuse = true;
    const { w, s } = await made({ ai: (r) => (r.step === "change" && refuse ? { ok: false, limit: false, notStarted: true, message: "over", usd: 0 } : undefined) });
    expect(await runFilm(w.deps, s, { change: "add ramps" })).toMatchObject({ status: "failed" });
    expect(s.changing).toBe("drawing");
    refuse = false;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "done" });
    expect(w.runs.at(-1)!.inputs["notes.md"]).toBe("add ramps");
  });
});

describe("the chat about a film", () => {
  const answered = (reply: string) => ({ ok: true as const, usd: 0.5, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0, costUsdEquiv: 0.5 }, turns: 1, text: reply });

  it("a note on the test pictures and a note on the video each add what was asked and what the AI answered", async () => {
    const w = world({ ai: (r) => (r.step === "look" || r.step === "change" ? answered(`did ${r.step} ${"x".repeat(2000)}`) : undefined) });
    const s = newFilmState(brief, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(s.chat).toBeUndefined(); // the first drawing answers no note
    await runFilm(w.deps, s, { notes: "bigger crane" });
    expect(s.chat).toMatchObject([{ gate: "look", note: "bigger crane" }]);
    expect(s.chat![0]!.reply).toHaveLength(1000);
    await runFilm(w.deps, s, { approve: true });
    const lines = w.files["film/lines.json"];
    await runFilm(w.deps, s, { change: "add ramps" });
    expect(s.chat!.map((c) => [c.gate, c.note])).toEqual([["look", "bigger crane"], ["video", "add ramps"]]);
    expect(w.files["film/lines.json"]).toBe(lines);
    expect(w.voiced).toHaveLength(1);
  });
  it("shows a note once when the drawing it asked for also needed a file name repair", async () => {
    const w = world({ ai: (r) => (r.step === "look" ? answered(r.prompt.includes("could not copy film/") ? "renamed it" : "made the crane bigger") : undefined) });
    const s = newFilmState(brief, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    const said = ["shots/_fix.js has a name that is not allowed."];
    w.deps.copyProblem = async () => said.shift() ?? null;
    await runFilm(w.deps, s, { notes: "bigger crane" });
    expect(s.chat).toEqual([{ gate: "look", note: "bigger crane", reply: "made the crane bigger" }]);
  });

  it("adds nothing for a run that failed, and keeps the last 30", async () => {
    let broken = false;
    const w = world({ ai: (r) => (r.step === "change" ? (broken ? { ok: false, limit: false, message: "no", usd: 0 } : answered("ok")) : undefined) });
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    for (let i = 0; i < 31; i++) await runFilm(w.deps, s, { change: `change ${i}` });
    expect(s.chat).toHaveLength(30);
    expect(s.chat![0]!.note).toBe("change 1");
    broken = true;
    await runFilm(w.deps, s, { change: "lost" });
    expect(s.chat!.at(-1)!.note).toBe("change 30");
  });
});

describe("the subject model check", () => {
  const open3d: FilmBrief = { ...brief, style: "anything-3d" };
  it("a look drawing that did not use the picked model fails with the reason and sets no gate", async () => {
    const w = world();
    w.deps.kit = 2;
    w.deps.subjectCheck = async () => "The film does not use the subject model you picked.";
    const s = newFilmState(open3d, { reviewFrames: true });
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toEqual({ status: "failed", message: "The film does not use the subject model you picked. Retry checks the same drawing again, free." });
    expect(s.gate).toBeNull();
  });
  it("Retry after a failed check re-checks the same look drawing without paying for a new one", async () => {
    const w = world();
    w.deps.kit = 2;
    let fail = true;
    w.deps.subjectCheck = async () => (fail ? "The film does not use the subject model you picked." : null);
    const s = newFilmState(open3d, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    const drawn = steps(w.runs).filter((x) => x === "look").length;
    fail = false;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(steps(w.runs).filter((x) => x === "look").length).toBe(drawn);
  });
  it("a second failure on the same drawing says the next Retry redraws and costs money, and it does", async () => {
    const w = world();
    w.deps.kit = 2;
    w.deps.subjectCheck = async () => "Most of the subject model is hidden.";
    const s = newFilmState(open3d, { reviewFrames: true });
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    const drawn = steps(w.runs).filter((x) => x === "look").length;
    expect(await runFilm(w.deps, s)).toEqual({ status: "failed", message: "Most of the subject model is hidden. It failed again on the same drawing, so Retry now redraws this step with the AI, which costs money." });
    expect(steps(w.runs).filter((x) => x === "look").length).toBe(drawn);
    expect(await runFilm(w.deps, s)).toEqual({ status: "failed", message: "Most of the subject model is hidden. Retry checks the same drawing again, free." });
    expect(steps(w.runs).filter((x) => x === "look").length).toBeGreaterThan(drawn);
  });
  it("Retry after a failed full drawing check re-checks without a new build run", async () => {
    const w = world();
    w.deps.kit = 2;
    let fail = true;
    w.deps.subjectCheck = async () => (fail ? "Most of the subject model is hidden." : null);
    const s = newFilmState(open3d);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    const built = steps(w.runs).filter((x) => x === "build").length;
    fail = false;
    await runFilm(w.deps, s);
    expect(steps(w.runs).filter((x) => x === "build").length).toBe(built);
    expect(s.done).toContain("build");
    expect(s.subjectFail).toBeUndefined();
  });
  it("a drawing that used it reaches the look gate", async () => {
    const w = world();
    w.deps.kit = 2;
    let checks = 0;
    w.deps.subjectCheck = async () => { checks++; return null; };
    const s = newFilmState(open3d, { reviewFrames: true });
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "waiting", gate: "look" });
    expect(checks).toBe(1);
  });
  it("the full drawing is checked too", async () => {
    const w = world();
    w.deps.kit = 2;
    w.deps.subjectCheck = async () => "Most of the subject model is hidden.";
    const s = newFilmState(open3d);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toEqual({ status: "failed", message: "Most of the subject model is hidden. Retry checks the same drawing again, free." });
    expect(s.done).not.toContain("build");
  });
});

describe("a big saved chat starts a fresh session", () => {
  const open3d: FilmBrief = { ...brief, style: "anything-3d" };
  /** A film at the look step of a drawing that already has a session and a saved chat of this price. */
  const drawn = (b: FilmBrief, o: { reloadUsd?: number; open?: "look" } = {}) => {
    const w = world();
    const s = newFilmState(b);
    s.done = ["treatment", "voice"];
    s.session = "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e00";
    if (o.reloadUsd !== undefined) s.reloadUsd = o.reloadUsd;
    if (o.open) s.open = o.open;
    s.voice = { durations: { n01: 2 }, words: { n01: [] }, warnings: [] } as unknown as FilmState["voice"];
    return { w, s };
  };
  const lookRun = async (x: ReturnType<typeof drawn>) => { await runFilm(x.w.deps, x.s).catch(() => undefined); return x.w.runs.find((r) => r.step === "look" || r.step === "build"); };

  it("starts anew above the limit, with the handoff, and not at the limit", async () => {
    const big = await lookRun(drawn(open3d, { reloadUsd: BIG_CHAT_USD + 0.01 }));
    expect(big).toMatchObject({ session: { resume: false }, keepWork: true });
    expect(big!.session.id).not.toBe("0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e00");
    expect(big!.prompt).toContain("in one reply");
    expect(big!.prompt).toContain("new session");
    const edge = await lookRun(drawn(open3d, { reloadUsd: BIG_CHAT_USD }));
    expect(edge!.session).toMatchObject({ id: "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e00", resume: true });
  });

  it("keeps the session when the size is not known", async () => {
    expect((await lookRun(drawn(open3d)))!.session.resume).toBe(true);
  });

  it("a run cut off part way with a big chat starts anew and is not told it was stopped", async () => {
    const r = await lookRun(drawn(open3d, { reloadUsd: 1.4, open: "look" }));
    expect(r!.session.resume).toBe(false);
    expect(r!.prompt).not.toContain("You were stopped part way");
  });

  it("leaves other films alone: another style, and kit 1", async () => {
    const plain = drawn(brief, { reloadUsd: 1.4 });
    plain.s.drawing = true; // this style draws in its own session already
    expect((await lookRun(plain))!.session.resume).toBe(true);
    const old = drawn(open3d, { reloadUsd: 1.4 });
    delete old.s.kit;
    expect((await lookRun(old))!.session.resume).toBe(true);
  });
});

describe("the script editor", () => {
  const found = [{ line: "n01", wrong: "nothing to wait for", show: "This man is about to swallow both." }];
  const ok = (text?: string) => ({ ok: true as const, usd: 0.1, usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheCreationTokens: 4, costUsdEquiv: 0.1 }, turns: 1, ...(text !== undefined && { text }) });
  const edited = (ai: Parameters<typeof world>[0] extends infer O ? O extends { ai?: infer F } ? F : never : never) => {
    const w = world({ ai });
    w.deps.editScript = true;
    return w;
  };

  it("a fresh AI reads the script, and the writer applies its edits before the owner sees it", async () => {
    const w = edited((r) => (r.step === "review" ? ok(JSON.stringify(found)) : undefined));
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "review", "treatment"]);
    expect(w.runs[1]).toMatchObject({ seed: "script", search: false, keepWork: false, session: { resume: false } });
    expect(w.runs[1]!.session.id).not.toBe(w.runs[0]!.session.id);
    expect(w.runs[1]!.inputs["lines.json"]).toContain("Hi.");
    expect(w.runs[2]).toMatchObject({ search: false, session: { id: w.runs[0]!.session.id, resume: true } });
    expect(w.runs[2]!.prompt).toContain("This man is about to swallow both.");
    expect(s.scriptEdit).toBe("done");
  });

  it("a ladder's editor also reads the turns, and judges it by the ladder's own checks", async () => {
    const w = edited((r) => (r.step === "review" ? ok("[]") : undefined));
    w.files["film/TURNS.json"] = '{"turns":[]}';
    await runFilm(w.deps, newFilmState({ ...brief, shape: "ladder" }));
    expect(w.runs[1]).toMatchObject({ prompt: ladderReviewPrompt, inputs: { "turns.json": '{"turns":[]}' } });
    const plain = edited((r) => (r.step === "review" ? ok("[]") : undefined));
    await runFilm(plain.deps, newFilmState(brief));
    expect(plain.runs[1]!.prompt).toBe(scriptReviewPrompt);
    expect(plain.runs[1]!.inputs).not.toHaveProperty("turns.json");
  });

  it("a script the editor passes, or an editor that fails, goes to the owner unchanged", async () => {
    for (const answer of [ok("[]"), ok("no idea"), { ok: false as const, limit: false as const, message: "boom", noSession: false, usd: 0 }]) {
      const w = edited((r) => (r.step === "review" ? answer : undefined));
      expect(await runFilm(w.deps, newFilmState(brief))).toMatchObject({ status: "waiting", gate: "treatment" });
      expect(steps(w.runs)).toEqual(["treatment", "review"]);
    }
  });

  it("keeps how the script check went, and tells the owner when it gave no answer instead of calling the script checked", async () => {
    const cases = [
      { answer: ok("[]"), status: "passed" },
      { answer: ok("no idea"), status: "malformed" },
      { answer: { ok: false as const, limit: false as const, message: "boom", noSession: false, usd: 0 }, status: "failed" },
      { answer: { ok: false as const, limit: false as const, message: "Claude Code took too long and was stopped.", usd: 0 }, status: "timed-out" },
    ];
    for (const { answer, status } of cases) {
      const w = edited((r) => (r.step === "review" ? answer : undefined));
      const s = newFilmState(brief);
      await runFilm(w.deps, s);
      expect(s.scriptCheck?.status).toBe(status);
      if (status === "passed") expect(ownerWarnings(s)).toEqual([]);
      else expect(ownerWarnings(s).join()).toContain(`The script check gave no answer (${status}`);
    }
    const w = edited((r) => (r.step === "review" ? ok(JSON.stringify(found)) : undefined));
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    expect(s.scriptCheck?.status).toBe("found");
  });

  it("keeps the script check's warning through the render, beside the render's own warnings, for the finished film's page", async () => {
    const w = edited((r) => (r.step === "review" ? ok("not json") : undefined));
    w.deps.render = async () => ({ finalPath: "final.mp4", failures: [], warnings: ["assets/a.glb: no source given."] });
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done" });
    expect(s.warnings).toEqual(["assets/a.glb: no source given."]);
    const result = [...ownerWarnings(s)];
    expect(result).toEqual(["assets/a.glb: no source given.", expect.stringContaining("The script check gave no answer (malformed")]);
    const shown = filmWarnings({ status: "succeeded", result: { warnings: result } });
    const html = renderToStaticMarkup(createElement(FilmWarnings, { warnings: shown }));
    expect(html).toContain("Check before publishing");
    expect(html).toContain("The script check gave no answer (malformed");
    expect(html).toContain("assets/a.glb: no source given.");
  });

  it("a usage limit while applying the edits resumes with them: no new research, no second editor", async () => {
    const resumeAt = new Date("2026-11-30T10:00:00Z");
    const w = edited((r, n) => (r.step === "review" ? ok(JSON.stringify(found)) : n === 3 ? { ok: false, limit: true, resumeAt, usd: 0 } : undefined));
    const s = newFilmState(brief);
    expect(await runFilm(w.deps, s)).toEqual({ status: "paused", until: resumeAt });
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(steps(w.runs)).toEqual(["treatment", "review", "treatment", "treatment"]);
    expect(w.runs[3]!.search).toBe(false);
  });

  it("the owner's own notes are not edited over, and a riddle is left alone", async () => {
    const w = edited((r) => (r.step === "review" ? ok(JSON.stringify(found)) : undefined));
    const s = newFilmState(brief);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { notes: "Use my first line" });
    expect(steps(w.runs)).toEqual(["treatment", "review", "treatment", "treatment"]);
    const r = edited(() => undefined);
    await runFilm(r.deps, newFilmState({ ...brief, shape: "riddle" }));
    expect(steps(r.runs)).not.toContain("review");
  });
});

describe("storyboard films (new Cutaway 3D)", () => {
  const cutaway: FilmBrief = { topic: "How a call crosses the ocean", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
  const shot = { id: "s01", line: "n01", type: "cutaway", place: "seabed", shows: "a cable", startState: "cable dark", action: "light pulses", endState: "light arrives", moves: ["flow"], causes: "light moves", parts: ["cable"], newParts: [], headline: "", labels: ["Glass"], learns: "light carries the call" };
  const board = (shots = [shot]) => JSON.stringify({ world: { who: "a caller", start: "home", end: "abroad", places: "seabed" }, shots });
  const fault = '[{"line":"s01","wrong":"a phone under water","show":"put it on land"}]';
  const ok = (text?: string) => ({ ok: true as const, usd: 0.1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.1 }, turns: 1, ...(text !== undefined && { text }) });
  /** The script's own editor finds nothing; the storyboard check answers with `said`. */
  const make = (said = "[]", ai?: (r: AiRequest, n: number) => Awaited<ReturnType<FilmDeps["ai"]>> | undefined) => {
    const w = world({ ai: (r, n) => ai?.(r, n) ?? (r.inputs["storyboard.json"] ? ok(said) : undefined), files: { "film/STORYBOARD.json": board() } });
    w.deps.partNames = ["cable"];
    return w;
  };
  const names = (runs: AiRequest[]) => runs.map((r) => (r.inputs["storyboard.json"] ? "board-check" : r.step));

  it("is asked for on a new cutaway film only, never on a language version", () => {
    expect(newFilmState(cutaway)).toMatchObject({ storyboard: true, reviewFrames: true });
    expect(newFilmState(brief)).not.toHaveProperty("storyboard");
    expect(newFilmState({ ...cutaway, source: { videoId: "x" } })).not.toHaveProperty("storyboard");
  });

  it("writes the storyboard in its own session after the script, has it checked, and stops for the script", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check"]);
    expect(w.runs[1]).toMatchObject({ seed: "film", search: false, session: { resume: false } });
    expect(w.runs[1]!.session.id).not.toBe(w.runs[0]!.session.id);
    expect(w.runs[1]!.prompt).toContain("film/REFS.md");
    expect(w.runs[1]!.prompt).not.toContain("This is a new session and you have read nothing yet");
    expect(s).toMatchObject({ board: "done", session: w.runs[0]!.session.id });
    expect(s.rows.map((r) => r.step)).toContain("storyboard check");
  });

  it("gives the storyboard the places of the index and checks a shot's place against them", async () => {
    const w = make();
    w.deps.places = [{ name: "kitchen", for: "a home kitchen counter", ready: true, sides: [], parts: [] }];
    w.files["film/STORYBOARD.json"] = JSON.stringify({ topic: "machine", world: { who: "a cook", start: "home", end: "home", places: "kitchen" }, shots: [{ ...shot, kind: "place", place: "moon" }] });
    await runFilm(w.deps, newFilmState(cutaway));
    expect(w.runs[1]!.prompt).toContain("  - kitchen (drawn in full): a home kitchen counter");
    expect(w.runs.slice(2).some((r) => r.step === "board" && r.prompt.includes('s01 is in "moon", which is not a place: give one of kitchen'))).toBe(true);
  });

  it("checks a process's path against the place parts it was given", async () => {
    const w = make();
    w.deps.places = [{ name: "kitchen", for: "a counter", ready: true, sides: [], parts: ["counter"] }];
    w.files["film/STORYBOARD.json"] = JSON.stringify({ topic: "a tap", world: { who: "a cook", start: "home", end: "home", places: "kitchen" }, processes: [{ name: "supply", what: "water", through: ["kitchen/counter"] }], shots: [{ ...shot, kind: "place", place: "kitchen" }] });
    await runFilm(w.deps, newFilmState(cutaway));
    expect(w.runs.filter((r) => r.step === "board").some((r) => r.prompt.includes("which is not an object"))).toBe(false);
  });

  it("repairs once when the check finds a fault, and names a line that has no shot", async () => {
    const w = make(fault);
    await runFilm(w.deps, newFilmState(cutaway));
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check", "board", "board-check"]);
    expect(w.runs[3]!.prompt).toContain("a phone under water");

    const short = make("[]", (r) => {
      if (r.step === "board" && r.prompt.includes("line n02 has no shot")) short.files["film/STORYBOARD.json"] = board([shot, { ...shot, id: "s02", line: "n02" }]);
      return undefined;
    });
    short.files["film/lines.json"] = '[{"id":"n01","text":"Hi."},{"id":"n02","text":"Bye."}]';
    expect(await runFilm(short.deps, newFilmState(cutaway))).toMatchObject({ status: "waiting" });
    expect(names(short.runs)).toEqual(["treatment", "board", "board-check", "board"]);
  });

  it("never buys the research or the check twice, and keeps the research session when the storyboard run fails", async () => {
    let fail = true;
    const w = make(fault, (r) => (r.step === "board" && fail ? { ok: false, limit: false, notStarted: true, message: "over the limit", usd: 0 } : undefined));
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed", message: "over the limit" });
    expect(s.session).toBe(w.runs[0]!.session.id);
    fail = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting" });
    expect(names(w.runs)).toEqual(["board", "board-check", "board", "board-check"]);

    let paused = true;
    const p = make(fault, (r) => (r.step === "board" && r.prompt.includes("a phone under water") && paused ? { ok: false, limit: true, resumeAt: new Date(0), usd: 0 } : undefined));
    const ps = newFilmState(cutaway);
    expect(await runFilm(p.deps, ps)).toMatchObject({ status: "paused" });
    paused = false;
    p.runs.length = 0;
    await runFilm(p.deps, ps);
    expect(names(p.runs)).toEqual(["board", "board-check"]);
    expect(p.runs[0]!.session.resume).toBe(true);
  });

  it("writes the storyboard again after the owner changes the script, in the research session first", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    const research = w.runs[0]!.session.id, firstBoard = w.runs[1]!.session.id;
    w.runs.length = 0;
    await runFilm(w.deps, s, { notes: "Shorter hook" });
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check"]);
    expect(w.runs[0]!.session).toEqual({ id: research, resume: true });
    expect(w.runs[1]!.session.id).not.toBe(firstBoard);
  });

  it("fact-checks the how-it-works notes and keeps the fixes for the owner", async () => {
    const wrong = { line: "facts", wrong: "the coils spin", show: "the shell spins round the fixed coils" };
    const w = make(JSON.stringify([wrong]), (r) => (r.inputs["earlier.json"] ? ok('[{"was":"f1","line":"facts","fixed":"REFS.md now says the shell spins"}]') : undefined));
    w.files["film/REFS.md"] = "the coils spin";
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    const check = w.runs.find((r) => r.inputs["storyboard.json"])!;
    expect(check.inputs).toMatchObject({ "refs.md": "the coils spin", "facts.md": expect.any(String) });
    expect(w.runs.filter((r) => r.step === "board")[1]!.prompt).toContain("the coils spin");
    expect(s.boardFacts).toEqual([wrong]);
  });

  it("stops, and checks later, when the storyboard check is refused before it starts", async () => {
    let refuse = true;
    const w = make("[]", (r) => (r.inputs["storyboard.json"] && refuse ? { ok: false, limit: false, notStarted: true, message: "over the limit", usd: 0 } : undefined));
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed", message: "over the limit" });
    refuse = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["board-check"]);
  });

  it("never counts a storyboard check that gave no answer as passed: it stops, keeps why, and Run again checks again", async () => {
    const answers: Array<{ said: Awaited<ReturnType<FilmDeps["ai"]>>; status: string }> = [
      { said: ok("I think it is fine."), status: "malformed" },
      { said: ok(), status: "malformed" },
      { said: { ok: false, limit: false, message: "the engine crashed", usd: 0.05 }, status: "failed" },
      { said: { ok: false, limit: false, message: "Claude Code took too long and was stopped.", usd: 0.05 }, status: "timed-out" },
    ];
    for (const { said, status } of answers) {
      let broken = true;
      const w = make("[]", (r) => (r.inputs["storyboard.json"] && broken ? said : undefined));
      const s = newFilmState(cutaway);
      const out = await runFilm(w.deps, s);
      expect(out).toMatchObject({ status: "failed" });
      expect("message" in out && out.message).toContain(`The storyboard check gave no answer (${status}`);
      expect("message" in out && out.message).toContain("Run again checks it again, which costs money");
      expect(s.board).toBe("checking");
      expect(s.boardCheck?.first?.status).toBe(status);
      broken = false;
      w.runs.length = 0;
      expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
      expect(names(w.runs)).toEqual(["board-check"]);
      expect(s.boardCheck?.first?.status).toBe("passed");
    }
  });

  it("pauses at a usage limit in the storyboard check and buys it once when it goes on", async () => {
    let limited = true;
    const w = make("[]", (r) => (r.inputs["storyboard.json"] && limited ? { ok: false, limit: true, resumeAt: new Date(0), usd: 0 } : undefined));
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "paused" });
    expect(s.boardCheck?.first).toBeUndefined();
    limited = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting" });
    expect(names(w.runs)).toEqual(["board-check"]);
  });

  it("checks the fixed storyboard again, and keeps what is still wrong apart from what was put right", async () => {
    const phone = { line: "s01", wrong: "a phone under water", show: "put it on land" };
    const cable = { line: "s01", wrong: "the cable floats", show: "lay it on the seabed" };
    const w = make(JSON.stringify([phone, cable]), (r) => (r.inputs["earlier.json"] ? ok(JSON.stringify([{ ...phone, wrong: "A phone under water " }, { was: "f2", fixed: "the cable lies on the seabed" }])) : undefined));
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check", "board", "board-check"]);
    const recheck = w.runs[4]!;
    expect(JSON.parse(recheck.inputs["earlier.json"]!)).toEqual([{ id: "f1", ...phone }, { id: "f2", ...cable }]);
    expect(recheck.prompt).toContain('"was"');
    expect(recheck.prompt).toContain("Answer one item for every id");
    expect(recheck.prompt).toContain("input/earlier.json");
    expect(recheck.inputs["storyboard.json"]).toBeDefined();
    expect(s.boardCheck).toMatchObject({ first: { status: "found" }, fix: [phone, cable], after: { status: "found" }, fixed: [cable], unsure: [] });
    expect(s.boardOpen).toEqual([{ ...phone, wrong: "A phone under water " }]);
    expect(s.board).toBe("done");
    expect(s.rows.map((r) => r.step)).toEqual(expect.arrayContaining(["storyboard check", "storyboard recheck"]));
  });

  it("calls nothing put right when the recheck reports it again, and fixes only once", async () => {
    const wrong = { line: "facts", wrong: "the coils spin", show: "the shell spins round the fixed coils" };
    const w = make(JSON.stringify([wrong]));
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    expect(names(w.runs).filter((n) => n === "board")).toHaveLength(2); // the storyboard and its one fix: never a second
    expect(s.boardOpen).toEqual([wrong]);
    expect(s.boardFacts).toEqual([]);
  });

  it("stops when the recheck gives no answer, and Run again asks only the recheck, never a second fix", async () => {
    let broken = true;
    const w = make(fault, (r) => (r.inputs["earlier.json"] ? (broken ? ok("not json") : ok('[{"was":"f1","fixed":"done"}]')) : undefined));
    const s = newFilmState(cutaway);
    const out = await runFilm(w.deps, s);
    expect(out).toMatchObject({ status: "failed" });
    expect("message" in out && out.message).toContain("The check of the fixed storyboard gave no answer (malformed");
    expect(s.boardCheck?.after?.status).toBe("malformed");
    broken = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["board-check"]);
    expect(s.boardOpen).toEqual([]);
  });

  it("asks no recheck when the check found nothing and only the app's own notes were fixed", async () => {
    const w = make("[]");
    w.files["film/lines.json"] = '[{"id":"n01","text":"Hi."},{"id":"n02","text":"Bye."}]';
    const fixed = board([shot, { ...shot, id: "s02", line: "n02" }]);
    w.deps.ai = ((inner) => async (r: AiRequest) => { const got = await inner(r); if (r.step === "board" && r.prompt.includes("line n02 has no shot")) w.files["film/STORYBOARD.json"] = fixed; return got; })(w.deps.ai);
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting" });
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check", "board"]);
    expect(s.boardCheck?.fix).toEqual([]);
  });

  it("never buys the second check when the fix leaves a fault that fails the film, and Run again fixes once more, then checks once", async () => {
    let fixes = 0;
    const w = make(fault, (r) => {
      if (r.step === "board" && r.prompt.includes("found these faults") && ++fixes === 2) w.files["film/STORYBOARD.json"] = board([shot, { ...shot, id: "s02", line: "n02" }]);
      return r.inputs["earlier.json"] ? ok('[{"was":"f1","fixed":"done"}]') : undefined;
    });
    w.files["film/lines.json"] = '[{"id":"n01","text":"Hi."},{"id":"n02","text":"Bye."}]';
    const s = newFilmState(cutaway);
    const out = await runFilm(w.deps, s);
    expect(out).toMatchObject({ status: "failed" });
    expect("message" in out && out.message).toContain("line n02 has no shot");
    expect(names(w.runs)).toEqual(["treatment", "board", "board-check", "board"]); // no second check bought
    expect(s.boardCheck?.after).toBeUndefined();
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["board", "board-check"]); // one more fix, then exactly one second check
    expect(w.runs[1]!.inputs["earlier.json"]).toBeDefined();
    expect(s.boardCheck).toMatchObject({ after: { status: "passed" }, fixed: [JSON.parse(fault)[0]] });
  });

  it("calls a reworded fault on the same shot unsure, never put right, and still shows it", async () => {
    const phone = { line: "facts", wrong: "the coils spin", show: "the shell spins" };
    const reworded = { line: "facts", wrong: "it says the coils turn", show: "the shell turns" };
    const w = make(JSON.stringify([phone]), (r) => (r.inputs["earlier.json"] ? ok(JSON.stringify([reworded])) : undefined));
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    expect(s.boardCheck).toMatchObject({ fixed: [], unsure: [phone] });
    expect(s.boardOpen).toEqual([reworded, { ...phone, wrong: "Maybe still wrong: the coils spin" }]);
    expect(s.boardFacts).toEqual([]);
  });

  it("never calls an earlier fault put right when the check of the fix says nothing of it, and still shows it", async () => {
    // 2026-12-22, the brake film: the check of the fix answered with no ids at all.
    const pedal = { line: "s02", kind: "place", wrong: "the pedal and the wheel brake share one wide picture", show: "keep to the wheel" };
    const w = make(JSON.stringify([pedal]), (r) => (r.inputs["earlier.json"] ? ok("[]") : undefined));
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(s.boardCheck).toMatchObject({ after: { status: "passed" }, fixed: [], unsure: [pedal] });
    expect(s.boardOpen).toEqual([{ ...pedal, wrong: "Maybe still wrong: the pedal and the wheel brake share one wide picture" }]);
  });

  it("gives the fix the check's faults by the ids the next check judges them by, the app's notes apart, and the picture rules over any suggestion", async () => {
    const pedal = { line: "s02", kind: "place", wrong: "the pedal and the wheel brake share one wide picture", show: "keep to the wheel" };
    const w = make(JSON.stringify([pedal]));
    w.files["film/lines.json"] = '[{"id":"n01","text":"Hi."},{"id":"n02","text":"Bye."}]';
    const fixed = board([shot, { ...shot, id: "s02", line: "n02" }]);
    w.deps.ai = ((inner) => async (r: AiRequest) => { const got = await inner(r); if (r.step === "board" && r.prompt.includes("line n02 has no shot")) w.files["film/STORYBOARD.json"] = fixed; return got; })(w.deps.ai);
    const s = newFilmState(cutaway);
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    const fix = w.runs.filter((r) => r.step === "board")[1]!.prompt;
    expect(fix).toContain("- f1, s02: the pedal and the wheel brake share one wide picture -> keep to the wheel");
    expect(fix).toContain("- storyboard: film/STORYBOARD.json: line n02 has no shot");
    expect(fix).toContain(SHOT_RULES);
    expect(fix).toContain("only a suggestion");
    expect(JSON.parse(w.runs.find((r) => r.inputs["earlier.json"])!.inputs["earlier.json"]!)).toEqual([{ id: "f1", ...pedal }]);
  });

  it("reads what an older film's storyboard check found, without buying it again", async () => {
    const phone = { line: "s01", wrong: "a phone under water", show: "put it on land" };
    const w = make("[]");
    const s = Object.assign(newFilmState(cutaway), { board: "checking" as const, boardFound: [phone], session: "x" });
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
    expect(names(w.runs)).toEqual(["board", "board-check"]); // its fix, then the recheck: the first check is not bought again
    expect(JSON.parse(w.runs[1]!.inputs["earlier.json"]!)).toEqual([{ id: "f1", ...phone }]);
    expect(s).not.toHaveProperty("boardFound");
  });

  describe("a ladder", () => {
    const ladder: FilmBrief = { ...cutaway, shape: "ladder", niche: "objects", seconds: [60, 90] };
    const ids = ["n01", "n02", "n03", "n04", "n05", "n06", "n07"];
    const TURNS = JSON.stringify({ turns: [2, 4, 6].map((n) => ({ line: `n0${n}`, problem: `p${n}`, fix: `f${n}`, fixLine: `n0${n + 1}`, leaves: `w${n}` })), payoff: "A cable." });
    const good = board(ids.map((line, i) => ({ ...shot, id: `s0${i + 1}`, line })));
    // The fix of line n03 jumps away from the break.
    const reset = board(ids.map((line, i) => ({ ...shot, id: `s0${i + 1}`, line, ...(line === "n03" && { jump: "a new cable" }) })));
    const makeLadder = (text: string, said?: string, ai?: Parameters<typeof make>[1]) => {
      const w = make(said, ai);
      Object.assign(w.files, { "film/lines.json": JSON.stringify(ids.map((id, i) => ({ id, text: `Line ${i + 1}.` }))), "film/TURNS.json": TURNS, "film/STORYBOARD.json": text });
      return w;
    };
    const boards = (runs: AiRequest[]) => runs.filter((r) => r.step === "board" || r.inputs["storyboard.json"]);

    it("gives the storyboard and both its checks the turns", async () => {
      const w = makeLadder(good, fault);
      expect(await runFilm(w.deps, newFilmState(ladder))).toMatchObject({ status: "waiting", gate: "treatment" });
      const [task, first, fix, after] = boards(w.runs);
      expect(task!.prompt).toContain("This film is a ladder");
      expect(first!.prompt.startsWith(storyboardReviewPrompt + LADDER_CHECK)).toBe(true);
      expect(JSON.parse(first!.inputs["turns.json"]!)).toEqual(JSON.parse(TURNS));
      expect(fix!.prompt).toContain("keep film/TURNS.json agreeing");
      expect(after!.prompt.startsWith(storyboardRecheckPrompt + LADDER_CHECK)).toBe(true);
      expect(after!.inputs["turns.json"]).toBeDefined();
    });

    it("sends the turns' notes to the one fix round, buys no second check for them, and never fails the film on them", async () => {
      const w = makeLadder(reset); // the fix leaves the jump
      const s = newFilmState(ladder);
      expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "treatment" });
      expect(names(w.runs)).toEqual(["treatment", "board", "board-check", "board"]);
      expect(w.runs[3]!.prompt).toContain("- storyboard: film/STORYBOARD.json: s03 jumps between the break (s02) and its fix (s03)");
      expect(s.board).toBe("done");
    });

    it("draws the storyboard as for any other film when TURNS.json is gone or cannot be read", async () => {
      for (const text of [null, "not json"]) {
        const w = makeLadder(reset);
        const read = w.deps.readWork;
        let reads = 0;
        w.deps.readWork = async (rel) => (rel === "film/TURNS.json" && ++reads > 1 ? text : read(rel)); // there for the script's own check
        // That check runs once more after the storyboard, and it stops the film as before.
        expect(await runFilm(w.deps, newFilmState(ladder))).toMatchObject({ status: "failed", message: expect.stringMatching(/^film\/TURNS\.json is /) });
        expect(names(w.runs)).toEqual(["treatment", "board", "board-check"]);
        expect(w.runs[1]!.prompt).not.toContain("TURNS.json");
        expect(w.runs[2]!.prompt.startsWith(storyboardReviewPrompt)).toBe(true);
        expect(w.runs[2]!.prompt).not.toContain(LADDER_CHECK);
        expect(w.runs[2]!.inputs).not.toHaveProperty("turns.json");
      }
    });

    it("changes nothing for a film of another shape, even with a TURNS.json beside it", async () => {
      const w = make(fault);
      w.files["film/TURNS.json"] = TURNS;
      await runFilm(w.deps, newFilmState(cutaway));
      for (const r of boards(w.runs)) {
        expect(r.prompt).not.toMatch(/TURNS\.json|This film is a ladder/);
        expect(r.inputs).not.toHaveProperty("turns.json");
      }
    });
  });

  it("leaves a film without the flag as it was", async () => {
    const w = world();
    const s = newFilmState(cutaway);
    delete s.storyboard;
    await runFilm(w.deps, s);
    expect(w.runs.map((r) => r.step).filter((x) => x !== "review")).toEqual(["treatment"]);
    expect(w.runs.map((r) => r.prompt).join()).not.toContain("STORYBOARD");
  });
});

describe("storyboard films: stills, then movement", () => {
  const cutaway: FilmBrief = { topic: "How a call crosses the ocean", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
  const shot = (id: string) => ({ id, line: id.replace("s", "n"), type: "cutaway", place: "seabed", shows: "a cable", startState: "cable dark", action: "light pulses", endState: "light arrives", moves: ["flow"], causes: "light moves", parts: ["cable"], newParts: [], headline: "", labels: ["Glass"], learns: "light carries the call" });
  const ok = (text?: string) => ({ ok: true as const, usd: 0.1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.1 }, turns: 1, ...(text !== undefined && { text }) });
  const fault = (id: string) => JSON.stringify([{ line: id, wrong: "loose part", show: "fix it" }]);
  /** `stills` and `motion` answer the two picture checks, in turn. */
  function make(o: { stills?: string[]; motion?: string[] } = {}) {
    const stills = [...(o.stills ?? [])], motion = [...(o.motion ?? [])];
    const w = world({
      ai: (r) => (r.prompt.includes("one still picture per shot") ? ok(stills.shift() ?? "[]") : r.prompt.includes("three pictures of each shot") ? ok(motion.shift() ?? "[]") : r.seed === "review" || r.inputs["storyboard.json"] ? ok("[]") : undefined),
      // One short line to a shot: too short for any on-screen text.
      files: { "film/lines.json": JSON.stringify(["n01", "n02", "n03"].map((id) => ({ id, text: "Hi." }))), "film/ANSWER.json": '{"answer":"n03"}', "film/STORYBOARD.json": JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, shots: [shot("s01"), shot("s02"), shot("s03")] }) },
    });
    const seen = { stills: [] as (string[] | undefined)[], motion: [] as (string[] | undefined)[], compared: [] as number[][], framed: [] as number[][] };
    Object.assign(w.deps, {
      voice: async () => ({ durations: { n01: 1, n02: 1, n03: 1 }, words: { n01: [], n02: [], n03: [] }, warnings: [], spentMicroUsd: 0 }),
      partNames: ["cable"],
      reviewSheet: async () => { throw new Error("a storyboard film is checked by shot"); },
      shotStills: async () => [1, 2, 3],
      stillsSheet: async (only?: string[]) => { seen.stills.push(only); return true; },
      motionSheet: async (only?: string[]) => { seen.motion.push(only); return true; },
      builtLook: async (times: number[]) => { seen.compared.push(times); return true; },
      frames: async (times: number[]) => { seen.framed.push(times); return times.map((t) => `frame_${t}.jpg`); },
    });
    return { ...w, seen };
  }
  const run = (w: ReturnType<typeof make>) => w.runs.map((r) => (r.prompt.includes("one still picture per shot") ? "stills-check" : r.prompt.includes("three pictures of each shot") ? "motion-check" : r.step));
  const toStills = async (w: ReturnType<typeof make>) => {
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    w.runs.length = 0;
    const out = await runFilm(w.deps, s, { approve: true });
    return { s, out };
  };

  it("draws stills in a new session and shows the owner one per shot", async () => {
    const w = make();
    const { s, out } = await toStills(w);
    expect(out).toEqual({ status: "waiting", gate: "look", files: ["frame_1.jpg", "frame_2.jpg", "frame_3.jpg"] });
    expect(run(w)).toEqual(["look", "stills-check"]);
    expect(w.runs[0]!.session.resume).toBe(false);
    expect(w.runs[0]!.prompt).toContain("s01: no headline and no label"); // a 1 s line
    expect(s.lookTimes).toEqual([1, 2, 3]);
  });

  it("redraws and rechecks only the faulty shot, at most once", async () => {
    const two = JSON.stringify(["s01", "s02"].map((line) => ({ line, wrong: "loose part", show: "fix it" })));
    const w = make({ stills: [two, fault("s02"), "[]"] });
    await toStills(w);
    expect(run(w)).toEqual(["look", "stills-check", "look", "stills-check"]);
    expect(w.seen.stills).toEqual([undefined, ["s01", "s02"]]);
  });

  it("redraws the movement at most once", async () => {
    // the first redraw clears one of two faults, so only the round limit can stop a second one
    const two = JSON.stringify(["s02", "s03"].map((line) => ({ line, wrong: "loose part", show: "fix it" })));
    const w = make({ motion: [two, fault("s03"), "[]"] });
    const { s } = await toStills(w);
    await runFilm(w.deps, s, { approve: true });
    expect(w.runs.filter((r) => r.step === "build" && r.prompt.includes("A viewer with the sound off watched the shots"))).toHaveLength(1);
    expect(s.motionLeft).toHaveLength(1);
  });

  it("draws again on Run again when the stills page cannot be read", async () => {
    const w = make();
    let broken = true;
    w.deps.shotStills = async () => {
      if (broken) throw new KnownFailure("The shots' times cannot be read from the film's page.");
      return [1, 2, 3];
    };
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "failed" });
    broken = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(run(w)).toEqual(["look", "stills-check"]);
  });

  it("sends the owner's note on the stills to a new session", async () => {
    const w = make();
    const { s } = await toStills(w);
    w.runs.length = 0;
    await runFilm(w.deps, s, { notes: "s02: the phone should be on land" });
    expect(w.runs[0]).toMatchObject({ step: "look", session: { resume: false } });
    expect(w.runs[0]!.inputs["notes.md"]).toContain("s02");
  });

  it("then adds movement, compares at the same moments, and checks the movement", async () => {
    const w = make({ motion: [fault("s03"), fault("s03")] });
    const { s } = await toStills(w);
    w.runs.length = 0;
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "done" });
    expect(run(w)).toEqual(["build", "review", "motion-check", "build", "motion-check"]);
    expect(w.runs[0]!.prompt).toContain("do not change film/look.js");
    expect(w.runs[0]!.session.resume).toBe(false);
    expect(w.seen.compared).toEqual([[1, 2, 3]]);
    expect(w.seen.motion).toEqual([undefined, ["s03"]]);
    expect(s.motionLeft?.[0]).toContain("s03");
  });
});

describe("storyboard films: every object is built and passed before any picture", () => {
  const cutaway: FilmBrief = { topic: "How a wheel turns", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
  const object = (name: string) => ({ name, what: "a ring", size: [1, 1, 0.1], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [] });
  const shot = { id: "s01", line: "n01", type: "cutaway", place: "road", shows: "a wheel", startState: "wheel still", action: "wheel spins", endState: "wheel turned", moves: ["none"], causes: "it turns", parts: ["wheel", "axle"], headline: "", labels: [], learns: "wheels turn" };
  const ok = (text?: string) => ({ ok: true as const, usd: 0.1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheCreationTokens: 1, costUsdEquiv: 0.1 }, turns: 1, ...(text !== undefined && { text }) });
  const bad = '[{"line":"wheel","wrong":"it looks like a plate","show":"a wheel with spokes"}]';
  const isCheck = (r: AiRequest) => r.seed === "review" && !!r.inputs["object.json"];
  /** `reviews` answer each object check in turn; `measured` what the page measured, per sheet in turn. */
  function make(o: { reviews?: string[]; measured?: Array<string[] | null>; ai?: (r: AiRequest) => Awaited<ReturnType<FilmDeps["ai"]>> | undefined } = {}) {
    const reviews = [...(o.reviews ?? [])], measured = [...(o.measured ?? [])], sheets: string[] = [], log: string[] = [];
    const w = world({
      ai: (r) => { log.push(r.step === "object" ? `build ${/film\/objects\/([a-z-]+)\.js/.exec(r.prompt)?.[1]}` : isCheck(r) ? "object-check" : r.step); return o.ai?.(r) ?? (isCheck(r) ? ok(reviews.shift() ?? "[]") : r.seed === "review" || r.inputs["storyboard.json"] ? ok("[]") : undefined); },
      files: { "film/STORYBOARD.json": JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects: [object("wheel"), object("axle")], shots: [shot] }) },
    });
    Object.assign(w.deps, {
      partNames: ["person"],
      objectSheet: async (name: string) => { sheets.push(name); log.push(`sheet ${name}`); const m = measured.shift(); return m === null ? null : { faults: m ?? [] }; },
      shotStills: async () => [1],
      stillsSheet: async () => true,
    });
    const toStills = async (s: FilmState) => { await runFilm(w.deps, s); log.length = 0; return runFilm(w.deps, s, { approve: true }); };
    return { ...w, sheets, log, toStills };
  }

  it("builds, draws and checks each object, one at a time in its own session, before the stills", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.log.slice(0, 7)).toEqual(["build wheel", "sheet wheel", "object-check", "build axle", "sheet axle", "object-check", "look"]);
    const built = w.runs.filter((r) => r.step === "object");
    expect(built.every((r) => !r.session.resume)).toBe(true);
    expect(built[0]!.session.id).not.toBe(built[1]!.session.id);
    expect(s.objects?.wheel?.stage).toBe("passed");
    const check = w.runs.find(isCheck)!;
    expect(check.prompt).toContain("one object on its own");
    expect(Object.keys(check.inputs)).toEqual(["object.json"]);
  });

  it("sends a measured fault back without paying for a look, and a seen fault back after one", async () => {
    const w = make({ measured: [["OBJECT wheel: rim does not touch ground"]], reviews: [bad] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.log.slice(0, 6)).toEqual(["build wheel", "sheet wheel", "build wheel", "sheet wheel", "object-check", "build axle"]);
    expect(w.runs.filter((r) => r.step === "object")[1]!.prompt).toContain("does not touch ground");
    expect(s.objects?.wheel).toMatchObject({ kept: true, faults: [{ wrong: "it looks like a plate" }] }); // the one fix is used up
  });

  it("keeps the first drawing when its one fix made it worse, with that drawing's faults", async () => {
    let n = 0;
    const w = make({ measured: [["OBJECT wheel: piston 0% behind disc"], ["OBJECT wheel: piston 0% behind disc", "OBJECT wheel: rim and hub flicker"]] });
    w.files["film/objects/wheel.js"] = "first";
    const written: Array<[string, string]> = [];
    Object.assign(w.deps, { writeWork: async (rel: string, text: string) => { written.push([rel, text]); w.files[rel] = text; } });
    const ai = w.deps.ai;
    w.deps.ai = async (r) => { if (r.step === "object" && r.prompt.includes("objects/wheel.js") && n++ === 1) w.files["film/objects/wheel.js"] = "fixed"; return ai(r); };
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual([["film/objects/wheel.js", "first"]]);
    expect(s.objects?.wheel).toMatchObject({ stage: "passed", kept: true, faults: [{ wrong: "OBJECT wheel: piston 0% behind disc" }] });
    expect(s.objects?.wheel?.hash).toBe(createHash("sha256").update("first").digest("hex"));
    expect(JSON.stringify(s.objects?.wheel)).not.toContain('"first"'); // the copy is not left in the film's state
  });
  it("never puts back a first object drawing whose page could not load, however few its faults", async () => {
    let n = 0;
    const broken = objectPageFault("wheel", "The pictures could not be drawn (exit 1). Last lines: [pageerror] SyntaxError: Unexpected token");
    const w = make({ measured: [[broken!], ["OBJECT wheel: a", "OBJECT wheel: b"]] });
    w.files["film/objects/wheel.js"] = "first";
    const written: string[] = [];
    Object.assign(w.deps, { writeWork: async (rel: string) => { written.push(rel); } });
    const ai = w.deps.ai;
    w.deps.ai = async (r) => { if (r.step === "object" && r.prompt.includes("objects/wheel.js") && n++ === 1) w.files["film/objects/wheel.js"] = "fixed"; return ai(r); };
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual([]);
    expect(s.objects?.wheel).toMatchObject({ kept: true, faults: [{ wrong: "OBJECT wheel: a" }, { wrong: "OBJECT wheel: b" }] });
  });
  it("keeps the fixed drawing when its fix made it better or no worse", async () => {
    let n = 0;
    const w = make({ measured: [["OBJECT wheel: a"], ["OBJECT wheel: b"]] }); // as bad as before: the fix is kept
    w.files["film/objects/wheel.js"] = "first";
    const written: string[] = [];
    Object.assign(w.deps, { writeWork: async (rel: string) => { written.push(rel); } });
    const ai = w.deps.ai;
    w.deps.ai = async (r) => { if (r.step === "object" && r.prompt.includes("objects/wheel.js") && n++ === 1) w.files["film/objects/wheel.js"] = "fixed"; return ai(r); };
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual([]);
    expect(s.objects?.wheel).toMatchObject({ kept: true, faults: [{ wrong: "OBJECT wheel: b" }] });
    expect(s.objects?.wheel?.hash).toBe(createHash("sha256").update("fixed").digest("hex"));
  });
  it("counts a drawing the page measured as wrong as worse than one only the picture check found wrong", async () => {
    let n = 0;
    const w = make({ measured: [[], ["OBJECT wheel: rim does not touch ground"]], reviews: ['[{"line":"wheel","wrong":"a","show":"x"},{"line":"wheel","wrong":"b","show":"y"}]'] });
    w.files["film/objects/wheel.js"] = "first";
    const written: string[] = [];
    Object.assign(w.deps, { writeWork: async (rel: string, text: string) => { written.push(text); w.files[rel] = text; } });
    const ai = w.deps.ai;
    w.deps.ai = async (r) => { if (r.step === "object" && r.prompt.includes("objects/wheel.js") && n++ === 1) w.files["film/objects/wheel.js"] = "fixed"; return ai(r); };
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual(["first"]);
    expect(s.objects?.wheel?.faults.map((f) => f.wrong)).toEqual(["a", "b"]);
  });
  it("fixes an object at most once, then keeps it as drawn", async () => {
    const wheelBad = '[{"line":"wheel","wrong":"too small","show":"x"}]';
    const w = make({ reviews: [wheelBad, wheelBad, wheelBad] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.runs.filter((r) => r.step === "object" && r.prompt.includes("objects/wheel.js"))).toHaveLength(2);
    expect(s.objects?.wheel).toMatchObject({ stage: "passed", kept: true });
  });

  it("keeps an object that is still not right after its fix, and goes on to the pictures", async () => {
    const w = make({ reviews: ["[]", bad, bad, bad] });
    const s = newFilmState(cutaway);
    const out = await w.toStills(s);
    expect(out).toMatchObject({ status: "waiting", gate: "look" }); // the film does not stop for it
    expect(s.objects?.axle).toMatchObject({ stage: "passed", kept: true });
    expect(s.objects?.axle?.faults.length).toBeGreaterThan(0); // what was left wrong is kept
    expect(s.objects?.wheel?.kept).toBeUndefined();
    expect(w.log).toContain("look");
    expect(w.runs.filter((r) => r.step === "object" && r.prompt.includes("axle")).length).toBe(2); // built once, fixed once, no more
    w.log.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.log).not.toContain("build axle"); // a later run does not pay for it again
  });

  it("does not build a passed object again after a pause, and carries the cut-off one on", async () => {
    let paused = true;
    const w = make({ ai: (r) => (paused && r.step === "object" && r.prompt.includes("objects/axle.js") ? { ok: false, limit: true, resumeAt: new Date(0), usd: 0 } : undefined) });
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "paused" });
    paused = false;
    w.log.length = 0;
    w.runs.length = 0;
    await runFilm(w.deps, s);
    expect(w.log.slice(0, 3)).toEqual(["build axle", "sheet axle", "object-check"]);
    expect(w.runs[0]!.session.resume).toBe(true);
  });

  it("starts each new Cutaway run with that step's own header", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await w.toStills(s);
    const first = (step: string) => w.runs.find((r) => r.step === step && r.seed !== "review" && !r.inputs["storyboard.json"])!;
    expect(first("object").prompt.startsWith(`${cutawayHere("object")}\n\nYour task now: build one object`)).toBe(true);
    expect(first("look").prompt.startsWith(`${cutawayHere("look")}\n\nYour task now: one still picture`)).toBe(true);
    expect(first("look").prompt).not.toContain("sealed box");
    expect(first("look").prompt).not.toContain("You are making one film");
  });

  it("never gives the new header to a Cutaway film with no storyboard (a language version)", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    delete s.storyboard;
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    const drawing = w.runs.find((r) => r.step === "look")!; // it carries on the research session, as before
    expect(drawing.session.resume).toBe(true);
    expect(drawing.prompt).not.toContain("You are drawing one Cutaway 3D film");
  });

  it("tells a resumed Cutaway run to carry on, with no header", async () => {
    let paused = true;
    const w = make({ ai: (r) => (paused && r.step === "object" && r.prompt.includes("objects/axle.js") ? { ok: false, limit: true, resumeAt: new Date(0), usd: 0 } : undefined) });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    paused = false;
    w.runs.length = 0;
    await runFilm(w.deps, s);
    expect(w.runs[0]!.session.resume).toBe(true);
    expect(w.runs[0]!.prompt.startsWith("You were stopped part way")).toBe(true);
    expect(w.runs[0]!.prompt).not.toContain(cutawayHere("object"));
  });

  it("never passes an object it could not draw or could not check", async () => {
    const blind = make({ measured: [null] });
    const s = newFilmState(cutaway);
    expect(await blind.toStills(s)).toMatchObject({ status: "failed" });
    expect(blind.log).toEqual(["build wheel", "sheet wheel"]);
    blind.log.length = 0;
    await runFilm(blind.deps, s);
    expect(blind.log.slice(0, 2)).toEqual(["sheet wheel", "object-check"]); // nothing is built again

    const mute = make({ reviews: ["no idea"] });
    const m = newFilmState(cutaway);
    expect(await mute.toStills(m)).toMatchObject({ status: "failed" });
    expect(m.objects?.wheel?.stage).toBe("checking");
  });

  it("does not buy a check again by itself after one that never ended", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    s.done.push("treatment");
    s.gate = null;
    s.objects = { wheel: { stage: "reviewing", round: 0, faults: [] } };
    w.log.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "failed" });
    expect(w.log).toEqual([]);
  });

  it("checks an object again when its file was changed after it passed, and re-checks the stills", async () => {
    const w = make({ ai: (r) => { if (r.step === "look") w.files["film/objects/wheel.js"] = "changed"; return undefined; } });
    w.files["film/objects/wheel.js"] = "as built";
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.log.slice(6)).toEqual(["look", "review", "sheet wheel", "object-check", "review"]);
    expect(w.sheets).toEqual(["wheel", "axle", "wheel"]);
  });

  const wheelFloats = '[{"line":"s01","wrong":"the wheel floats","show":"put it on the road"}]';
  const isStillsCheck = (r: AiRequest) => r.prompt.includes("one still picture per shot");

  it("shows the stills with the faults still open after one redraw, and never fails on them", async () => {
    const w = make({ ai: (r) => (isStillsCheck(r) ? ok(wheelFloats) : undefined) });
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(s.review).toMatchObject({ stage: "done", checked: true, open: [{ line: "s01", wrong: "the wheel floats" }] });
    expect(w.runs.filter((r) => r.step === "look" && r.prompt.includes("A checker compared"))).toHaveLength(1);
  });

  it("a film left at the old 'redraw' stop does one redraw and then opens the stills gate", async () => {
    let faulty = false;
    const w = make({ ai: (r) => (faulty && isStillsCheck(r) ? ok(wheelFloats) : undefined) });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    faulty = true;
    s.gate = null;
    s.review = { stage: "redraw", checked: false, open: [{ line: "s01", wrong: "the wheel floats", show: "x" }], round: 1 };
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.runs.filter((r) => r.step === "look")).toHaveLength(1);
  });

  it("says the money limit first when Run again is refused, with no fault list", async () => {
    let over = false;
    const limit = "Stopped: this film reached about ₹534, over its ₹500 limit.";
    const w = make({ ai: (r) => (over && r.step === "look" ? { ok: false, limit: false, notStarted: true, message: limit, usd: 0 } : undefined) });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    over = true;
    s.gate = null;
    s.review = { stage: "redraw", checked: false, open: [{ line: "s01", wrong: "the wheel floats", show: "x" }], round: 1 };
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(s.review?.unfixed).toMatch(/^Stopped: this film reached/);
  });

  it("short-circuits paid Vision Judge when free measured SHOT faults exist, and injects lessons once clear", async () => {
    let sheetCalls = 0;
    const w = make();
    Object.assign(w.deps, {
      lessons: async () => ["Use dense parallel coil runs"],
      measuredFaults: async () => {
        sheetCalls += 1;
        return sheetCalls === 1 ? [{ line: "s01", wrong: '"LV output" overlaps "Volts"', show: "move label" }] : [];
      },
    });
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    const stillsChecks = w.runs.filter((r) => r.prompt.includes("one still picture per shot"));
    expect(stillsChecks).toHaveLength(1); // Vision Judge skipped on pass 1!
    expect(stillsChecks[0]!.prompt).toContain("Use dense parallel coil runs");
    expect(w.runs.filter((r) => r.step === "look")[1]!.prompt).toContain('"LV output" overlaps "Volts"');
  });

  // Film b95e04b2: measured faults were left on every shot after the one redraw, so the AI never looked, yet the stills
  // were shown as checked. The measured check and the AI picture check each say what happened, apart.
  const floats = { line: "s01", wrong: "only 8% of the focus can be seen", show: "turn the camera" };
  const measuring = (w: ReturnType<typeof make>, faults: () => Finding[], shots: string[], asked: Array<string[] | undefined> = []) =>
    Object.assign(w.deps, { measuredFaults: async () => faults(), sheetShots: async () => shots, stillsSheet: async (only?: string[]) => { asked.push(only); return true; } });

  it("says the AI picture check was skipped, never checked, when every shot still has a measured fault", async () => {
    const w = make();
    measuring(w, () => [floats], ["s01"]);
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.runs.filter(isStillsCheck)).toHaveLength(0);
    expect(s.review).toMatchObject({ stage: "done", checked: false, measured: "found", picture: "skipped", open: [floats] });
  });

  it("still has the AI look at the shots that measured clean, and says which it looked at", async () => {
    const w = make({ ai: (r) => (isStillsCheck(r) ? ok('[{"line":"s02","wrong":"the pad is flat","show":"x"}]') : undefined) });
    const asked: Array<string[] | undefined> = [];
    measuring(w, () => [floats], ["s01", "s02"], asked);
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(asked).toContainEqual(["s02"]);
    expect(s.review).toMatchObject({ stage: "done", checked: true, measured: "found", picture: "found", looked: ["s02"] });
    expect(s.review!.open.map((f) => f.line).sort()).toEqual(["s01", "s02"]);
  });

  it("keeps what the page's own checks said with the stills review", async () => {
    const w = make();
    measuring(w, () => [], ["s01"]);
    Object.assign(w.deps, { pageChecks: async () => [{ name: "flows", status: "found" }, { name: "word timing", status: "skipped", why: "test voice" }] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(s.review?.checks).toEqual([{ name: "flows", status: "found" }, { name: "word timing", status: "skipped", why: "test voice" }]);
  });

  it("says passed only when both checks ran and found nothing", async () => {
    const w = make();
    measuring(w, () => [], ["s01"]);
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(s.review).toEqual({ stage: "done", checked: true, open: [], measured: "clear", picture: "clear" });
  });

  it("says the AI picture check failed, and never passed, when it gives no answer", async () => {
    const w = make({ ai: (r) => (isStillsCheck(r) ? { ok: false, limit: false, notStarted: true, message: "over", usd: 0 } : undefined) });
    measuring(w, () => [], ["s01"]);
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(s.review).toMatchObject({ stage: "done", checked: false, measured: "clear", picture: "failed", open: [] });
  });

  it("says the second look failed, not checked, when the look after the redraw gives no answer", async () => {
    let looks = 0;
    const w = make({ ai: (r) => (isStillsCheck(r) ? (++looks === 1 ? ok(wheelFloats) : { ok: false, limit: false, notStarted: true, message: "over", usd: 0 }) : undefined) });
    measuring(w, () => [], ["s01"]);
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(s.review).toMatchObject({ stage: "done", checked: false, picture: "failed", open: [{ line: "s01", wrong: "the wheel floats" }] });
  });

  it("says a check whose end was never seen did not finish", async () => {
    const w = make();
    measuring(w, () => [], ["s01"]);
    const s = newFilmState(cutaway);
    await w.toStills(s);
    s.gate = null;
    s.review = { stage: "checking", checked: false, open: [] };
    w.runs.length = 0;
    await runFilm(w.deps, s);
    expect(w.runs.filter(isStillsCheck)).toHaveLength(0);
    expect(s.review).toMatchObject({ stage: "done", checked: false, picture: "unseen" });
  });

  // Brake film 2a450fe0: the copy stopped the film right after the redraw, and Retry showed the faults from before the
  // redraw as if no one had looked: the look after it had never started.
  it("on Retry looks at a redraw that finished before the film stopped, and does not draw again", async () => {
    let looks = 0, broken = false;
    const refused = "The film folder was not copied: shots/_fix.js has a name that is not allowed.";
    const w = make({ ai: (r) => {
      if (r.step === "look" && r.prompt.includes("A checker compared")) broken = true;
      return isStillsCheck(r) ? ok(++looks === 1 ? wheelFloats : "[]") : undefined;
    } });
    w.deps.copyProblem = async () => (broken ? refused : null);
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "failed", message: refused });
    broken = false;
    w.runs.length = 0;
    expect(await runFilm(w.deps, s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.runs.filter(isStillsCheck)).toHaveLength(1);
    expect(w.runs.filter((r) => r.step === "look" && !isStillsCheck(r))).toHaveLength(0);
    expect(s.review).toMatchObject({ stage: "done", checked: true, open: [] });
  });
});

describe("storyboard films: kept objects", () => {
  const cutaway: FilmBrief = { topic: "How a wheel turns", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
  const wheel = { name: "wheel", what: "a ring", size: [1, 1, 0.1] as [number, number, number], parts: [{ name: "rim", on: "ground", shape: "ring" }], moves: [] };
  const shot = { id: "s01", line: "n01", type: "cutaway", place: "road", shows: "a wheel", startState: "wheel still", action: "wheel spins", endState: "wheel turned", moves: ["none"], causes: "it turns", parts: ["wheel"], headline: "", labels: [], learns: "wheels turn" };
  function make(saved: (typeof wheel)[] = [], listed: object = wheel) {
    const kept: string[][] = [], sheets: string[] = [];
    const w = world({ ai: (r) => (r.seed === "review" || r.inputs["storyboard.json"] ? { ok: true, usd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, costUsdEquiv: 0 }, turns: 1, text: "[]" } : undefined), files: { "film/STORYBOARD.json": JSON.stringify({ world: { who: "a", start: "b", end: "c", places: "d" }, objects: [listed], shots: [shot] }) } });
    Object.assign(w.deps, {
      partNames: ["person"],
      objectSheet: async (name: string) => { sheets.push(name); return { faults: [] }; },
      shotStills: async () => [1],
      stillsSheet: async () => true,
      savedObjects: async () => saved,
      useSaved: async (name: string) => saved.find((o) => o.name === name) ?? null,
      keepObjects: async (names: string[]) => { kept.push(names); },
    });
    return { ...w, kept, sheets };
  }
  it("saves the passed objects only when the owner keeps the pictures", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    expect(w.kept).toEqual([]);
    await runFilm(w.deps, s, { approve: true });
    expect(w.kept).toEqual([["wheel"]]);
  });
  it("does not save an object that was only kept after its fixes ran out", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    await runFilm(w.deps, s, { approve: true });
    s.objects!.wheel!.kept = true;
    await runFilm(w.deps, s, { approve: true });
    expect(w.kept).toEqual([[]]);
  });
  it("tells the storyboard what is saved, and uses it without paying to build or judge it again", async () => {
    const w = make([wheel]);
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    expect(w.runs[1]!.prompt).toContain("Objects already built and kept");
    w.runs.length = 0;
    expect(await runFilm(w.deps, s, { approve: true })).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.runs.filter((r) => r.step === "object" || r.inputs["object.json"])).toEqual([]);
    expect(w.sheets).toEqual(["wheel"]);
  });
  it("builds a kept object again when the storyboard gave it parts it lacks, instead of swapping in the smaller one", async () => {
    const w = make([wheel], { ...wheel, parts: [...wheel.parts, { name: "hub", on: "rim", at: "the rim's centre", shape: "disc" }] });
    const used: string[] = [];
    const bring = w.deps.useSaved!;
    w.deps.useSaved = async (name: string) => { used.push(name); return bring(name); };
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    w.runs.length = 0;
    await runFilm(w.deps, s, { approve: true });
    expect(used).toEqual([]);
    expect(w.runs.find((r) => r.step === "object")?.prompt).toContain('"hub"');
  });
});

describe("storyboard films: the new place is built and checked before the objects", () => {
  const cutaway: FilmBrief = { topic: "How a lift works", size: "1080x1920", seconds: [15, 25], lang: "en", style: "cutaway-3d" };
  const car = { name: "car", what: "a lift car", size: [1.4, 2.2, 1.4], parts: [{ name: "cab", on: "ground", shape: "box" }], moves: [] };
  const lift = { name: "lift-shaft", about: "a lift shaft", mounts: ["car-rails"], covers: ["front-wall"], context: ["pit"], anchors: ["car-top"], size: [1.4, 2.2, 1.4] as [number, number, number] };
  const shot = (place = "lift-shaft") => ({ id: "s01", line: "n01", type: "cutaway", place, shows: "the car", startState: "car low", action: "car rises", endState: "car high", moves: ["none"], causes: "the rope pulls", parts: ["car"], headline: "", labels: [], learns: "a rope lifts it" });
  const fixed = (prompt: string) => prompt.includes("Your task now: fix one place");
  /** `measured`: what each place sheet found, in turn (null: it could not be drawn). `kept`: places kept from earlier films. */
  function make(o: { measured?: Array<string[] | null>; kept?: Array<typeof lift>; place?: typeof lift | null; shotPlace?: string } = {}) {
    const measured = [...(o.measured ?? [])], log: string[] = [], used: string[] = [], keptNow: string[] = [];
    const board = { world: { who: "a", start: "b", end: "c", places: "d" }, objects: [car], ...(o.place !== null && { place: o.place ?? lift }), shots: [shot(o.shotPlace)] };
    const w = world({
      ai: (r) => { log.push(r.step === "place" ? (fixed(r.prompt) ? "fix place" : "build place") : r.step === "object" ? "build car" : r.step); return r.seed === "review" || r.inputs["storyboard.json"] ? { ok: true, usd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, costUsdEquiv: 0 }, turns: 1, text: "[]" } : undefined; },
      files: { "film/STORYBOARD.json": JSON.stringify(board), "film/places/lift-shaft.js": "first", "film/places/lift-shaft.json": "{}" },
    });
    Object.assign(w.deps, {
      partNames: ["person"],
      objectSheet: async () => { log.push("sheet car"); return { faults: [] }; },
      placeSheet: async (name: string) => { log.push(`sheet ${name}`); const m = measured.shift(); return m === null ? null : { faults: m ?? [] }; },
      savedPlaces: async () => (o.kept ?? []).map((k) => ({ ...k, at: 1 })),
      useSavedPlace: async (name: string) => { used.push(name); return o.kept?.find((k) => k.name === name) ?? null; },
      keepPlace: async (name: string) => { keptNow.push(name); },
      shotStills: async () => [1],
      stillsSheet: async () => true,
    });
    const toStills = async (s: FilmState) => { await runFilm(w.deps, s); log.length = 0; return runFilm(w.deps, s, { approve: true }); };
    return { ...w, log, used, keptNow, toStills };
  }

  it("builds the place before the objects", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.log.slice(0, 4)).toEqual(["build place", "sheet lift-shaft", "build car", "sheet car"]);
    expect(w.runs.find((r) => r.step === "place")!.prompt).toContain("film/places/lift-shaft.js");
  });
  it("a clean place passes with no paid look", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.runs.filter((r) => r.step === "place")).toHaveLength(1);
    expect(w.runs.some((r) => r.seed === "review" && Object.keys(r.inputs).some((k) => k.includes("place")))).toBe(false);
    expect(s.place).toMatchObject({ name: "lift-shaft", stage: "passed", faults: [] });
    expect(s.place?.hash).toBe(createHash("sha256").update("first\n{}").digest("hex"));
  });
  it("one fix, then kept with its faults", async () => {
    const w = make({ measured: [["PLACE lift-shaft: part beam has no role"], ["PLACE lift-shaft: part beam has no role"]] });
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "waiting", gate: "look" });
    expect(w.log.slice(0, 4)).toEqual(["build place", "sheet lift-shaft", "fix place", "sheet lift-shaft"]);
    expect(w.runs.filter((r) => r.step === "place")[1]!.prompt).toContain("- PLACE lift-shaft: part beam has no role");
    expect(s.place).toMatchObject({ stage: "passed", kept: true, faults: ["PLACE lift-shaft: part beam has no role"] });
  });
  it("keeps the first drawing when its fix made it worse", async () => {
    let n = 0;
    const w = make({ measured: [["PLACE lift-shaft: a"], ["PLACE lift-shaft: a", "PLACE lift-shaft: b"]] });
    const written: Array<[string, string]> = [];
    Object.assign(w.deps, { writeWork: async (rel: string, text: string) => { written.push([rel, text]); w.files[rel] = text; } });
    const ai = w.deps.ai;
    w.deps.ai = async (r) => { if (r.step === "place" && n++ === 1) { w.files["film/places/lift-shaft.js"] = "fixed"; w.files["film/places/lift-shaft.json"] = '{"x":1}'; } return ai(r); };
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual([["film/places/lift-shaft.js", "first"], ["film/places/lift-shaft.json", "{}"]]);
    expect(s.place).toMatchObject({ stage: "passed", kept: true, faults: ["PLACE lift-shaft: a"] });
    expect(JSON.stringify(s.place)).not.toContain('"first"');
  });
  it("never puts back a first drawing whose page could not load, however few its faults", async () => {
    const broken = placePageFault("lift-shaft", "The pictures could not be drawn (exit 1). Last lines: [pageerror] Failed to fetch");
    const w = make({ measured: [[broken!], ["PLACE lift-shaft: a", "PLACE lift-shaft: b"]] });
    const written: Array<[string, string]> = [];
    Object.assign(w.deps, { writeWork: async (rel: string, text: string) => { written.push([rel, text]); w.files[rel] = text; } });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(written).toEqual([]);
    expect(s.place).toMatchObject({ stage: "passed", kept: true, faults: ["PLACE lift-shaft: a", "PLACE lift-shaft: b"] });
  });
  it("tells the AI once when the place it built has a file name the app cannot copy", async () => {
    const refused = "The film folder was not copied: places/_try.js has a name that is not allowed.";
    const w = make({ measured: [[]] });
    const said = [refused];
    Object.assign(w.deps, { copyProblem: async () => said.shift() ?? null });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.runs.filter((r) => r.step === "place")).toHaveLength(2);
    expect(w.runs.filter((r) => r.step === "place")[1]!.prompt).toContain(refused);
    expect(s.place).toMatchObject({ stage: "passed" });
  });
  it("reuses a kept place that has all the storyboard asks for", async () => {
    const w = make({ kept: [{ ...lift, covers: ["front-wall", "door"] }] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.used).toEqual(["lift-shaft"]);
    expect(w.runs.some((r) => r.step === "place")).toBe(false);
    expect(s.place).toMatchObject({ stage: "passed", saved: true });
  });
  it("builds again a kept place that misses a point the storyboard asks for", async () => {
    const w = make({ kept: [{ ...lift, anchors: [] }] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.used).toEqual([]);
    expect(w.runs.filter((r) => r.step === "place")).toHaveLength(1);
  });
  it("brings in a kept place a shot names, with no build", async () => {
    const w = make({ place: null, shotPlace: "clinic", kept: [{ ...lift, name: "clinic" }] });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.used).toEqual(["clinic"]);
    expect(w.runs.some((r) => r.step === "place")).toBe(false);
    expect(w.log).not.toContain("sheet clinic");
  });
  it("checks the place again when its code changed after it passed", async () => {
    const w = make();
    const s = newFilmState(cutaway);
    await runFilm(w.deps, s);
    s.place = { name: "lift-shaft", stage: "passed", round: 0, faults: [], hash: "old" };
    await runFilm(w.deps, s, { approve: true });
    expect(w.log).toContain("sheet lift-shaft");
    expect(w.runs.some((r) => r.step === "place")).toBe(false);
  });
  it("stops, free, when the place cannot be drawn", async () => {
    const w = make({ measured: [null] });
    const s = newFilmState(cutaway);
    expect(await w.toStills(s)).toMatchObject({ status: "failed", message: "The app could not draw the place lift-shaft to check it. Run again draws it again, free." });
    expect(s.place?.stage).toBe("checking");
  });
  it("saves a clean place when the owner keeps the pictures, never one kept with faults", async () => {
    const clean = make();
    const s = newFilmState(cutaway);
    await clean.toStills(s);
    expect(clean.keptNow).toEqual([]);
    await runFilm(clean.deps, s, { approve: true });
    expect(clean.keptNow).toEqual(["lift-shaft"]);
    const faulty = make({ measured: [["PLACE lift-shaft: a"], ["PLACE lift-shaft: a"]] });
    const t = newFilmState(cutaway);
    await faulty.toStills(t);
    await runFilm(faulty.deps, t, { approve: true });
    expect(faulty.keptNow).toEqual([]);
  });
  it("a storyboard with no new place runs no place step", async () => {
    const w = make({ place: null, shotPlace: "kitchen" });
    const s = newFilmState(cutaway);
    await w.toStills(s);
    expect(w.log).not.toContain("sheet lift-shaft");
    expect(s.place).toBeUndefined();
  });
});

describe("what a step may write back into the work folder", () => {
  it("an object's file, and a place's own two files; nothing else", () => {
    for (const ok of ["film/objects/germ-fake.js", "film/places/chest.js", "film/places/chest.json"]) expect(WORK_WRITABLE.test(ok), ok).toBe(true);
    for (const no of ["film/places/../x.js", "film/index.html", "film/objects/a.json", "film/places/chest.html", "film/app/kit.js"]) expect(WORK_WRITABLE.test(no), no).toBe(false);
  });
});
