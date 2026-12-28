import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { boxDir } from "@/server/box/box";
import type { Box } from "@/server/box/plan";
import { KnownFailure } from "@/server/core/paid-call";
import { ALGO_LIMITS, algoTool, parseRun, runAlgorithm, runReport, type AlgoResult } from "@/server/mango/algo-run";
import { ANYTHING_SYNC } from "@/server/mango/sync";
import { hasPython } from "./two-kits";

const ID = "01890000-0000-7000-8000-000000000001";
const HEAD = `START={"items":[str(i) for i in range(8)],"value":{str(i):2*i+1 for i in range(8)}}
DATA={"n":[1,3,5,7,9,11,13,15],"want":11}
CASES=[{"n":[1,3,5,7,9,11,13,15],"want":w} for w in [1,3,5,7,9,11,13,15,2,4]*2]
`;
const FAST = `def fast(d, rec):
  lo,hi=0,len(d["n"])-1
  while lo<=hi:
    m=(lo+hi)//2
    if d["n"][m]==d["want"]:
      rec(look=[str(m)],done=[str(m)])
      return m
    if d["n"][m]<d["want"]:
      rec(look=[str(m)],out=[str(i) for i in range(lo,m+1)])
      lo=m+1
    else:
      rec(look=[str(m)],out=[str(i) for i in range(m,hi+1)])
      hi=m-1
  return None
`;
const PLAIN = `def plain(d, rec):
  for i,x in enumerate(d["n"]):
    rec(look=[str(i)])
    if x==d["want"]: return i
  return None
`;
const SEARCH = HEAD + FAST + PLAIN;

let root = "", workDir = "", filmDir = "", log: string[] = [], refuse: string | null = null;
let act: ((command: string) => Promise<{ code: number | null; output: string; timedOut: boolean }>) | null = null;
/** A box that really runs the command, with /box read as its folder. macOS has no `timeout`: it is left out. */
const box: Box = {
  start: async () => {}, sweep: async () => {}, hosts: async () => [],
  stop: async () => { log.push("stop"); }, pause: async () => { log.push("pause"); },
  run: async (id, command) => {
    log.push("run");
    if (act) return act(command);
    const r = spawnSync("bash", ["-c", command.replaceAll("/box/", `${boxDir(root, id)}/`).replace(/^timeout \d+ /, "")], { encoding: "utf8" });
    return { code: r.status, output: r.stdout + r.stderr, timedOut: false };
  },
};
beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "algo-")));
  workDir = path.join(root, "work"); filmDir = path.join(root, "film");
  for (const d of [path.join(workDir, "film"), filmDir, boxDir(root, ID)]) await mkdir(d, { recursive: true });
  log = []; act = null; refuse = null;
});
const run = async (code: string | null): Promise<AlgoResult> => {
  if (code !== null) await writeFile(path.join(workDir, "film", "ALGO.py"), code);
  return runAlgorithm({ box, root, videoId: ID, workDir, filmDir, signal: new AbortController().signal, start: async () => refuse });
};
const good = async (code: string) => { const r = await run(code); if (!r.ok) throw new Error(r.problem); return r.run; };
const problem = async (code: string | null) => { const r = await run(code); return r.ok ? "no problem" : r.problem; };

describe.skipIf(!hasPython)("the algorithm really runs", () => {
  it("records each step and counts them", async () => {
    const r = await good(SEARCH);
    expect([r.fast.count, r.plain.count, r.fast.answer, r.plain.answer, r.cases.n, r.cases.wrong]).toEqual([2, 6, 5, 5, 20, []]);
    expect(r.fast.steps).toEqual([{ look: ["3"], out: ["0", "1", "2", "3"], count: 1 }, { look: ["5"], done: ["5"], count: 1 }]);
    expect(r.start.items).toHaveLength(8);
    expect(r.cases.fastAvg).toBeLessThan(r.cases.plainAvg);
  });
  it("does not count a step with count=0", async () => {
    expect((await good(SEARCH.replace('rec(look=[str(m)],done=[str(m)])', 'rec(look=[str(m)],done=[str(m)],count=0)'))).fast.count).toBe(1);
  });
  it("names the cases where the two ways differ", async () => {
    expect((await good(SEARCH.replace("return m\n", "return m+1\n"))).cases.wrong.length).toBeGreaterThan(0);
  });
  it("gives each way its own copy of the data", async () => {
    const r = await good(`START={"items":["0"]}\nDATA=[3,1]\nCASES=[[2,1]]*20\ndef fast(d,rec):\n  d.sort(); rec(look=["0"]); return 3\ndef plain(d,rec):\n  rec(look=["0"]); return d[0]\n`);
    expect(r.plain.answer).toBe(3);
  });
  it("stops at 400 steps and says what to do", async () => {
    expect(await problem(HEAD + `def fast(d,rec):\n  while True: rec(look=["0"])\n` + PLAIN)).toMatch(/more than 400 steps.*smaller data/);
  });
  it("refuses steps that change from run to run", async () => {
    expect(await problem(HEAD + `import random\ndef fast(d,rec):\n  for _ in range(20): rec(look=[str(random.randrange(8))])\n  return 5\n` + PLAIN)).toMatch(/different steps/);
  });
  it("says the line of a Python error", async () => {
    expect(await problem("START=1/0\n")).toMatch(/ALGO\.py.*line 1.*ZeroDivisionError/s);
    expect(await problem("def fast(:\n")).toMatch(/ALGO\.py.*line 1.*SyntaxError/s);
  });
  it("refuses a step that names an unknown item", async () => {
    expect(await problem(SEARCH.replace('done=[str(m)]', 'done=["99"]'))).toMatch(/"99" is not in START/);
  });
  it("asks for what is missing: a function, 20 cases, items", async () => {
    expect(await problem(HEAD + FAST)).toMatch(/plain/);
    expect(await problem(SEARCH.replace("*2]", "]"))).toMatch(/20 cases/);
    expect(await problem(SEARCH.replace("[str(i) for i in range(8)]", "[]"))).toMatch(/items/);
  });
  it("what the code prints or writes by itself is not taken for the result", async () => {
    expect((await good(`print('{"fast":1}')\n${SEARCH}`)).fast.count).toBe(2);
  });
  it("uses the saved run while ALGO.py is the same and runs again when it changes", async () => {
    await good(SEARCH); await good(SEARCH);
    expect(log.filter((x) => x === "run")).toHaveLength(1);
    expect((await good(SEARCH.replace('"want":11}', '"want":7}'))).fast.count).toBe(1);
    expect(log.filter((x) => x === "run")).toHaveLength(2);
  });
  it("saves the run where the film page reads it, and always stops the box", async () => {
    const r = await good(SEARCH);
    expect(JSON.parse(await readFile(path.join(filmDir, "RUN.json"), "utf8"))).toEqual(r);
    expect(log.at(-1)).toBe("stop");
    expect(ANYTHING_SYNC.appMade).toContain("RUN.json");
  });
});

