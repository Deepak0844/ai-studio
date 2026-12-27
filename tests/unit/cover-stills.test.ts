import { describe, expect, it } from "vitest";
import { coverMoment, coverStillFiles, coverTimes } from "@/server/mango/cover-stills";

describe("the moment a cover starts from", () => {
  it("is the end of the first spoken line", () => expect(coverMoment(JSON.stringify({ dur: 46, lines: { n02: 4.132, n01: 0.2, n03: 7.79 } }))).toBe(4.03));
  it("is unknown without line times", () => {
    for (const t of [null, "", "null", "[]", "{", '{"dur":4,"ev":[]}', '{"lines":{"n01":0.2}}', '{"lines":{"n01":0,"n02":0.3}}']) expect(coverMoment(t), String(t)).toBeNull();
  });
});

describe("cover moments", () => {
  it("takes the middle of each line, the last ending with the film", () => expect(coverTimes(20, [0, 4, 10, 16])).toEqual([2, 7, 13, 18]));
  it("drops a moment within 3 s of the one kept before it", () => expect(coverTimes(20, [0, 1, 2, 10])).toEqual([0.5, 6, 15]));
  it("spreads 6 over the film when there are no lines", () => expect(coverTimes(12, [])).toEqual([1, 3, 5, 7, 9, 11]));
  it("spreads 6 when there are fewer than 3 lines", () => expect(coverTimes(12, [0, 6])).toEqual([1, 3, 5, 7, 9, 11]));
  it("keeps at most 12, all inside the film", () => {
    const t = coverTimes(300, Array.from({ length: 30 }, (_, i) => i * 10));
    expect(t).toHaveLength(12);
    expect(t.every((x) => x >= 0 && x < 300)).toBe(true);
  });
  it("ignores a line starting at or after the end, and sorts first", () => expect(coverTimes(20, [10, 0, 4, 25, 16])).toEqual([2, 7, 13, 18]));
});

describe("cover picture files", () => {
  it("keeps only t_<time>.jpg, in time order", () =>
    expect(coverStillFiles(["t_2.jpg", "t_10.5.jpg", "x.png", "../a.jpg", "t_1.jpg", "t_.jpg"])).toEqual(["t_1.jpg", "t_2.jpg", "t_10.5.jpg"]));
});
