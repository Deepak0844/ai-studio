import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { LanguageModel } from "ai";
import { NotProcessedError } from "@/server/core/error-class";
import { createSemaphore } from "@/server/core/semaphore";
import { KnownFailure } from "@/server/core/paid-call";
import { AGY_LIMIT, AGY_LOGIN, AGY_TMP, agyArgs, agyInput, readAgyLine, writeAgyLocks, type AgyPolicy, type AgyUsage } from "./agy";
import { BUSY_SUFFIX, callTimeoutMs, minimalEnv, own, promptParts, runOnce, type ClaudeCodeDeps, type ClaudeCodeResult, type Ran } from "./claude-code";

// Text-only language model backed by the Antigravity CLI (`agy`, Google sign-in), the alternative to claude-code.ts with the
// same rules: no shell, prompt on stdin, an empty temp folder deleted after, a minimal env, a timeout that kills the process
// group, one process at a time, a daily cap taken before the start, and only our own fixed error sentences.
// Differences: agy cannot be started with tools off, so every tool is denied by agy.ts, and pictures are written into the
// folder for it to open (its stdin takes text only), so those files are the only thing it may read.

export type AntigravityDeps = ClaudeCodeDeps;

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const MAX_STDOUT = 8 * 1024 * 1024;
const PREFACE = "You are a text generator inside an app. Follow the instructions below and reply with only the requested output.";
const MAYBE = "It may or may not have used the subscription for this call.";
const UNKNOWN = `Antigravity did not finish cleanly. ${MAYBE}`;
export const AGY_BUSY = `Antigravity ${BUSY_SUFFIX}`;
export const AGY_LOGIN_MESSAGE = "Antigravity is not signed in on this machine. Sign in on the Models page.";
const CANCELLED = "The stage was cancelled, so Antigravity was stopped.";
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

const refuse = (msg: string) => own(new KnownFailure(msg));
const queue = createSemaphore(1);

function interpret(r: Ran, policy: AgyPolicy): { text: string; input: number; output: number } {
  if (r.failed === "aborted") throw refuse(CANCELLED);
  if (r.failed === "missing") throw refuse("Antigravity is not installed or not on PATH");
  if (r.failed) throw own(new Error(r.failed === "timeout" ? `Antigravity took too long and was stopped. ${MAYBE}` : UNKNOWN));
  const steps = r.stdout.split("\n").flatMap((l) => readAgyLine(l, policy) ?? []);
  if (steps.some((s) => s.tool && !s.tool.ok)) throw own(new Error("Antigravity used a tool this app does not allow, so the answer was thrown away."));
  const result = steps.findLast((s) => s.result)?.result;
  if (!result || result.status !== "SUCCESS" || r.code !== 0) {
    const said = result?.error || r.stderr;
    if (AGY_LIMIT.test(said)) throw own(new NotProcessedError("Antigravity says the usage limit or rate limit is reached. Try again later.", { status: 429 }));
    if (AGY_LOGIN.test(said)) throw own(new NotProcessedError(AGY_LOGIN_MESSAGE, { status: 401 }));
    throw own(new Error(UNKNOWN));
  }
  if (!result.response.trim()) throw own(new Error(UNKNOWN));
  const used = steps.flatMap((s) => s.usage ?? []);
  const sum = (k: keyof AgyUsage) => used.reduce((a, u) => a + u[k], 0);
  return { text: result.response, input: sum("input") + sum("cacheRead"), output: sum("output") };
}

export function createAntigravityModel(modelId: string, deps: AntigravityDeps): LanguageModel {
  return {
    specificationVersion: "v4",
    provider: "antigravity",
    modelId,
    supportedUrls: {},
    async doGenerate(options) {
      if (!MODEL_ID.test(modelId)) throw refuse("That Antigravity model id is not allowed.");
      if ((options.tools?.length ?? 0) > 0) throw refuse("Antigravity runs with tools off here, so it cannot run tool steps.");
      const { text: prompt, images } = promptParts(options.prompt as Parameters<typeof promptParts>[0]);
      if (!(await deps.gate.enabled())) throw refuse("Antigravity is switched off. Turn it on in Settings > Models.");
      const signal = options.abortSignal;
      if (deps.noWait && queue.busy()) throw refuse(AGY_BUSY);
      const { ran, policy } = await queue.run(async () => {
        if (signal?.aborted) throw refuse(CANCELLED);
        if (!(await deps.gate.takeSlot())) throw refuse("daily Antigravity cap reached. It resets at midnight UTC.");
        const cwd = await realpath(await mkdtemp(path.join(AGY_TMP, "yt-agy-")));
        try {
          const env = minimalEnv(deps.env ?? process.env);
          const files = images.map((img, i) => path.join(cwd, `picture-${i + 1}.${EXT[img.mediaType]}`));
          await Promise.all(images.map((img, i) => writeFile(files[i]!, Buffer.from(img.base64, "base64"))));
          const policy: AgyPolicy = { run: cwd, read: files, noRead: [path.join(cwd, ".agents")], write: [], noWrite: [cwd], mcp: [], search: false };
          await writeAgyLocks(cwd, policy);
          const pictures = files.length ? `\nOpen these picture files with your file reading tool before answering: ${files.map((f, i) => `picture ${i + 1} is ${f}`).join("; ")}.` : "\nUse no tools.";
          const ran = await runOnce({ maxStdoutBytes: MAX_STDOUT, ...deps }, "agy", cwd, agyArgs(policy, env.HOME ?? "", { model: modelId }), agyInput(`${PREFACE}${pictures}\n\n${prompt}`), signal, deps.timeoutMs ?? callTimeoutMs(options.maxOutputTokens));
          return { ran, policy };
        } finally {
          await rm(cwd, { recursive: true, force: true });
        }
      });
      const note = async (result: ClaudeCodeResult) => {
        try {
          await deps.gate.record?.({ result });
        } catch {
          // the status box is best effort
        }
      };
      let got: ReturnType<typeof interpret>;
      try {
        got = interpret(ran, policy);
      } catch (e) {
        const status = e instanceof NotProcessedError ? e.status : undefined;
        if (ran.failed !== "aborted") await note(ran.failed === "missing" ? "not_found" : status === 429 ? "limit_reached" : status === 401 ? "not_logged_in" : "failed");
        throw e;
      }
      await note("ready");
      return {
        content: [{ type: "text", text: got.text }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: got.input, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: got.output, text: got.output, reasoning: undefined },
        },
        warnings: [],
      };
    },
    async doStream() {
      throw refuse("Antigravity does not stream here.");
    },
  };
}
