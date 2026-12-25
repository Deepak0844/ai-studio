import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilmLook } from "@/app/(app)/queue/film-look";
import { lookCheckStatus, lookPlace, type GateContent } from "@/server/db/queue-data";

// The look card says what the page's own measurements found and what the AI picture check did, apart: a check that was
// skipped, gave no answer or never finished is never shown as passed.
type Look = Extract<GateContent, { kind: "film_look" }>;
const card = (check: Look["check"]) => renderToStaticMarkup(createElement(FilmLook, { c: { kind: "film_look", pictures: [], captions: [], check, objects: [], memory: null, limitInr: 500, usedInr: 100 } as Look }));

describe("the look card's check status", () => {
  it("says when the AI picture check was skipped", () => {
    const html = card({ checked: false, open: ["s02: only 16% of the focus can be seen"], measured: "found", picture: "skipped" });
    expect(html).toContain("Measured check: found faults.");
    expect(html).toContain("The AI picture check did not run.");
    expect(html).not.toContain("found nothing wrong");
  });
  it("names the shots the AI looked at when it looked at some only", () => {
    const html = card({ checked: true, open: [], measured: "found", picture: "clear", looked: ["s01", "s06"] });
    expect(html).toContain("It looked only at s01, s06: the other shots still had measured faults.");
  });
  it("asks the owner to look at what the AI found and had drawn again, apart from what still measures wrong", () => {
    const html = card({ checked: true, open: ["s02: the label covers the rim"], measured: "found", picture: "found", redrawn: ["s01: the wheel is a plate"] });
    expect(html).toContain("Found by the AI picture check and drawn again: please look at these");
    expect(html).toContain("s01: the wheel is a plate");
    expect(html).toContain("Still wrong after one redraw");
  });
  it("says a check that gave no answer or never finished was not done by AI", () => {
    expect(card({ checked: false, open: [], measured: "clear", picture: "failed" })).toContain("The AI picture check gave no answer");
    expect(card({ checked: false, open: [], picture: "unseen" })).toContain("The AI picture check did not finish");
  });
  it("says passed only when both ran clean", () => {
    const html = card({ checked: true, open: [], measured: "clear", picture: "clear" });
    expect(html).toContain("Measured check: nothing wrong.");
    expect(html).toContain("The AI picture check looked and found nothing wrong.");
  });
  it("keeps the old note for pictures checked before the statuses were kept", () => {
    expect(card({ checked: false, open: [] })).toContain("The pictures were not checked by the second AI.");
  });
});

describe("reading the statuses a look kept", () => {
  it("keeps well-formed statuses and drops anything else, so nothing unknown reads as checked", () => {
    expect(lookCheckStatus({ measured: "found", picture: "skipped", looked: ["s02"] })).toEqual({ measured: "found", picture: "skipped", looked: ["s02"] });
    expect(lookCheckStatus({ redrawn: [{ line: "s01", wrong: "w", show: "s" }] })).toEqual({ redrawn: ["s01: w"] });
    expect(lookCheckStatus({ measured: "maybe", picture: "passed" })).toEqual({});
    expect(lookCheckStatus({ checks: [{ name: "flows", status: "clear" }, { name: "word timing", status: "skipped", why: "test voice" }, { name: "x", status: "maybe" }] })).toEqual({ checks: [{ name: "flows", status: "clear" }, { name: "word timing", status: "skipped", why: "test voice" }] });
    expect(lookCheckStatus({})).toEqual({});
  });
});

describe("the page's own checks on the look card", () => {
  it("says each check in one plain line", () => {
    const html = card({ checked: true, open: [], measured: "clear", picture: "clear", checks: [{ name: "flows", status: "clear" }, { name: "word timing", status: "skipped", why: "test voice" }] });
    expect(html).toContain("Flows: clear");
    expect(html).toContain("Word timing: skipped (test voice)");
  });
});

describe("the film's new place on the look card", () => {
  const look = (place?: Look["place"]) => renderToStaticMarkup(createElement(FilmLook, { c: { kind: "film_look", pictures: [], captions: [], check: null, objects: [], memory: null, limitInr: 500, usedInr: 100, ...(place && { place }) } as Look }));
  it("reads the place from the film, with what is still wrong only when it was kept with faults", () => {
    const faults = ["PLACE lift-shaft: part beam has no role", "PLACE lift-shaft (view back): 31% of the picture is bare floor or sky"];
    expect(lookPlace({ place: { name: "lift-shaft", stage: "passed", round: 1, faults, kept: true } })).toEqual({ name: "lift-shaft", open: ["part beam has no role", "view back: 31% of the picture is bare floor or sky"] });
    expect(lookPlace({ place: { name: "lift-shaft", stage: "passed", round: 0, faults: [] } })).toEqual({ name: "lift-shaft", open: [] });
    expect(lookPlace({ place: { name: "lift-shaft", stage: "passed", round: 0, faults, saved: true } })).toEqual({ name: "lift-shaft", open: [] });
    expect(lookPlace({})).toBeUndefined();
    expect(lookPlace({ place: { name: 3 } })).toBeUndefined();
    expect(lookPlace(null)).toBeUndefined();
  });
  it("names the new place, and lists what is still wrong with it", () => {
    const html = look({ name: "lift-shaft", open: ["part beam has no role", "view back: too much sky"] });
    expect(html).toContain('data-testid="film-new-place"');
    expect(html).toContain("New place: lift-shaft");
    expect(html).toContain("Still wrong after the fix (2)");
    expect(html).toContain("part beam has no role");
    expect(look({ name: "lift-shaft", open: [] })).not.toContain("Still wrong");
    expect(look()).not.toContain("New place");
  });
});
