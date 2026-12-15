import { EventEmitter } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it, vi } from "vitest";
import { GUARD_PATH, agyArgs, readAgyLine, type AgyPolicy } from "@/server/llm/agy";
import guard from "@/server/llm/agy-guard.cjs";
import { createAntigravityModel } from "@/server/llm/antigravity";
import type { ClaudeCodeResult, SpawnClaude } from "@/server/llm/claude-code";
import { AGY_PROGRAM } from "@/server/llm/claude-login";
import { createAiSdkStep } from "@/server/llm/ai-sdk-step";

// Every test fakes the process: the real `agy` binary is never started here.

const policy: AgyPolicy = { run: "/r", read: ["/r", "/s"], noRead: ["/r/.agents"], write: ["/r"], noWrite: ["/r/.agents", "/r/ref"], mcp: ["engine"], search: false };

describe("agy allow list", () => {
  it.each([
    ["read_file", { Path: "/r/a.txt" }, true],
    ["read_file", { Path: "a.txt" }, true],
    ["read_file", { Path: "/r/.agents/mcp_config.json" }, false],
    ["read_file", { Path: "/r/../etc/passwd" }, false],
    ["read_file", { Path: "/rx/a" }, false],
    ["read_file", {}, false],
    ["write_file", { Path: "/r/out.tsx" }, true],
    ["edit_file", { Path: "/r/ref/a" }, false],
    ["write_file", { Path: "/tmp/x" }, false],
    ["call_mcp_tool", { ServerName: "engine" }, true],
    ["call_mcp_tool", { ServerName: "other" }, false],
    ["run_command", { CommandLine: "id" }, false],
    ["search_web", { query: "x" }, false],
    ["invoke_subagent", {}, false],
  ])("%s %j -> %s", (name, args, ok) => {
    expect(guard.allowed(policy, name, args)).toBe(ok);
  });

  it("search is allowed only when the run has it", () => {
    expect(guard.allowed({ ...policy, search: true }, "search_web", {})).toBe(true);
  });

  it("as a hook it answers allow or deny, and denies when it cannot read its input", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "agy-guard-"));
    const file = path.join(dir, "policy.json");
    writeFileSync(file, JSON.stringify(policy));
    const ask = (input: string, p = file) => JSON.parse(execFileSync(process.execPath, [GUARD_PATH, p], { input }).toString()).decision;
    expect(ask(JSON.stringify({ toolCall: { name: "read_file", args: { Path: "/r/a" } } }))).toBe("allow");
    expect(ask(JSON.stringify({ toolCall: { name: "run_command", args: {} } }))).toBe("deny");
    expect(ask("not json")).toBe("deny");
    expect(ask(JSON.stringify({ toolCall: { name: "finish" } }), "/nonexistent")).toBe("deny");
    rmSync(dir, { recursive: true, force: true });
  });

  it("every run also carries deny rules, which hold when the hook breaks", () => {
    const args = agyArgs(policy, "/h");
    const settings = JSON.parse(args[args.indexOf("--settings") + 1]!) as { permissions: { deny: string[] } };
    expect(settings.permissions.deny).toEqual(expect.arrayContaining(["command(*)", "read_url(*)", "execute_url(*)", "write_file(/r/ref)", "read_file(/r/.agents)"]));
  });

  it("allows the run's own folders by rule, or headless agy refuses to write there", () => {
    const args = agyArgs(policy, "/h");
    const settings = JSON.parse(args[args.indexOf("--settings") + 1]!) as { permissions: { allow: string[] } };
    expect(settings.permissions.allow).toEqual(expect.arrayContaining(["read_file(/r)", "write_file(/r)", "mcp(engine/*)"]));
  });

  it("flags a finished tool call outside the list, not a refused one", () => {
    const step = (state: string) => JSON.stringify({ event: "step_update", step_update: { step_type: "tool", state, tool_name: "run_command", tool_info: { parameters: { CommandLine: "id" } } } });
    expect(readAgyLine(step("DONE"), policy)?.tool).toEqual({ name: "run_command", ok: false });
    expect(readAgyLine(step("ERROR"), policy)?.tool).toBeUndefined();
  });
});

const usage = { input_tokens: 10, output_tokens: 7, cache_read_tokens: 3 };
const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join("\n") + "\n";
const reply = { event: "step_update", step_update: { step_type: "agent_response", state: "DONE", usage } };
const result = (over: object = {}) => ({ event: "result", result: { status: "SUCCESS", response: '{"title":"hi"}', ...over } });

