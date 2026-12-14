import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { McpServerSpec } from "@/server/engine/mcp/host";
import guard from "./agy-guard.cjs";

// What every Antigravity CLI (`agy`) run of this app shares: the command line, the two locks on its tools and the stream
// reader. agy runs shell commands and writes files without asking by default, so every run gets BOTH: permission deny rules
// (they hold even when the hook breaks) and a PreToolUse allow-list hook (agy-guard.cjs). Probed with agy 1.5.30.

// Next bundles this file for the web server, so the script is found from the app folder, not from import.meta.url.
export const GUARD_PATH = path.join(process.cwd(), "src", "server", "llm", "agy-guard.cjs");
/** Run folders sit here, never under /tmp: agy may write anywhere in /tmp without asking. */
export const AGY_TMP = "/var/tmp";

export interface AgyPolicy {
  run: string;
  read: string[];
  noRead: string[];
  write: string[];
  noWrite: string[];
  mcp: string[];
  search: boolean;
}

/** Where agy keeps the description it writes of each tools server; it reads them before a tool call. */
export const mcpSchemaDir = (home: string, server: string) => path.join(home, ".gemini", "antigravity-cli", "mcp", server);

// `toolTimeoutS`: agy fails a tool call after 3 minutes unless the server says otherwise (probed), and a render takes longer.
/** Writes the run folder's `.agents/`: the hook, its allow list and, for an engine run, the tools server. Throws when the guard script is missing: agy would then run with no hook. */
export async function writeAgyLocks(cwd: string, policy: AgyPolicy, server?: McpServerSpec, toolTimeoutS?: number): Promise<void> {
  if (!existsSync(GUARD_PATH)) throw new Error("The Antigravity guard script is missing.");
  const dir = path.join(cwd, ".agents");
  await mkdir(dir, { recursive: true });
  const policyPath = path.join(dir, "policy.json");
  const quoted = (p: string) => `'${p.replaceAll("'", "'\\''")}'`;
  const command = `${quoted(process.execPath)} ${quoted(GUARD_PATH)} ${quoted(policyPath)}`;
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(path.join(dir, "hooks.json"), JSON.stringify({ guard: { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command }] }] } }));
  if (server) await writeFile(path.join(dir, "mcp_config.json"), JSON.stringify({ mcpServers: { engine: { ...server, ...(toolTimeoutS && { timeoutSeconds: toolTimeoutS }) } } }), { mode: 0o600 });
}

export function agyArgs(policy: AgyPolicy, home: string, o: { model?: string; conversation?: string } = {}): string[] {
  const permissions = {
    // Headless agy refuses even a write inside its own folder unless a rule allows it (only /tmp is automatic). Deny wins over allow.
    allow: [
      ...policy.mcp.flatMap((s) => [`mcp(${s}/*)`, `read_file(${mcpSchemaDir(home, s)})`]),
      ...policy.read.map((p) => `read_file(${p})`),
      ...policy.write.map((p) => `write_file(${p})`),
    ],
    deny: ["command(*)", "read_url(*)", "execute_url(*)", ...policy.noRead.map((p) => `read_file(${p})`), ...policy.noWrite.map((p) => `write_file(${p})`)],
  };
  return [
    "--settings", JSON.stringify({ permissions }),
    "--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands",
    ...(o.model && o.model !== "default" ? ["--model", o.model] : []),
    ...(o.conversation ? ["--conversation", o.conversation] : []),
    "-p=",
  ];
}

/** The prompt on stdin, never in the arguments. */
export const agyInput = (text: string): string => JSON.stringify({ event: "user", message: { role: "user", content: text } }) + "\n";

export interface AgyUsage { input: number; output: number; cacheRead: number }
export interface AgyResult { status: string; response: string; error: string }
export interface AgyStep {
  conversationId?: string;
  /** One finished reply's token counts. `output` includes the thinking tokens. */
  usage?: AgyUsage;
  /** Characters of reply text in this line. */
  chars?: number;
  /** A finished (not refused) tool call, and whether the allow list permits it. */
  tool?: { name: string; ok: boolean };
  result?: AgyResult;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** One stream-json line; null for anything else. */
export function readAgyLine(line: string, policy: AgyPolicy): AgyStep | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (j?.event === "init") return { conversationId: str(j.conversation_id) };
  if (j?.event === "result") {
    const r = (j.result ?? {}) as Record<string, unknown>;
    return { conversationId: str(r.conversation_id), result: { status: str(r.status), response: str(r.response), error: str(r.error) } };
  }
  if (j?.event !== "step_update") return null;
  const s = (j.step_update ?? {}) as Record<string, unknown>;
  const u = s.usage as Record<string, unknown> | undefined;
  const info = s.tool_info as { parameters?: Record<string, unknown> } | undefined;
  const name = str(s.tool_name);
  return {
    ...(str(s.text_delta) && { chars: str(s.text_delta).length }),
    ...(u && s.state === "DONE" && { usage: { input: num(u.input_tokens), output: num(u.output_tokens), cacheRead: num(u.cache_read_tokens) } }),
    ...(s.step_type === "tool" && s.state === "DONE" && { tool: { name, ok: guard.allowed(policy, name, info?.parameters) } }),
  };
}

export const AGY_LOGIN = /not signed in|please sign in|unauthenticated|authentication (?:failed|required)/i;
export const AGY_LIMIT = /RESOURCE_EXHAUSTED|quota (?:exceeded|exhausted|reached)|exceeded your (?:current )?quota|rate limit|\b429\b/i;
