import { describe, expect, it } from "vitest";
import { notSpoken, textFaults } from "@/server/mango/read-time";
import { parseMeasuredFaults } from "@/server/mango/lessons";

describe("notSpoken", () => {
  const lines = [{ id: "n01", text: "a" }, { id: "n02", text: "b" }];
  it("drops a spoken caption that is only short of reading time, and keeps everything else", () => {
    const out = [
      "BAD n01                at 0.00s   59 chars  need 5.43s  got 4.32s  \"x\"",
      "BAD n02                at 4.00s  never fully visible (its box is outside the frame)  \"x\"",
      "BAD n02                at 9.00s   59 chars  need 5.43s  got 0.40s  \"x\"",
      "BAD title              at 5.20s   14 chars  need 2.43s  got 2.40s  \"x\"",
    ];
    expect(notSpoken(out, lines)).toEqual(out.slice(1));
    expect(notSpoken(out, undefined)).toEqual(out);
  });
});

describe("textFaults", () => {
  it("names the shot a text leaves too soon in, in words the measured faults are read by", () => {
    const bad = [
      'BAD word-0             at 8.56s   13 chars  need 2.37s  got 2.08s  "All cables gone"',
      'BAD word-3             at 0.00s  never fully visible (its box is outside the frame)  "lift"',
      "BAD something else",
    ];
    const faults = textFaults(bad, [{ id: "s01" }, { id: "s04" }, { id: "s05" }], [0, 8.6, 10.6]);
    expect(faults).toEqual([
      'SHOT s04: the text "All cables gone" shows for 2.08 s and needs 2.37 s to be read: shorten it or take it out',
      'SHOT s01: the text "lift" is never fully inside the frame: move it in or take it out',
    ]);
    expect(parseMeasuredFaults(faults.join("\n")).map((f) => f.line)).toEqual(["s04", "s01"]);
  });
});
