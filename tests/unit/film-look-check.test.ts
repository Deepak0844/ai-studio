import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilmLook } from "@/app/(app)/queue/film-look";
import { lookCheckStatus, type GateContent } from "@/server/db/queue-data";

// The look card says what the page's own measurements found and what the AI picture check did, apart: a check that was
// skipped, gave no answer or never finished is never shown as passed.
type Look = Extract<GateContent, { kind: "film_look" }>;
const card = (check: Look["check"]) => renderToStaticMarkup(createElement(FilmLook, { c: { kind: "film_look", pictures: [], captions: [], check, objects: [], memory: null, limitInr: 500, usedInr: 100 } as Look }));

describe("the look card's check status", () => {
  it("says the AI picture check was skipped when every shot still had a measured fault", () => {
    const html = card({ checked: false, open: ["s02: only 16% of the focus can be seen"], measured: "found", picture: "skipped" });
    expect(html).toContain("Measured check: found faults.");
    expect(html).toContain("The AI picture check did not run: every shot still had a measured fault.");
    expect(html).not.toContain("found nothing wrong");
  });
  it("names the shots the AI looked at when it looked at some only", () => {
    const html = card({ checked: true, open: [], measured: "found", picture: "clear", looked: ["s01", "s06"] });
    expect(html).toContain("It looked only at s01, s06: the other shots still had measured faults.");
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
    expect(lookCheckStatus({ measured: "maybe", picture: "passed" })).toEqual({});
    expect(lookCheckStatus({})).toEqual({});
  });
});
