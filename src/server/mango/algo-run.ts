import { createHash } from "node:crypto";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { boxDir } from "@/server/box/box";
import type { Box } from "@/server/box/plan";
import { frozenBox, plain, queuedFor } from "@/server/box/tools";
import { KnownFailure } from "@/server/core/paid-call";
import { type McpTool, ToolMessage } from "@/server/engine/mcp/protocol";
import { openRegular } from "@/server/storage/regular-file";

// An algorithm film's code really runs, and its steps drive the picture (film/RUN.json). SECURITY CONTROL: film/ALGO.py is written
// by an AI, so it runs only in the film's sealed box, never here; what comes back is read as data and checked against one form.

export const ALGO_LIMITS = { seconds: 10, steps: 400, bytes: 512 * 1024, cases: 20 } as const;
const RUNNER = path.resolve("engine-kit/algo/run_algo.py");
const MAX_CODE = 256 * 1024;

const names = z.array(z.string().max(200)).max(2000);
const links = z.record(z.string(), z.string().nullable());
const values = z.record(z.string(), z.union([z.string(), z.number()]));
const spots = z.record(z.string(), z.string());
const stepSchema = z.object({ look: names.optional(), out: names.optional(), done: names.optional(), link: links.optional(), value: values.optional(), at: spots.optional(), count: z.union([z.literal(0), z.literal(1)]) }).strict();
const waySchema = z.object({ steps: z.array(stepSchema).min(1).max(ALGO_LIMITS.steps), count: z.number().int().min(0), answer: z.unknown() });
const runSchema = z.object({
  sha: z.string(),
  start: z.object({ items: names.min(1), link: links, value: values, at: spots }),
  fast: waySchema, plain: waySchema,
  /** wrong: the cases where the two ways differ; -1 is the film's own data. */
  cases: z.object({ n: z.literal(ALGO_LIMITS.cases), wrong: z.array(z.number().int()), fastAvg: z.number(), plainAvg: z.number() }),
});
/** look: the items the code looks at in this step; out: ruled out for good; done: settled or found; link, value and at: what changed. */
export type AlgoStep = z.infer<typeof stepSchema>;
export type AlgoWay = z.infer<typeof waySchema>;
export type AlgoRun = z.infer<typeof runSchema>;
export type AlgoResult = { ok: true; run: AlgoRun } | { ok: false; problem: string };

const NOTHING = "film/ALGO.py gave no result. It must hold START, DATA, CASES, fast(data, rec) and plain(data, rec), and must not stop Python itself.";

/** A saved run as it is on disk; `sha` is put in when it comes straight from the runner. */
export function parseRun(raw: string, sha?: string): AlgoResult {
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { ok: false, problem: NOTHING }; }
  const said = (json as { problem?: unknown } | null)?.problem;
  if (typeof said === "string") return { ok: false, problem: said.slice(0, 600) };
  const r = runSchema.safeParse(sha && typeof json === "object" && json !== null ? { ...json, sha } : json);
  return r.success ? { ok: true, run: r.data } : { ok: false, problem: `${NOTHING} (${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message})` };
}

async function textOf(file: string, max: number): Promise<string | "big" | null> {
  const fh = await openRegular(file).catch(() => null);
  if (!fh) return null;
  try {
    return (await fh.stat()).size > max ? "big" : await fh.readFile("utf8");
  } finally {
    await fh.close();
  }
}

/** Runs film/ALGO.py in the film's box and saves film/RUN.json. The same code is never run twice. `start`: starts the box, or
 *  says why it cannot. A problem is the AI's to repair; a KnownFailure is the box's, and stops the film before anything is paid for. */