describe("a run that cannot be trusted", () => {
  it("reads the result as data", () => {
    for (const raw of ["", "[]", "{}", '{"fast":1}', "null"]) expect(parseRun(raw).ok).toBe(false);
  });
  it("stops after 10 seconds", async () => {
    act = async (c) => { expect(c).toMatch(/^timeout 10 /); return { code: 124, output: "", timedOut: false }; };
    expect(await problem(SEARCH)).toMatch(/10 seconds/);
    expect(log.at(-1)).toBe("stop");
  });
  it("refuses output over 1 MB and a link in its place", async () => {
    const out = path.join(boxDir(root, ID), "algo", "RUN.json");
    act = async () => { await writeFile(out, "x".repeat(ALGO_LIMITS.bytes + 1)); return { code: 0, output: "", timedOut: false }; };
    expect(await problem(SEARCH)).toMatch(/too much/);
    act = async () => { await rm(out, { force: true }); await symlink("/etc/hosts", out); return { code: 0, output: "", timedOut: false }; };
    expect(await problem(SEARCH)).toMatch(/gave no result/);
  });
  it("never reads the result of an earlier run", async () => {
    const out = path.join(boxDir(root, ID), "algo");
    await mkdir(out, { recursive: true }); await writeFile(path.join(out, "RUN.json"), "{}");
    act = async () => ({ code: 0, output: "", timedOut: false });
    expect(await problem(SEARCH)).toMatch(/gave no result/);
  });
  it("a missing ALGO.py is a problem for the AI", async () => {
    expect(await problem(null)).toMatch(/film\/ALGO\.py is missing/);
  });
  it("no box is a stop, never a problem for the AI to repair", async () => {
    refuse = "Docker is not running.";
    await expect(run(SEARCH)).rejects.toThrow(/could not be checked.*Docker is not running/);
    refuse = null;
    act = async () => { throw new Error("gone"); };
    await expect(run(SEARCH)).rejects.toThrow(/could not be checked/);
    expect(log.at(-1)).toBe("stop");
  });
});

describe("run_algorithm, as the script writer sees it", () => {
  const way = (n: number) => ({ steps: Array.from({ length: n }, (_, i) => ({ look: [String(i)], count: 1 as const })), count: n, answer: 46 });
  const ok: AlgoResult = { ok: true, run: { sha: "x", start: { items: ["0", "1"], link: {}, value: {}, at: {} }, fast: { ...way(6), steps: [{ look: ["31"], out: ["0", "1"], count: 1 }, ...way(5).steps] }, plain: way(90), cases: { n: 20, wrong: [2], fastAvg: 5.6, plainAvg: 32.5 } } };
  it("says both counts, both answers, the averages and the numbered steps, never more than 60 a way", () => {
    const text = runReport(ok);
    expect(text).toMatch(/fast: 6 counted, answer 46/);
    expect(text).toMatch(/plain: 90 counted, answer 46/);
    expect(text).toMatch(/20 cases.*5\.6.*32\.5/);
    expect(text).toMatch(/case 3/);
    expect(text).toContain("1. look 31; out 0, 1");
    expect(text).toContain("30 more");
    expect(text).not.toContain("61. ");
  });
  it("says what is wrong with code that did not run", () => { expect(runReport({ ok: false, problem: "line 4: NameError" })).toContain("line 4: NameError"); });
  it("tells the writer to finish when the box does not answer, and does not fail the chat", async () => {
    const tool = algoTool(async () => { throw new KnownFailure("the box is down"); });
    expect(tool.name).toBe("run_algorithm");
    expect(JSON.stringify(await tool.run({}))).toMatch(/box is down.*app checks/);
  });
});
