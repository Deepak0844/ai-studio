import { describe, expect, it } from "vitest";
import { costByStep, FILM_STEP_LABELS, filmEta, moneyLine, stoppedByLimit, memoryNote } from "@/server/core/film-view";

// What a film's video page says while it is made: step names, how far, how long (in IST), and the money.

const NOW = Date.parse("2026-11-30T15:00:00Z"); // 20:30 IST
const eta = (percent: number, past: number[] = []) => filmEta({ step: "render", percent, usualMs: 21 * 60_000, now: NOW, pastMs: past.map((m) => m * 60_000) });

describe("film steps and times", () => {
  it("names the steps for what they do", () => {
    expect(FILM_STEP_LABELS).toEqual({ draft: "Research and plan", look: "Test pictures", render: "Make the film", qa: "Check" });
  });
  it("uses the step's usual time until three films have been timed", () => {
    expect(eta(0)).toBe("about 21 min left, ready around 8:51 PM IST");
    expect(eta(0, [40, 40])).toBe("about 21 min left, ready around 8:51 PM IST");
    expect(eta(0, [30, 31, 32])).toBe("about 31 min left, ready around 9:01 PM IST");
  });
  it("follows the bar, so a slow step keeps a time left that fits what is still to do", () => {
    expect(eta(50, [60, 60, 60])).toBe("about 30 min left, ready around 9:00 PM IST");
    expect(eta(90, [60, 60, 60])).toBe("about 6 min left, ready around 8:36 PM IST");
  });
});

describe("film money", () => {
  it("says what was used against the limit, and that nothing is billed", () => {
    expect(moneyLine(48, 400)).toBe("₹48 of ₹400 (list price; your subscription, nothing is billed)");
  });
  it("adds up the cost of each step by the name the owner reads", () => {
    const row = (step: string, usd: number, minutes: number) => ({ step, usd, minutes, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    expect(costByStep([row("treatment", 0.5, 2), row("build", 2, 10), row("render and check", 0, 3), row("treatment", 0.1, 1), row("fix", 0.2, 1), row("stopped run", 0.3, 0)], 100)).toEqual([
      { label: "Research and plan", inr: 60, minutes: 3 },
      { label: "Drawing and sound", inr: 200, minutes: 10 },
      { label: "Render and checks", inr: 0, minutes: 3 },
      { label: "Fix round", inr: 20, minutes: 1 },
      { label: "A run that was cut off", inr: 30, minutes: 0 },
    ]);
  });
  it("lists money a step has spent before it ends, so the steps add up to the total", () => {
    const row = (step: string, usd: number, minutes: number) => ({ step, usd, minutes, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    expect(costByStep([row("treatment", 2, 7)], 100, 0.53, true)).toEqual([
      { label: "Research and plan", inr: 200, minutes: 7 },
      { label: "Running now (so far)", inr: 53, minutes: null },
    ]);
    expect(costByStep([row("treatment", 2, 7)], 100, 0.53, false).at(-1)).toEqual({ label: "A run that was cut off", inr: 53, minutes: null });
    expect(costByStep([row("treatment", 2, 7)], 100, 0, true)).toHaveLength(1);
  });
  it("knows a stop by the film's present limit, so Allow more is offered once", () => {
    const err = "Stopped: this film reached about ₹410, over its ₹400 limit.";
    expect(stoppedByLimit(err, 400)).toBe(true);
    expect(stoppedByLimit(err, 500)).toBe(false);
    expect(stoppedByLimit("The AI did not write film/FACTS.md.", 400)).toBe(false);
    expect(stoppedByLimit(null, 400)).toBe(false);
  });
});

describe("the note about the AI's one-hour memory", () => {
  const ended = new Date("2026-12-04T14:59:00Z"); // 8:29 PM IST

  it("names the time to act before, in IST", () => {
    expect(memoryNote(ended, new Date("2026-12-04T15:10:00Z"), "Approve or send back")).toBe("Approve or send back before 9:29 PM IST if you can: the AI keeps this film's work in memory for one hour. Later, the next step first costs more (it was about ₹100 late in one film).");
  });

  it("says so once the hour is over", () => {
    expect(memoryNote(ended, new Date("2026-12-04T15:59:00Z"), "Approve or send back")).toBe("The AI's one-hour memory of this film ended at 9:29 PM IST, so the next step will first cost more (it was about ₹100 late in one film).");
  });

  it("is silent when the film has had no AI run", () => {
    expect(memoryNote(null, new Date(), "Approve or send back")).toBeNull();
  });
});
