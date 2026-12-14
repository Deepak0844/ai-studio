import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { closeStaleRunsOf, finishEngineRun, startEngineRun, type EngineRunDetails, type EngineUsage } from "@/server/db/engine-runs";
import { AGY_LIMIT, AGY_LOGIN, AGY_TMP, agyArgs, agyInput, mcpSchemaDir, readAgyLine, writeAgyLocks, type AgyPolicy, type AgyResult } from "@/server/llm/agy";
import { minimalEnv } from "@/server/llm/claude-code";
import { argsHash, commandLabelOf, readProcInfo } from "@/server/render/proc-info";
import type { EngineDeps, EngineRequest, EngineResult } from "./run";
import { startToolsHost, type ToolsHost } from "./mcp/host";
import { checkAfterRun, prepareWorkspace, type Snapshot } from "./workspace";

// The same engine run as run.ts, on the Antigravity CLI (`agy`) instead of Claude Code: the same locked folder, tools host,
// after-run folder check and engine_runs row. What differs, because agy differs:
// - its tools are locked by agy.ts (deny rules and a hook), and a run is stopped if a tool outside the allow list succeeds;
// - it has no price, so no rupee stop: a run stops at `tokenLimit` tokens or `maxTurns` replies;
// - it names its own conversations, so the app keeps which one belongs to each of its session ids.

/** Outside /tmp (agy may write anywhere in /tmp) and with no Claude Code project above it. */
export const agyEngineRoot = (): string => path.join(realpathSync(AGY_TMP), "aistudio-engine");

const MAX_STDOUT = 128 * 1024 * 1024;
const MAX_LISTED = 400;

const say = (message: string): EngineResult => ({ ok: false, limit: false, message });

/** Which of agy's conversations carries on the app's session `id`: kept beside them, in the home volume. */
const sessionFile = (home: string, id: string) => path.join(home, ".gemini", "antigravity-cli", "aistudio-sessions", id);

function policyFor(kind: EngineRequest["kind"], workDir: string, home: string, search: boolean): AgyPolicy {
  const at = (...p: string[]) => path.join(workDir, ...p);
  return {
    run: workDir,
    read: [workDir, mcpSchemaDir(home, "engine")],
    noRead: [at(".agents")],
    write: kind === "research" ? [at("draft")] : [workDir],
    noWrite: [at(".agents"), at(".claude"), at("ref"), at("input")],
    mcp: ["engine"],
    search,
  };
}

/** agy has other tool names than Claude, and no tool that lists a folder without a shell, so the run is told both. */
function preface(before: Snapshot, tools: readonly string[], search: boolean): string {
  const files = [...before.entries].filter(([r, e]) => e.type === "file" && r.startsWith("work/") && !r.startsWith("work/.agents/")).map(([r]) => r.slice("work/".length));
  return [
    "How your tools work here. You have no shell and no browser: never try to run a command.",
    "Read files with your file reading tool, search them with your search tools, and write them with your file writing and editing tools.",
    `Every other tool these instructions name belongs to the MCP server "engine"; call it with call_mcp_tool (ServerName "engine"). Its tools: ${tools.join(", ") || "none"}.`,
    "Where the instructions say mcp__engine__<name>, call the tool <name> on that server.",
    search ? "You may search the web with search_web." : "You have no web search.",
    `Skills, when the instructions mention them, are plain files under .claude/skills/. Files in the folder now${files.length > MAX_LISTED ? ` (first ${MAX_LISTED})` : ""}:`,
    files.slice(0, MAX_LISTED).join("\n") || "(none)",
    "",
    "",
  ].join("\n");
}

interface Exit { code: number | null; timedOut: boolean; aborted: boolean; stopped: string | null; result: AgyResult | null; usage: EngineUsage; turns: number; toolCalls: Record<string, number>; stderr: string }

interface Launch { cmd: { cmd: string; prefix: string[] }; args: string[]; cwd: string; env: Record<string, string>; input: string; policy: AgyPolicy; timeoutMs: number; tokenLimit: number; maxTurns: number; onConversation(id: string): void }