export async function runAlgorithm(d: { box: Box; root: string; videoId: string; workDir: string; filmDir: string; signal: AbortSignal; start(): Promise<string | null> }): Promise<AlgoResult> {
  const code = await textOf(path.join(d.workDir, "film", "ALGO.py"), MAX_CODE);
  if (code === null) return { ok: false, problem: "film/ALGO.py is missing: write the algorithm there." };
  if (code === "big") return { ok: false, problem: "film/ALGO.py is too big: keep only the algorithm, its data and its cases." };
  const sha = createHash("sha256").update(code).digest("hex"), saved = path.join(d.filmDir, "RUN.json");
  const before = await textOf(saved, ALGO_LIMITS.bytes);
  const known = before ? parseRun(before) : null;
  if (known?.ok && known.run.sha === sha) return known;

  const stop = (why: string) => new KnownFailure(`The algorithm could not be checked, so the film stopped: ${why}`);
  return queuedFor<AlgoResult>(d.videoId)(async () => {
    const why = await d.start();
    if (why) throw stop(why);
    try {
      const base = boxDir(d.root, d.videoId), frozen = frozenBox(d.box, d.videoId);
      const dir = await plain(base, "algo");
      await frozen(async () => {
        await rm(dir, { recursive: true, force: true }); // an earlier run's result is never read as this one's
        await mkdir(dir, { recursive: true });
        await copyFile(RUNNER, path.join(dir, "run_algo.py"));
        await writeFile(path.join(dir, "ALGO.py"), code, { flag: "wx" });
      });
      const r = await d.box.run(d.videoId, `timeout ${ALGO_LIMITS.seconds} python3 -I /box/algo/run_algo.py /box/algo/ALGO.py /box/algo/RUN.json`, d.signal);
      if (r.timedOut || r.code === 124) return { ok: false, problem: `film/ALGO.py ran for more than ${ALGO_LIMITS.seconds} seconds and was stopped: use smaller data, or end its loop.` };
      const text = await frozen(async () => textOf(await plain(base, "algo/RUN.json"), ALGO_LIMITS.bytes));
      if (text === "big") return { ok: false, problem: "film/ALGO.py records too much: use smaller data." };
      const result = text === null ? { ok: false as const, problem: NOTHING } : parseRun(text, sha);
      if (result.ok) {
        await mkdir(d.filmDir, { recursive: true });
        await rm(saved, { force: true });
        await writeFile(saved, JSON.stringify(result.run), { flag: "wx" });
      }
      return result;
    } catch (e) {
      d.signal.throwIfAborted();
      if (e instanceof ToolMessage && /link/.test(e.message)) return { ok: false, problem: NOTHING };
      throw stop(e instanceof Error ? e.message.slice(0, 300) : "the sealed box did not answer.");
    } finally {
      await d.box.stop(d.videoId).catch(() => undefined);
    }
  })(undefined);
}

const STEPS_SAID = 60, NAMES_SAID = 12;
const few = (list: readonly string[]) => (list.length > NAMES_SAID ? `${list.slice(0, NAMES_SAID).join(", ")} and ${list.length - NAMES_SAID} others` : list.join(", "));
const pairs = (o: Record<string, string | number | null>) => few(Object.entries(o).map(([k, v]) => `${k} -> ${v ?? "nothing"}`));
const stepSaid = (s: AlgoStep): string =>
  [s.look && `look ${few(s.look)}`, s.out && `out ${few(s.out)}`, s.done && `done ${few(s.done)}`, s.link && `link ${pairs(s.link)}`, s.value && `value ${pairs(s.value)}`, s.at && `at ${pairs(s.at)}`, s.count === 0 && "not counted"].filter(Boolean).join("; ");

/** The run in words, for the writer and the reader of the script: every count they may say. */
export function runReport(r: AlgoResult): string {
  if (!r.ok) return `The code did not give a result: ${r.problem}`;
  const { run } = r;
  const way = (name: "fast" | "plain") => {
    const w = run[name], more = w.steps.length - STEPS_SAID;
    return `${name}: ${w.count} counted, answer ${JSON.stringify(w.answer)}\n${w.steps.slice(0, STEPS_SAID).map((s, i) => `${i + 1}. ${stepSaid(s)}`).join("\n")}${more > 0 ? `\n(${more} more)` : ""}`;
  };
  const wrong = run.cases.wrong.map((c) => (c < 0 ? "the film's own data" : `case ${c + 1}`));
  return `The app ran film/ALGO.py.\nAverage over the ${run.cases.n} cases: fast ${run.cases.fastAvg}, plain ${run.cases.plainAvg}.${wrong.length ? `\nWRONG: the two ways give different answers on ${wrong.join(", ")}.` : " Both ways always agree."}\n\n${way("fast")}\n\n${way("plain")}`;
}

/** The script writer's one tool that runs code. A box that is down never ends the chat: the app's own check stops the film. */
export const algoTool = (run: () => Promise<AlgoResult>): McpTool => ({
  name: "run_algorithm",
  description: "Runs film/ALGO.py in the app's sealed box, on the film's data and on its 20 cases, and says the real counts, answers and steps of both ways, or what is wrong with the code. Call it after every change to film/ALGO.py.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  run: async () => {
    try {
      return [{ type: "text", text: runReport(await run()) }];
    } catch (e) {
      if (!(e instanceof KnownFailure)) throw e;
      return [{ type: "text", text: `${e.message} Do not call it again: finish the files, and the app checks the counts itself later.` }];
    }
  },
});
