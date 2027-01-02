import { describe, expect, it } from "vitest";
import { createFilmProgress, filmPercent, filmRenderer, phasesFor, quietWords, type FilmProgress } from "@/server/core/film-progress";

// The film's live bar: real counts where there is something to count, past films' times where the AI is thinking, and no
// movement at all when nothing is heard.

const MIN = 60_000;
const cutaway = { storyboard: true, voiced: false } as const;
function bar(stage: "draft" | "look" | "render", o: Parameters<typeof phasesFor>[1] = cutaway, from = 0) {
  let t = 0;
  const out: Array<[number, string, number]> = [];
  const p = createFilmProgress({ phases: phasesFor(stage, o), from, now: () => t, write: (n, note) => out.push([n, note, t]) });
  return { p, out, wait: (ms: number) => { t += ms; }, last: () => out.at(-1)!, work: (minutes: number) => { for (let i = 0; i < minutes * 6; i++) { t += 10_000; p.writing("r", i); } } };
}

describe("a step's percent", () => {
  it("counts voice lines", () => {
    const { p, last } = bar("look");
    p.voice(0, 20);
    const first = last()[0];
    p.voice(10, 20);
    expect(last()[1]).toBe("Recording the voice: line 11 of 20");
    expect(last()[0]).toBeGreaterThan(first);
  });

  it("counts objects and shots, and names the one being made", () => {
    const { p, last } = bar("look");
    p.step("object", { done: 1, of: 3 });
    expect(last()[1]).toBe("Building object 2 of 3");
    p.step("look", { shots: ["s01", "s02", "s03", "s04"] });
    const before = last()[0];
    p.file("/work/film/shots/s03.js");
    expect(last()[1]).toBe("Drawing shot 3 of 4");
    p.file("/work/film/shots/s01.js");
    p.file("/work/film/shots/s02.js");
    expect(last()[0]).toBeGreaterThan(before);
    p.file("/work/film/notes.md"); // no shot: only a sign of life
    expect(last()[1]).toBe("Drawing shot 2 of 4");
  });

  it("follows the frames of the final render", () => {
    const { p, last } = bar("render");
    p.step("render and check");
    p.render(10);
    const early = last()[0];
    p.render(90, "ready around 9:20 PM IST");
    expect(last()[1]).toBe("Rendering the final video: 90%, ready around 9:20 PM IST");
    expect(last()[0]).toBeGreaterThan(early);
  });

  it("does not move while nothing is heard, and says nothing new", () => {
    const { p, out, wait, last } = bar("draft");
    p.step("board");
    const [was] = last();
    const writes = out.length;
    wait(20 * MIN);
    expect(out).toHaveLength(writes);
    p.writing("r", 10); // heard again: the silence itself is not counted as work
    expect(last()[0] - was).toBeLessThanOrEqual(3);
  });

  it("never goes back, never says 100, and carries on from where a stopped try was", () => {
    const { p, out, work } = bar("render", cutaway, 40);
    p.step("build");
    work(60);
    p.step("render and check");
    p.render(100);
    p.step("fix");
    work(60);
    p.step("render and check", { again: true });
    p.render(100);
    const n = out.map((x) => x[0]);
    expect(n[0]).toBe(40);
    expect(n).toEqual([...n].sort((a, b) => a - b));
    expect(n.at(-1)).toBeLessThan(100);
  });

  it("the check of the owner's send-back note does not count as the pictures being checked", () => {
    const { p, last } = bar("look", { storyboard: true, voiced: true, redo: true });
    p.step("review");
    expect(last()[0]).toBe(0);
  });

  it("goes back to naming the work once a tool's reply is over", () => {
    const { p, last } = bar("render");
    p.step("build", { shots: ["s01", "s02"] });
    p.file("shots/s02.js");
    p.tool("sound_check");
    expect(last()[1]).toBe("Checking the sound");
    p.writing("next-reply", 5);
    expect(last()[1]).toBe("Adding movement to shot 2 of 2");
  });

  it("leaves out what a film does not have", () => {
    const ids = (s: "draft" | "look" | "render", o: Parameters<typeof phasesFor>[1]) => phasesFor(s, o).map((x) => x.id);
    expect(ids("draft", {})).toEqual(["script", "scriptCheck"]);
    expect(ids("look", { flatBoard: true })).toEqual(["voice", "pictures", "pictureCheck", "corrections"]);
    expect(ids("look", { storyboard: true, voiced: true, redo: true })).toEqual(["pictures", "pictureCheck", "corrections"]);
    expect(ids("render", { version: true })).toEqual(["voice", "render"]);
    expect(ids("render", { voiced: true, change: true })).toEqual(["change", "render", "fix", "render2"]);
    expect(ids("render", { voiced: true, change: true, storyboard: true })).toEqual(["change", "movementFix", "render", "fix", "render2"]);
  });
});

