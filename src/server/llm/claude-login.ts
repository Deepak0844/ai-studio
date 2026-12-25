import { spawn as nodeSpawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { minimalEnv, type ClaudeChild, type SpawnClaude } from "./claude-code";

// SECURITY CONTROL: the only place the app starts `claude auth login`. Fixed arguments, no shell, the same minimal environment
// as every other claude child, an empty temp cwd. It needs no terminal: the program prints its sign-in link, then reads the
// code the owner pastes from stdin (measured in the compose spike). The pasted code is written to the child's stdin and
// nowhere else: never logged, audited, returned or kept. Every message handed back is a fixed sentence.

export const LOGIN_ARGS = ["auth", "login", "--claudeai"] as const;
/** Shape of the code the sign-in page shows: two url-safe parts joined by #. */
export const CODE_RE = /^[A-Za-z0-9_-]{20,200}#[A-Za-z0-9_-]{20,200}$/;
export const LOGIN_TIMEOUT_MS = 10 * 60_000;
const URL_WAIT_MS = 30_000;
const OUT_CAP = 64 * 1024;

export type LoginResult = { ok: boolean; message: string };
export type LoginState =
  | { phase: "idle" }
  | { phase: "waiting_code"; url: string; startedAt: number }
  | { phase: "finished"; ok: boolean; message: string; at: number };

// shortcut: the sign-in host is pinned to Claude's two (2.1.207 prints claude.com, 2.1.358 prints claude.ai); if the program
// changes host again, start() reports "did not print a login link".
export const loginUrlFrom = (stdout: string): string | null => /https:\/\/claude\.(?:com|ai)\/\S+/.exec(stdout)?.[0] ?? null;

export function loginOutcome(stdout: string, code: number | null): LoginResult {
  if (code === 0 && /Login successful/i.test(stdout)) return { ok: true, message: "Claude is connected." };
  if (/Login failed/i.test(stdout)) return { ok: false, message: "The code was not accepted. Start again and paste the new code." };
  return { ok: false, message: "The login did not finish. Start again." };
}

const NOT_WAITING: LoginResult = { ok: false, message: "No login is waiting. Click Connect again." };
const BAD_CODE: LoginResult = { ok: false, message: "That does not look like a code. Copy the whole code, including the part after #." };
const TIMED_OUT: LoginResult = { ok: false, message: "The login timed out. Start again." };

/** What differs between the two programs' sign-ins: the command, what its link and code look like, and what to say. */
export interface LoginProgram {
  cmd: string;
  args: readonly string[];
  url: (output: string) => string | null;
  code: RegExp;
  /** Whether the sign-in link may come on stderr. */
  stderrToo: boolean;
  outcome: (output: string, code: number | null) => LoginResult;
  name: string;
  badCode: LoginResult;
  missing: string;
}
export const CLAUDE_PROGRAM: LoginProgram = {
  cmd: "claude",
  args: LOGIN_ARGS,
  url: loginUrlFrom,
  code: CODE_RE,
  stderrToo: false,
  outcome: loginOutcome,
  name: "Claude",
  badCode: BAD_CODE,
  missing: "Claude Code is not installed or not on PATH.",
};
/** `agy login --no-browser` prints a Google link and reads the authorization code (or the whole callback address) from stdin. */
export const AGY_PROGRAM: LoginProgram = {
  cmd: "agy",
  args: ["login", "--no-browser"],
  url: (output) => /https:\/\/accounts\.google\.com\/o\/oauth2\/\S+(?=\s)/.exec(output)?.[0] ?? null,
  code: /^(?:https:\/\/antigravity\.google\/oauth-callback\?[\x21-\x7e]{1,2000}|[A-Za-z0-9_\/.~-]{10,2000})$/,
  stderrToo: true,
  outcome: (output, code) => {
    // Diagnostics: only the program's own error lines go to the server log, never the link or the pasted code.
    if (code !== 0) console.error("antigravity login failed", { code, lines: output.split("\n").filter((l) => /^(Error|E\d{4}|panic|fatal)/i.test(l.trim())).map((l) => l.slice(0, 200)).slice(-5) });
    if (code === 0) return { ok: true, message: "Antigravity is connected." };
    if (/account verification is required/i.test(output)) return { ok: false, message: "Google needs this account verified for its Antigravity plan. Verify it in Antigravity (open antigravity.google and sign in with it), or Connect again with a different Google account." };
    if (/invalid_grant|malformed auth code/i.test(output)) return { ok: false, message: "Google did not accept that code. Use the newest sign-in link only, then paste the whole address from the browser's address bar after you sign in." };
    if (/state mismatch/i.test(output)) return { ok: false, message: "That code belongs to an older sign-in link. Click Connect again, open only the new link, and paste the code from it." };
    return { ok: false, message: "The code was not accepted or the login did not finish. Start again." };
  },
  name: "Antigravity",
  badCode: { ok: false, message: "That does not look like a code. Copy the whole code from the sign-in page." },
  missing: "Antigravity is not installed or not on PATH.",
};

export interface ClaudeLoginDeps {
  program?: LoginProgram;
  spawn?: SpawnClaude;
  env?: Record<string, string | undefined>;
  killGroup?: (pid: number, sig: NodeJS.Signals) => void;
  killGraceMs?: number;
  timeoutMs?: number;
  urlWaitMs?: number;
  now?: () => number;
}

interface Run {
  child: ClaudeChild;
  cwd: string;
  stdout: string;
  timers: NodeJS.Timeout[];
  timedOut: boolean;
  done: boolean;
  pending?: Promise<LoginResult>;
  resolvePending?: (r: LoginResult) => void;
  rejectUrl?: (e: Error) => void;
}

export function createClaudeLogin(deps: ClaudeLoginDeps = {}) {
  const spawn = deps.spawn ?? (nodeSpawn as unknown as SpawnClaude);
  const killGroup = deps.killGroup ?? ((pid, sig) => { try { process.kill(-pid, sig); } catch { /* already gone */ } });
  const grace = deps.killGraceMs ?? 5000;
  const now = deps.now ?? Date.now;
  const program = deps.program ?? CLAUDE_PROGRAM;
  let st: LoginState = { phase: "idle" };
  let run: Run | undefined;
  let starting = false;

  const kill = (r: Run) => {
    if (r.child.pid === undefined || r.done) return;
    killGroup(r.child.pid, "SIGTERM");
    r.timers.push(setTimeout(() => {
      killGroup(r.child.pid!, "SIGKILL");
      r.timers.push(setTimeout(() => finish(r, null), grace)); // no 'close' after SIGKILL: give up so a new login can start
    }, grace));
  };

  function finish(r: Run, result: LoginResult | null) {
    if (r.done) return;
    r.done = true;
    r.timers.forEach(clearTimeout);
    for (const s of [r.child.stdin, r.child.stdout, r.child.stderr]) s.destroy();
    void rm(r.cwd, { recursive: true, force: true });
    const out = result ?? TIMED_OUT;
    r.rejectUrl?.(new Error(`${program.name} did not print a login link.`));
    r.resolvePending?.(out);
    if (run === r) { // a cancelled run was already detached
      run = undefined;
      st = { phase: "finished", ...out, at: now() };
    }
  }

  return {
    /** Starts the login and resolves with the sign-in link once the program prints it. */
    async start(): Promise<{ url: string }> {
      if (starting || run) throw new Error("A login is already waiting for its code.");
      starting = true;
      let r: Run;
      try {
        const cwd = await mkdtemp(path.join(tmpdir(), "yt-ai-login-"));
        let child: ClaudeChild;
        try {
          child = spawn(program.cmd, [...program.args], { cwd, env: minimalEnv(deps.env ?? process.env), shell: false, detached: true, stdio: ["pipe", "pipe", "pipe"] });
        } catch (e) {
          await rm(cwd, { recursive: true, force: true });
          throw e;
        }
        r = { child, cwd, stdout: "", timers: [], timedOut: false, done: false };
        run = r;
        st = { phase: "idle" };
      } finally {
        starting = false;
      }
      const run1 = r;
      run1.timers.push(setTimeout(() => { run1.timedOut = true; kill(run1); }, deps.timeoutMs ?? LOGIN_TIMEOUT_MS));
      return new Promise<{ url: string }>((resolve, reject) => {
        run1.rejectUrl = reject;
        run1.timers.push(setTimeout(() => { if (st.phase !== "waiting_code") kill(run1); }, deps.urlWaitMs ?? URL_WAIT_MS));
        const onData = (d: Buffer) => {
          if (run1.stdout.length < OUT_CAP) run1.stdout += String(d).slice(0, OUT_CAP - run1.stdout.length);
          const url = st.phase === "waiting_code" ? null : program.url(run1.stdout);
          if (url && run === run1) {
            st = { phase: "waiting_code", url, startedAt: now() };
            run1.rejectUrl = undefined;
            resolve({ url });
          }
        };
        run1.child.stdout.on("data", onData);
        run1.child.stderr.on("data", program.stderrToo ? onData : () => {}); // never shown
        run1.child.on("error", (e: Error & { code?: string }) => finish(run1, { ok: false, message: e.code === "ENOENT" ? program.missing : "The login could not start." }));
        run1.child.on("close", (code) => finish(run1, run1.timedOut ? TIMED_OUT : program.outcome(run1.stdout, code)));
        run1.child.stdin.on("error", () => {}); // EPIPE if the program exits early: the close handler decides
      });
    },

    /** Sends the pasted code to the waiting login and resolves with its outcome. A second call returns the first's answer. */
    async submit(raw: string): Promise<LoginResult> {
      const r = run;
      if (!r || st.phase !== "waiting_code") return NOT_WAITING;
      const code = raw.trim();
      if (!program.code.test(code)) return program.badCode;
      r.pending ??= new Promise<LoginResult>((res) => {
        r.resolvePending = res;
        r.child.stdin.end(code + "\n");
      });
      return r.pending;
    },

    cancel(): void {
      const r = run;
      if (!r) { st = { phase: "idle" }; return; }
      run = undefined;
      st = { phase: "idle" };
      kill(r);
    },

    state: (): LoginState => st,
  };
}

// One login per web process, kept on globalThis so `next dev` module reloads do not lose a login that is waiting for its code.
type Login = ReturnType<typeof createClaudeLogin>;
/** One login runner per program per web server process, kept across hot reloads. */
function shared(key: string, program: LoginProgram): Login {
  const g = globalThis as unknown as Record<symbol, Login | undefined>;
  return (g[Symbol.for(key)] ??= createClaudeLogin({ program }));
}
export const claudeLogin = (): Login => shared("aistudio.claudeLogin", CLAUDE_PROGRAM);
export const antigravityLogin = (): Login => shared("aistudio.antigravityLogin", AGY_PROGRAM);
