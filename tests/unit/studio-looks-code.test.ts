import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitText, layoutTags, niceScale, tokenize, trace } from "../../engine-kit/studio-looks/code-data/demo/code.js";

const kinds = (line: string, lang: "python" | "js") => tokenize(line, lang).filter((t: { kind: string }) => t.kind !== "space").map((t: { kind: string; text: string }) => `${t.kind}:${t.text}`);

describe("syntax colours", () => {
  it("reads a Python line: keywords, names, numbers and marks", () => {
    expect(kinds("if names[mid] < target: lo = mid + 1", "python")).toEqual(["kw:if", "name:names", "punct:[", "name:mid", "punct:]", "punct:<", "name:target", "punct::", "name:lo", "punct:=", "name:mid", "punct:+", "num:1"]);
  });
  it("reads a JavaScript line with a string and a comment", () => {
    expect(kinds("const x = 'a'; // hi", "js")).toEqual(["kw:const", "name:x", "punct:=", "str:'a'", "punct:;", "comment:// hi"]);
  });
  it("marks a called name as a function, and a Python comment", () => {
    expect(kinds("n = len(names)  # size", "python")).toEqual(["name:n", "punct:=", "fn:len", "punct:(", "name:names", "punct:)", "comment:# size"]);
  });
  it("keeps every character, spaces included", () => {
    const line = "    while lo <= hi:";
    expect(tokenize(line, "python").map((t: { text: string }) => t.text).join("")).toBe(line);
  });
});

describe("trace: the steps come from running the code", () => {
  const NAMES = ["Anand", "Bala", "Chitra", "Deepa", "Ezhil", "Farah", "Gopi", "Hari", "Indu", "Jaya", "Kavin", "Lakshmi", "Meena", "Nila", "Priya", "Ravi"];
  function find(rec: (s: object) => void, names: string[], target: string) {
    let lo = 0, hi = names.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      rec({ lo, hi, mid });
      if (names[mid] === target) return mid;
      if (names[mid]! < target) lo = mid + 1; else hi = mid - 1;
    }
    return -1;
  }
  it("records each step of binary search for Kavin and the answer", () => {
    const { steps, result } = trace(find, NAMES, "Kavin");
    expect(steps.map((s: { mid: number }) => s.mid)).toEqual([7, 11, 9, 10]);
    expect(result).toBe(10);
  });
  it("copies each state, so later changes do not rewrite earlier steps", () => {
    const { steps } = trace((rec: (s: object) => void) => { const s = { a: [1] }; rec(s); s.a.push(2); rec(s); });
    expect(steps).toEqual([{ a: [1] }, { a: [1, 2] }]);
  });
});

describe("layout helpers", () => {
  it("stacks pointer tags on one row left to right without overlap", () => {
    expect(layoutTags([{ name: "lo", row: 10 }, { name: "mid", row: 10 }, { name: "hi", row: 10 }, { name: "lo", row: 3 }], { lo: 58, mid: 80, hi: 58 }, 6).map((t: { dx: number }) => t.dx)).toEqual([0, 64, 150, 0]);
  });
  it("rounds a chart's top to a nice number with even ticks", () => {
    expect(niceScale(21)).toEqual({ top: 25, ticks: [0, 5, 10, 15, 20, 25] });
    expect(niceScale(1000000).top).toBe(1000000);
  });
  it("shrinks type until a long or Tamil label fits", () => {
    const measure = (_text: string, size: number) => size * 10; // 10 characters wide at any size
    expect(fitText(measure, "x".repeat(10), 40, 320)).toBe(32);
    expect(fitText(measure, "x".repeat(10), 30, 320)).toBe(30);
  });
});

describe("the shared word timer", () => {
  it("is the same file in both looks", () => {
    expect(readFileSync("engine-kit/studio-looks/code-data/demo/cue.js", "utf8")).toBe(readFileSync("engine-kit/studio-looks/history-map/demo/cue.js", "utf8"));
  });
});

describe("the Code & Data look folder", () => {
  const dir = "engine-kit/studio-looks/code-data";
  const need = ["STYLE.md", "DEMO.md", "style.json", "CREDITS", "poster.jpg", "demo/index.html", "demo/main.js", "demo/code.js", "demo/draw.js", "demo/cue.js", "demo/words.json"];
  it("holds the guide, the sample film and the toolkit", () => {
    for (const f of need) expect(existsSync(`${dir}/${f}`), f).toBe(true);
    expect(existsSync("public/film-styles/code-data.jpg")).toBe(true);
  });
  it("has demo files the drawing run may copy: small, and named the way copy_from_ref allows", () => {
    for (const f of readdirSync(`${dir}/demo`)) {
      expect(statSync(`${dir}/demo/${f}`).size, f).toBeLessThan(2 * 1024 * 1024);
      expect(f, f).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*\.(js|json|html|css|py|txt)$/);
    }
  });
  it("tells the run to drive pictures from trace and to show one expert badge", () => {
    const guide = readFileSync(`${dir}/STYLE.md`, "utf8");
    expect(guide).toContain("trace(fn");
    expect(guide).toContain("exactly one expert badge");
  });
});