// Real minutes of the last three finished Cutaway films. The old bar stood at 97% for 12, 15 and 35 minutes in the last step.
describe("the last three films, played again", () => {
  type Play = Array<[string, number, boolean?]>;
  const films: Record<string, { draft: Play; look: Play; render: Play }> = {
    "43f263dc": {
      draft: [["treatment", 2.1], ["review", 0.5], ["treatment", 0.6, true], ["board", 19.4], ["review", 1], ["board", 3.2, true]],
      look: [["voice", 12.5], ["place", 3.2], ["object", 7.2], ["object", 1.9], ["object", 9.9], ["object", 2.1], ["look", 11.1], ["review", 0.8], ["place", 0.7, true], ["object", 4.2, true], ["look", 9.4, true]],
      render: [["build", 13.2], ["review", 0.1], ["build", 15.6, true], ["render and check", 7.4], ["fix", 5.1], ["render and check", 7.2, true]],
    },
    e49ea54a: {
      draft: [["treatment", 2], ["review", 0.3], ["treatment", 0.5, true], ["board", 5.4], ["review", 0.9], ["board", 1.9, true]],
      look: [["voice", 12.9], ["place", 2.3], ["object", 11.7], ["object", 3.2], ["object", 3.2], ["look", 10.5], ["review", 0.7], ["object", 6.8, true], ["look", 8.8, true]],
      render: [["build", 34.9], ["review", 0.2], ["render and check", 12.9], ["fix", 21.2], ["render and check", 13.9, true]],
    },
    "786e9c19": {
      draft: [["treatment", 2.3], ["review", 0.3], ["treatment", 0.4, true], ["board", 9.4], ["review", 1], ["board", 1.5, true]],
      look: [["voice", 8.3], ["place", 1.5], ["object", 4.4], ["object", 3.6], ["object", 2.7], ["look", 5.5], ["review", 0.8], ["object", 2.9, true], ["look", 2.7, true]],
      render: [["build", 8.2], ["review", 0.1], ["build", 1.5, true], ["render and check", 5.3], ["fix", 9.1], ["render and check", 5.7, true]],
    },
  };
  const play = (stage: "draft" | "look" | "render", steps: Play) => {
    const b = bar(stage);
    const objects = steps.filter(([s, , again]) => s === "object" && !again).length;
    let object = 0;
    for (const [step, minutes, again] of steps) {
      const ticks = Math.round(minutes * 6);
      if (step !== "voice") b.p.step(step, { ...(again && { again }), ...(step === "object" && !again && { done: object++, of: objects }) });
      for (let i = 1; i <= ticks; i++) {
        b.wait(10_000);
        if (step === "voice") b.p.voice(Math.floor((20 * i) / ticks), 20);
        else if (step === "render and check") b.p.render(Math.min(100, (100 * i) / (ticks * 0.8)));
        else b.p.writing("r", i);
      }
    }
    let longest = 0, since = b.out[0]![2];
    for (let i = 1; i < b.out.length; i++) {
      if (b.out[i]![0] !== b.out[i - 1]![0]) since = b.out[i]![2];
      longest = Math.max(longest, b.out[i]![2] - since);
    }
    return { longest: longest / MIN, end: b.last()[0] };
  };
  for (const [id, film] of Object.entries(films)) {
    for (const stage of ["draft", "look", "render"] as const) {
      it(`${id} ${stage}: the number is never still for more than 6 minutes while work goes on`, () => {
        const r = play(stage, film[stage]);
        expect(r.longest).toBeLessThanOrEqual(6);
        expect(r.end).toBeGreaterThanOrEqual(70);
      });
    }
  }
});