function launch(d: EngineDeps, l: Launch, req: EngineRequest): Promise<Exit> {
  return new Promise((resolve) => {
    const child = spawn(l.cmd.cmd, [...l.cmd.prefix, ...l.args], { cwd: l.cwd, env: l.env as NodeJS.ProcessEnv, shell: false, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    const started = Date.now();
    let timedOut = false;
    let aborted = false;
    let stopped: string | null = null;
    let result: AgyResult | null = null;
    let conversation = "";
    let stderr = "";
    let buf = "";
    let size = 0;
    let turns = 0;
    let chars = 0;
    const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, costUsdEquiv: 0 };
    const toolCalls: Record<string, number> = {};
    const killGroup = () => {
      const pid = child.pid;
      if (!pid) return;
      try { process.kill(-pid, "SIGTERM"); } catch { /* gone */ }
      setTimeout(() => { try { process.kill(-pid, "SIGKILL"); } catch { /* gone */ } }, d.killGraceMs ?? 2000).unref();
    };
    const stop = (why: string) => {
      if (stopped) return;
      stopped = why;
      killGroup();
    };
    // The watcher gets "<synthetic>" as the model: it moves the progress bar and leaves the rupee meter alone (no price).
    const watch = () => {
      const why = req.watch?.({ id: `reply-${turns + 1}`, model: "<synthetic>", usage: {}, chars });
      if (why) stop(why);
    };
    const onLine = (line: string) => {
      const s = readAgyLine(line, l.policy);
      if (!s) return;
      if (s.conversationId && s.conversationId !== conversation) l.onConversation((conversation = s.conversationId));
      if (s.chars) {
        chars += s.chars;
        watch();
      }
      if (s.usage) {
        usage.inputTokens += s.usage.input;
        usage.outputTokens += s.usage.output;
        usage.cacheReadTokens += s.usage.cacheRead;
        turns += 1;
        chars = 0;
        if (usage.inputTokens + usage.outputTokens + usage.cacheReadTokens > l.tokenLimit) stop(`Stopped: the run used more than its limit of ${l.tokenLimit} tokens.`);
        if (turns > l.maxTurns) stop("Antigravity used all its turns without finishing.");
      }
      if (s.tool) {
        const name = /^[a-z_]{1,40}$/.test(s.tool.name) ? s.tool.name : "other";
        toolCalls[name] = (toolCalls[name] ?? 0) + 1;
        if (!s.tool.ok) stop(`The run was stopped: Antigravity used a tool this app does not allow (${name}).`);
      }
      if (s.result) result = s.result;
    };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, l.timeoutMs);
    const onAbort = () => { aborted = true; killGroup(); };
    if (req.signal.aborted) onAbort();
    else req.signal.addEventListener("abort", onAbort, { once: true });
    // Tracked for the orphan sweep, as in run.ts.
    let startedAtEpoch = Math.floor(started / 1000);
    let registered = false;
    let registering: Promise<void> = Promise.resolve();
    if (child.pid && d.registry) {
      const pid = child.pid;
      registering = (async () => {
        const info = await readProcInfo(pid);
        if (!info) return;
        startedAtEpoch = info.startedAtEpoch;
        await d.registry!.register({ pid, startedAtEpoch, commandLabel: commandLabelOf(info.args), argsSha256: argsHash(info.args), stageRunId: req.stageRunId });
        registered = true;
      })().catch(() => killGroup());
    }
    child.stdout.on("data", (c: Buffer) => {
      size += c.length;
      if (size > (d.maxStdoutBytes ?? MAX_STDOUT)) return stop("Antigravity wrote more than the app allows for one run, so the run was stopped.");
      buf += c.toString("utf8");
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        onLine(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    });
    child.stderr.on("data", (c: Buffer) => {
      if (stderr.length < 4096) stderr += String(c);
    });
    child.on("error", () => undefined);
    child.on("close", (code) => {
      clearTimeout(timer);
      req.signal.removeEventListener("abort", onAbort);
      const pid = child.pid;
      void registering.then(() => (pid && d.registry && registered ? d.registry.unregister(pid, startedAtEpoch) : undefined)).catch(() => undefined);
      resolve({ code, timedOut, aborted, stopped, result, usage, turns, toolCalls, stderr });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(l.input);
  });
}

const ACTIVE_RUNS = new Set<string>();

export async function runAgyEngine(d: EngineDeps, req: EngineRequest): Promise<EngineResult> {
  if (!d.config.enabled) return say("The new engine is switched off in Settings.");
  let started = await startEngineRun(d.db, { videoId: req.videoId, stageRunId: req.stageRunId, kind: req.kind });
  if (!started.ok && (await closeStaleRunsOf(d.db, req.videoId, ACTIVE_RUNS)) > 0) {
    started = await startEngineRun(d.db, { videoId: req.videoId, stageRunId: req.stageRunId, kind: req.kind });
  }
  if (!started.ok) return say("Another engine run of this video is still going.");
  const runId = started.id;
  ACTIVE_RUNS.add(runId);
  let host: ToolsHost | null = null;
  let locks: string | null = null;
  try {
    const env = minimalEnv(d.env ?? process.env);
    const home = env.HOME ?? "";
    let conversation: string | undefined;
    if (req.session?.resume) {
      conversation = await readFile(sessionFile(home, req.session.id), "utf8").then((t) => t.trim(), () => undefined);
      if (!conversation) {
        const message = "Antigravity had not saved this film's session. Press Run again to start a new one.";
        await finishEngineRun(d.db, runId, { status: "failed", error: message });
        return { ok: false, limit: false, message, noSession: true };
      }
    }
    const ws = await prepareWorkspace(d.root, req.videoId, d.seeds ?? {}, req.inputs ?? {}, { keep: req.keepWork });
    const tools = d.tools?.(ws) ?? [];
    host = await startToolsHost({ runDir: ws.dir, tools });
    // Anything an earlier run left in .agents (agy loads hooks and servers from there) is thrown away first.
    locks = path.join(ws.workDir, ".agents");
    await rm(locks, { recursive: true, force: true });
    if (req.kind === "research") await mkdir(path.join(ws.workDir, "draft"), { recursive: true });
    const policy = policyFor(req.kind, ws.workDir, home, !!req.search);
    const limitS = req.long ? d.config.longBuildTimeoutS : d.config.buildTimeoutS;
    await writeAgyLocks(ws.workDir, policy, host.server, limitS); // a tool may take as long as the run
    const before = await ws.snapshot();
    const link = [...before.entries].find(([, e]) => e.type === "link")?.[0];
    if (link) {
      const message = `The film folder holds a shortcut (${link}), so the run was not started.`;
      await finishEngineRun(d.db, runId, { status: "failed", error: message });
      return say(message);
    }
    let saving: Promise<unknown> = Promise.resolve();
    const exit = await launch(d, {
      cmd: d.command ?? { cmd: "agy", prefix: [] },
      // The model names in the engine settings are Claude's: agy runs on its own default.
      args: agyArgs(policy, home, { conversation }),
      cwd: ws.workDir,
      env,
      input: agyInput(preface(before, tools.map((t) => t.name), !!req.search) + req.prompt),
      policy,
      timeoutMs: limitS * 1000,
      tokenLimit: d.config.tokenLimit,
      maxTurns: d.config.maxTurns,
      onConversation: (id) => {
        if (!req.session) return;
        const file = sessionFile(home, req.session.id);
        saving = mkdir(path.dirname(file), { recursive: true }).then(() => writeFile(file, id)).catch(() => undefined);
      },
    }, req);
    await saving;
    const after = await ws.snapshot();
    await host.close();
    host = null;
    const { usage, turns } = exit;
    const details: EngineRunDetails = { model: "antigravity", durationMs: null, durationApiMs: null, toolCalls: exit.toolCalls };
    const end = async (status: "succeeded" | "failed" | "killed", message: string | null, ok?: EngineResult): Promise<EngineResult> => {
      await finishEngineRun(d.db, runId, { status, usage, turns, details, ...(message ? { error: message } : {}) });
      return ok ?? { ok: false, limit: false, message: message ?? "Antigravity stopped with an error.", usage, turns };
    };
    if (exit.stopped) return end("killed", exit.stopped.slice(0, 500));
    if (exit.aborted) return end("killed", "The run was cancelled.");
    if (exit.timedOut) return end("killed", `The Antigravity run took longer than its ${Math.max(1, Math.round(limitS / 60))} min limit and was stopped.`);
    const problems = checkAfterRun(before, after);
    if (problems.length > 0) return end("failed", `The run broke its folder rules (${problems.slice(0, 3).join("; ")}).`);
    const r = exit.result;
    if (r?.status !== "SUCCESS" || exit.code !== 0) {
      const said = r?.error || exit.stderr;
      if (AGY_LIMIT.test(said)) {
        const resumeAt = new Date((d.now ?? (() => new Date()))().getTime() + d.config.limitRetryS * 1000);
        await finishEngineRun(d.db, runId, { status: "limit", usage, turns, resumeAt, details });
        return { ok: false, limit: true, resumeAt, usage, turns };
      }
      if (AGY_LOGIN.test(said)) return end("failed", "Antigravity is not signed in. Open Settings → Models, press Connect Antigravity, then run the step again.");
      if (!r) return end("failed", "Antigravity was cut off before it finished (the app restarted, the computer slept, or it crashed). Press Run again.");
      return end("failed", "Antigravity stopped with an error.");
    }
    return end("succeeded", null, { ok: true, text: r.response, usage, turns, workDir: ws.workDir });
  } catch {
    await finishEngineRun(d.db, runId, { status: "failed", error: "The engine run could not be set up." }).catch(() => undefined);
    return say("The engine run could not be set up.");
  } finally {
    ACTIVE_RUNS.delete(runId);
    // Removed before the work folder is copied anywhere: it holds the run's one-time token.
    if (locks && existsSync(locks)) await rm(locks, { recursive: true, force: true }).catch(() => undefined);
    await host?.close().catch(() => undefined);
  }
}