function harness(stdout: string, code = 0, stderr = "") {
  const seen: { cmd: string; args: string[]; cwd: string; stdin: string; files: string[] } = { cmd: "", args: [], cwd: "", stdin: "", files: [] };
  const outcomes: ClaudeCodeResult[] = [];
  const spawn: SpawnClaude = (cmd, args, opts) => {
    Object.assign(seen, { cmd, args, cwd: opts.cwd });
    const child = Object.assign(new EventEmitter(), { pid: 4242, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
    child.stdin.on("data", (d) => (seen.stdin += d));
    child.stdin.on("finish", () => {
      seen.files = ["hooks.json", "policy.json", "../picture-1.png"].filter((f) => existsSync(path.join(opts.cwd, ".agents", f)));
      if (seen.files.includes("policy.json")) seen.files.push(readFileSync(path.join(opts.cwd, ".agents", "policy.json"), "utf8"));
      child.stdout.end(stdout);
      child.stderr.end(stderr);
      setImmediate(() => child.emit("close", code, null));
    });
    return child;
  };
  const model = createAntigravityModel("default", { spawn, gate: { enabled: async () => true, takeSlot: async () => true, record: async (o) => void outcomes.push(o.result) } });
  const step = createAiSdkStep(model, [], 100);
  return { seen, outcomes, run: () => step([{ role: "user", content: "secret prompt" }], "t", new AbortController().signal) };
}

describe("Antigravity text model", () => {
  it("runs agy in a locked folder outside /tmp, the prompt on stdin only, and deletes the folder", async () => {
    const h = harness(lines(reply, result()));
    const r = await h.run();
    expect(JSON.stringify(r)).toContain("title");
    expect(h.seen.cmd).toBe("agy");
    expect(h.seen.args.join(" ")).not.toContain("secret prompt");
    expect(h.seen.stdin).toContain("secret prompt");
    expect(h.seen.cwd).not.toMatch(/^\/(private\/)?tmp\//);
    expect(h.seen.files.slice(0, 2)).toEqual(["hooks.json", "policy.json"]);
    expect(JSON.parse(h.seen.files[2]!)).toMatchObject({ write: [], mcp: [] });
    expect(existsSync(h.seen.cwd)).toBe(false);
    expect(h.outcomes).toEqual(["ready"]);
  });

  it("throws the answer away when a tool outside the list succeeded", async () => {
    const tool = { event: "step_update", step_update: { step_type: "tool", state: "DONE", tool_name: "run_command", tool_info: { parameters: {} } } };
    const h = harness(lines(tool, reply, result()));
    await expect(h.run()).rejects.toThrow(/does not allow/);
    expect(h.outcomes).toEqual(["failed"]);
  });

  it.each([
    ["RESOURCE_EXHAUSTED: quota", "limit_reached"],
    ["not signed in; run 'agy login'", "not_logged_in"],
    ["something else", "failed"],
  ])("classifies %s", async (error, outcome) => {
    const h = harness(lines(result({ status: "ERROR", response: "", error })), 1);
    await expect(h.run()).rejects.toThrow(/Antigravity/);
    expect(h.outcomes).toEqual([outcome]);
  });
});

describe("Antigravity sign-in", () => {
  const out = "Open this URL in a browser to sign in with Google:\n\n  https://accounts.google.com/o/oauth2/auth?client_id=x&state=y\n\nPaste the authorization code";
  it("reads the Google link and takes a code or the whole callback address", () => {
    expect(AGY_PROGRAM.url(out)).toBe("https://accounts.google.com/o/oauth2/auth?client_id=x&state=y");
    expect(AGY_PROGRAM.code.test("4/0AeanS0abc_def-ghi")).toBe(true);
    expect(AGY_PROGRAM.code.test("https://antigravity.google/oauth-callback?code=4%2F0abc&state=y")).toBe(true);
    expect(AGY_PROGRAM.code.test("two words")).toBe(false);
    expect(AGY_PROGRAM.code.test("https://evil.example/?code=abc")).toBe(false);
  });

  describe("when the login ends", () => {
    it("says connected on success and logs nothing", () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect(AGY_PROGRAM.outcome("", 0)).toEqual({ ok: true, message: "Antigravity is connected." });
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });
    it.each([
      ["Error: account verification is required for this plan", /needs this account verified/],
      ["Error: invalid_grant", /did not accept that code/],
      ["Error: malformed auth code", /did not accept that code/],
      ["Error: state mismatch", /older sign-in link/],
      ["something unexpected", /did not finish\. Start again/],
    ])("explains %s", (output, message) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const r = AGY_PROGRAM.outcome(output, 1);
      expect(r.ok).toBe(false);
      expect(r.message).toMatch(message);
      log.mockRestore();
    });
    it("logs only the program's own error lines, never the sign-in link or the pasted code", () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      AGY_PROGRAM.outcome(`${out}\n4/0AeanS0secret_code\nError: invalid_grant\npanic: boom`, 1);
      expect(log).toHaveBeenCalledOnce();
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).toContain("invalid_grant");
      expect(logged).not.toContain("accounts.google.com");
      expect(logged).not.toContain("secret_code");
      log.mockRestore();
    });
  });
});