// Petronas film 398c78d4, run again on 2026-12-27: the bar stood at 41% for 8 minutes and at 66% for 4.7.
describe("a stopped try, run again", () => {
  const shots = Array.from({ length: 16 }, (_, i) => `s${i + 1}`);
  const stills = (out: Array<[number, string, number]>) => {
    let longest = 0, since = out[0]![2];
    out.forEach(([n, , t], i) => {
      if (i && n !== out[i - 1]![0]) since = t;
      longest = Math.max(longest, t - since);
    });
    return longest / MIN;
  };

  it("moves on from the saved number at once, and keeps moving after every shot is written", () => {
    const { p, out, wait, work, last } = bar("look", { storyboard: true, voiced: true }, 41);
    p.step("object", { done: 1, of: 3 });
    expect(last()[0]).toBe(41);
    work(4.3);
    p.step("object", { done: 2, of: 3 });
    work(3.7);
    p.step("look", { shots });
    work(2.8);
    for (const s of shots) { wait(2000); p.file(`shots/${s}.js`); }
    work(4.4);
    p.step("review");
    work(1);
    p.step("look", { again: true });
    work(10.5);
    const n = out.map((x) => x[0]);
    expect(stills(out)).toBeLessThanOrEqual(2);
    expect(n).toEqual([...n].sort((a, b) => a - b));
    expect(n.at(-1)).toBeGreaterThanOrEqual(85);
    expect(n.at(-1)).toBeLessThan(100);
  });

  it("keeps moving while an object is built again after the owner sent the pictures back", () => {
    const { p, out, work, last } = bar("look", { storyboard: true, voiced: true, redo: true });
    p.step("look", { shots });
    work(3.7);
    p.step("review");
    work(1.3);
    p.step("object", { done: 2, of: 3 }); // stood at 45% for 7.8 minutes
    expect(last()[1]).toBe("Building the objects");
    work(9.6);
    expect(stills(out)).toBeLessThanOrEqual(2);
    expect(last()[0]).toBeGreaterThan(60);
  });

  it("an object built first in a sent-back round leaves the pictures their part of the bar", () => {
    const { p, work, last } = bar("look", { storyboard: true, voiced: true, redo: true });
    p.step("object", { done: 2, of: 3 });
    work(3);
    expect(last()[0]).toBeGreaterThan(0);
    expect(last()[0]).toBeLessThan(41);
    p.step("look", { shots });
    expect(last()[1]).toBe("Drawing the pictures");
  });

  it("keeps moving while the movement of shots already written is improved", () => {
    const { p, out, work } = bar("render", { storyboard: true, voiced: true });
    p.step("build", { shots });
    for (const s of shots) p.file(`shots/${s}.js`);
    work(20);
    expect(stills(out)).toBeLessThanOrEqual(4);
  });
});

describe("the whole film's percent", () => {
  const plan = ["draft", "look", "render"] as const;
  it("rises from step to step and never goes back when pictures are sent back", () => {
    const n = [
      filmPercent(plan, {}),
      filmPercent(plan, { draft: { rounds: 0, percent: 50 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 0, percent: 60 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 1, percent: null } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 1, percent: 0 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 1, percent: 80 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 2, percent: 30 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 2, percent: null }, render: { rounds: 0, percent: 10 } }),
      filmPercent(plan, { draft: { rounds: 1, percent: null }, look: { rounds: 2, percent: null }, render: { rounds: 0, percent: 99 } }),
    ];
    expect(n).toEqual([...n].sort((a, b) => a - b));
    expect(n[0]).toBe(0);
    expect(n.at(-1)).toBeLessThan(100);
  });
  it("a film with no test pictures fills the same bar with two steps", () => {
    expect(filmPercent(["draft", "render"], { draft: { rounds: 1, percent: null }, render: { rounds: 0, percent: 99 } })).toBeGreaterThan(95);
  });
});

describe("when something was last heard", () => {
  it("counts seconds, then says plainly that nothing is happening", () => {
    expect(quietWords(null)).toBe("starting");
    expect(quietWords(1)).toBe("last activity 1 second ago");
    expect(quietWords(45)).toBe("last activity 45 seconds ago");
    expect(quietWords(100)).toBe("last activity 1 minute ago");
    expect(quietWords(200)).toBe("no activity for 3 minutes");
  });
});

describe("the renderer's own progress", () => {
  it("only the final video job's percent is used; every line of a small job is a sign of life", async () => {
    const heard: string[] = [];
    const progress = { render: (n: number) => heard.push(`render ${n}`), alive: () => heard.push("alive") } as unknown as FilmProgress;
    interface C { progress?(p: number): void; log(line: string): void }
    const lines: string[] = [];
    const inner = {
      async run(c: C, req: { job: { kind: string } }) { c.progress?.(50); c.log("drew a frame"); return req.job.kind; },
      async finish(c: C) { c.progress?.(100); c.log("sound"); return "done"; },
    };
    const wrapped = filmRenderer(inner, progress);
    const ctx: C = { progress: () => heard.push("direct"), log: (l) => lines.push(l) };
    expect(await wrapped.run(ctx, { job: { kind: "stills" } })).toBe("stills");
    expect(await wrapped.finish(ctx)).toBe("done");
    expect(heard).toEqual(["alive", "alive"]);
    await wrapped.run(ctx, { job: { kind: "video" } });
    expect(heard).toEqual(["alive", "alive", "render 50", "alive"]);
    expect(lines).toEqual(["drew a frame", "sound", "drew a frame"]);
  });
});
