import { randomUUID } from "node:crypto";
import type pg from "pg";
import { planAiSource, readRemembered } from "@/server/core/ai-source";
import { LOCAL_AI, STAGES, capabilitiesSchema, checkModelUsable, eligibleForStage, type LocalAi, type ModelRow } from "@/server/core/llm-catalog";
import { recordAudit } from "@/server/db/audit";
import { CatalogError, createModelIn, listModels, listRoutes, localServices, lockModels } from "@/server/db/llm-models";
import { getSetting, setSessionSettings, type Actor } from "@/server/db/settings";
import { createAiSdkStep } from "@/server/llm/ai-sdk-step";
import { AGY_BUSY, createAntigravityModel } from "@/server/llm/antigravity";
import { BUSY, createClaudeCodeModel, type ClaudeCodeDeps, type ClaudeCodeGate, type ClaudeCodeOutcome, type ClaudeCodeResult } from "@/server/llm/claude-code";

// The Claude Code and Antigravity switches, daily caps, last-call status, Test connection and the "AI source" switch (ADR 0014).

// Both local AI programs (Claude Code and Antigravity) keep the same switch, cap, counter and status, under their own name:
// setting keys `<ai>.*`, tables `<ai>_daily_calls` and `<ai>_status`. `ai` is one of LOCAL_AI's two keys, never user text.

export async function localAiEnabled(db: pg.Pool | pg.PoolClient, ai: LocalAi): Promise<boolean> {
  return (await getSetting(db, `${ai}.enabled`)) === true;
}

/** Counts one call against today's (UTC) cap in one statement; false, with nothing counted, when the cap is reached. */
export async function takeLocalAiSlot(db: pg.Pool | pg.PoolClient, ai: LocalAi): Promise<boolean> {
  const cap = await getSetting(db, `${ai}.daily_cap`);
  if (typeof cap !== "number" || !Number.isInteger(cap) || cap < 1) return false;
  const { rowCount } = await db.query(
    `insert into ${ai}_daily_calls as d (day, calls) values ((now() at time zone 'utc')::date, 1)
     on conflict (day) do update set calls = d.calls + 1 where d.calls < $1
     returning calls`,
    [cap],
  );
  return rowCount === 1;
}

export async function localAiUsedToday(db: pg.Pool | pg.PoolClient, ai: LocalAi): Promise<number> {
  const { rows } = await db.query<{ calls: number }>(`select calls from ${ai}_daily_calls where day = (now() at time zone 'utc')::date`);
  return rows[0]?.calls ?? 0;
}

/** Switched on and with a call left today: it can do a step right now. */
export async function localAiReady(db: pg.Pool | pg.PoolClient, ai: LocalAi): Promise<boolean> {
  const cap = await getSetting(db, `${ai}.daily_cap`);
  return (await localAiEnabled(db, ai)) && typeof cap === "number" && (await localAiUsedToday(db, ai)) < cap;
}

/** Stores the outcome class of the last finished call (one row; never text). */
export async function recordLocalAiOutcome(db: pg.Pool | pg.PoolClient, ai: LocalAi, o: ClaudeCodeOutcome): Promise<void> {
  await db.query(`update ${ai}_status set result = $1, auth = $2, result_at = clock_timestamp() where id`, [o.result, o.auth ?? null]);
}

export function localAiGate(db: pg.Pool, ai: LocalAi): ClaudeCodeGate {
  return { enabled: () => localAiEnabled(db, ai), takeSlot: () => takeLocalAiSlot(db, ai), record: (o) => recordLocalAiOutcome(db, ai, o) };
}

export const claudeCodeEnabled = (db: pg.Pool | pg.PoolClient) => localAiEnabled(db, "claude_code");
export const takeClaudeCodeSlot = (db: pg.Pool | pg.PoolClient) => takeLocalAiSlot(db, "claude_code");
export const claudeCodeUsedToday = (db: pg.Pool | pg.PoolClient) => localAiUsedToday(db, "claude_code");
export const recordClaudeCodeOutcome = (db: pg.Pool | pg.PoolClient, o: ClaudeCodeOutcome) => recordLocalAiOutcome(db, "claude_code", o);
export const claudeCodeGate = (db: pg.Pool) => localAiGate(db, "claude_code");

export interface ClaudeCodeStatus {
  enabled: boolean;
  /** The AI source switch is on (setting ai.previous_routes holds the routes to restore). */
  switchOn: boolean;
  cap: number;
  usedToday: number;
  last: { result: ClaudeCodeResult; at: Date; auth: string | null } | null;
}

/** Read-only, for the Models page: never starts the program. */
export async function getLocalAiStatus(db: pg.Pool, ai: LocalAi): Promise<ClaudeCodeStatus> {
  const [enabled, cap, prev, used, row] = await Promise.all([
    localAiEnabled(db, ai),
    getSetting(db, `${ai}.daily_cap`),
    getSetting(db, "ai.previous_routes"),
    localAiUsedToday(db, ai),
    db.query<{ result: ClaudeCodeResult | null; result_at: Date | null; auth: string | null }>(`select result, result_at, auth from ${ai}_status where id`),
  ]);
  const r = row.rows[0];
  return {
    enabled,
    switchOn: readRemembered(prev) !== null && enabled,
    cap: typeof cap === "number" ? cap : 0,
    usedToday: used,
    last: r?.result && r.result_at ? { result: r.result, at: r.result_at, auth: r.auth } : null,
  };
}

export const getClaudeCodeStatus = (db: pg.Pool) => getLocalAiStatus(db, "claude_code");

// ---------- Test connection ----------

const TEST_COOLDOWN_S = 10;
const TEST_TIMEOUT_MS = 30_000;
const testSentence = (ai: LocalAi): Record<ClaudeCodeResult, string> => {
  const name = LOCAL_AI[ai];
  return {
    ready: `Passed: ${name} answered.`,
    not_found: `Failed: ${name} is not installed or not on PATH.`,
    not_logged_in: ai === "claude_code"
      ? "Failed: Claude Code is not logged in. Run `claude` once and log in with your claude.ai subscription."
      : "Failed: Antigravity is not signed in. Press Connect Antigravity.",
    limit_reached: "Failed: the subscription usage limit is reached. Try again later.",
    failed: `Failed: ${name} did not finish cleanly.`,
  };
};

/**
 * One tiny call ("reply with the word ok") through the SAME adapter code a stage uses (same args, env, empty temp cwd),
 * counted toward the shared daily cap. It runs in the web server process, whose one-at-a-time queue is separate from the
 * worker's (stages), so it may run beside a stage; if this process's queue is busy it is refused at once, never queued.
 * Refused when switched off, over the cap, or tested in the last 10 s (claimed atomically). The result is a fixed
 * sentence per outcome class: never stdout, stderr or the answer. `over` is for tests (a fake spawn); production passes nothing.
 */
export async function testClaudeCodeConnection(
  db: pg.Pool,
  actor: { kind: string },
  over: Partial<Omit<ClaudeCodeDeps, "gate">> = {},
  /** ignoreSwitch: the login check after Connect Claude runs even while the AI-source switch is off (cap, cooldown and audit still apply). */
  opts: { ignoreSwitch?: boolean; ai?: LocalAi } = {},
): Promise<{ ok: boolean; message: string }> {
  const ai = opts.ai ?? "claude_code";
  const name = LOCAL_AI[ai];
  if (actor?.kind !== "session") throw new CatalogError(`Only a signed-in session can test ${name}.`);
  if (!opts.ignoreSwitch && !(await localAiEnabled(db, ai))) throw new CatalogError(`${name} is switched off. Turn on the AI source switch first.`);
  const cap = await getSetting(db, `${ai}.daily_cap`);
  if (typeof cap !== "number" || (await localAiUsedToday(db, ai)) >= cap) throw new CatalogError(`The daily ${name} cap is reached. It resets at midnight UTC.`);
  const claimed = await db.query(
    `update ${ai}_status set test_at = clock_timestamp()
      where id and (test_at is null or test_at <= clock_timestamp() - make_interval(secs => $1))`,
    [TEST_COOLDOWN_S],
  );
  if (claimed.rowCount !== 1) throw new CatalogError(`${name} was tested a moment ago. Try again in a few seconds.`);

  let outcome: ClaudeCodeOutcome | undefined;
  const base = localAiGate(db, ai);
  const gate: ClaudeCodeGate = { ...base, ...(opts.ignoreSwitch && { enabled: async () => true }), record: async (o) => { outcome = o; await base.record!(o); } };
  const create = ai === "antigravity" ? createAntigravityModel : createClaudeCodeModel;
  const step = createAiSdkStep(create("default", { timeoutMs: TEST_TIMEOUT_MS, ...over, gate, noWait: true }), [], 16);
  let busy = false;
  try {
    await step([{ role: "user", content: "Reply with the word ok and nothing else." }], `${ai}-test`, new AbortController().signal);
  } catch (e) {
    busy = e instanceof Error && e.message === (ai === "antigravity" ? AGY_BUSY : BUSY); // otherwise the class comes from the recorded outcome below
  }
  await recordAudit(db, `${ai}.tested`, { result: outcome?.result ?? (busy ? "busy" : "not_started") });
  if (busy) return { ok: false, message: ai === "antigravity" ? AGY_BUSY : BUSY };
  if (!outcome) return { ok: false, message: `${name} was not started (switched off or the daily cap was reached meanwhile).` };
  return { ok: outcome.result === "ready", message: testSentence(ai)[outcome.result] };
}

// ---------- the AI source switch ----------

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1)));

/**
 * Turns the switch on or off (session only). ON: the text stages Claude Code can do are routed to the owner's enabled
 * Claude Code model (copied from the suggestion when there is none), the routes they had are remembered
 * (ai.previous_routes) and claude_code.enabled = true. OFF: the remembered routes come back stage by stage, no stage is left
 * on Claude Code, and claude_code.enabled = false. The new model (if any), the routes, both settings and one audit row
 * change in ONE transaction, after the plan was accepted; if the routes, the remembered set or a target model changed
 * since they were read, nothing changes. Returns the plain notes.
 */
export async function setAiSource(db: pg.Pool, on: boolean, opts: { actor: Actor; ai?: LocalAi }): Promise<string[]> {
  const ai = opts.ai ?? "claude_code";
  const name = LOCAL_AI[ai];
  if (opts.actor !== "session") throw new CatalogError("Only a signed-in session can change the AI source.");
  const [routes, models, local, prevRaw] = await Promise.all([listRoutes(db), listModels(db), localServices(db), getSetting(db, "ai.previous_routes")]);
  const previous = readRemembered(prevRaw);
  // Which program the switch is on now; a switch from one to the other keeps the remembered API routes.
  const current: LocalAi | undefined = previous === null ? undefined : (await localAiEnabled(db, "antigravity")) ? "antigravity" : "claude_code";

  // ON with no model of this program at all: plan with the suggestion as a row-to-be; it is inserted only inside the transaction.
  let modelId: string | undefined;
  let create: { id: string; raw: unknown } | undefined;
  let planModels: ModelRow[] = models;
  if (on) {
    const mine = models.filter((m) => m.provider === ai);
    const usable = mine.find((m) => m.enabled);
    if (usable) modelId = usable.id;
    else if (mine.length > 0) throw new CatalogError(`Your ${name} model is disabled in the catalog. Enable it first.`);
    else {
      const { rows } = await db.query("select model_id, label, capabilities from model_catalog_defaults where provider = $1 order by id limit 1", [ai]);
      if (!rows[0]) throw new CatalogError(`There is no ${name} suggestion to copy. Add a ${name} model first.`);
      const capabilities = capabilitiesSchema.parse(rows[0].capabilities);
      const id = randomUUID();
      const raw = { provider: ai, modelId: rows[0].model_id, label: rows[0].label, baseUrl: null, prices: null, isFree: true, capabilities, enabled: true };
      create = { id, raw };
      modelId = id;
      planModels = [...models, { ...raw, id, endpointKind: "local" }];
    }
  }
  const plan = planAiSource({ on, routes, models: planModels, local, previous, ai, ...(current && { current }), ...(modelId !== undefined && { modelId }) });
  if (!plan.ok) throw new CatalogError(plan.reason);

  await setSessionSettings(
    db,
    [
      {
        key: "ai.previous_routes",
        // Runs under the settings lock, before anything is written: a second switch at the same time is refused here.
        value: (current: unknown) => {
          if (!sameJson(readRemembered(current), previous)) throw new CatalogError("The switch was changed at the same time. Reload and try again.");
          return plan.previous;
        },
      },
      { key: "claude_code.enabled", value: on && ai === "claude_code" },
      { key: "antigravity.enabled", value: on && ai === "antigravity" },
    ],
    async (c, key) => {
      if (key !== "ai.previous_routes") return;
      if (create) await createModelIn(c, create.raw, local, { actor: opts.actor, id: create.id });
      // Locks the existing route rows. A setRoute that inserts a NEW stage row at the same moment is not blocked by this
      // and could be overwritten below; acceptable here (one owner, one browser), and the audit row shows what was set.
      const { rows } = await c.query<{ stage: string; model_id: string }>("select stage, model_id from llm_routes for update");
      if (!sameJson(sorted(Object.fromEntries(rows.map((r) => [r.stage, r.model_id]))), sorted(routes))) {
        throw new CatalogError("A route changed at the same time. Reload and try again.");
      }
      const changed = STAGES.map((s) => ({ stage: s.id, before: routes[s.id] ?? null, after: plan.routes[s.id] ?? null })).filter((x) => x.before !== x.after);
      // Every target model is locked FOR SHARE and checked again: one disabled or deleted since the read refuses the switch.
      const targets = [...new Set(changed.flatMap((x) => (x.after ? [x.after] : [])))];
      const locked = new Map((await lockModels(c, targets)).map((m) => [m.id, m]));
      for (const x of changed) {
        if (x.after === null) continue;
        const m = locked.get(x.after);
        if (!m || !checkModelUsable(m, local).ok || !eligibleForStage(x.stage, m).ok) throw new CatalogError("A model changed at the same time. Reload and try again.");
      }
      const from: Record<string, string | null> = {};
      const to: Record<string, string | null> = {};
      for (const x of changed) {
        from[x.stage] = x.before;
        to[x.stage] = x.after;
        if (x.after === null) await c.query("delete from llm_routes where stage = $1", [x.stage]);
        else
          await c.query(
            `insert into llm_routes (stage, model_id, updated_at) values ($1, $2, now())
             on conflict (stage) do update set model_id = excluded.model_id, updated_at = now()`,
            [x.stage, x.after],
          );
      }
      await recordAudit(c, "ai_source.changed", { source: on ? ai : "api", from, to });
    },
  );
  return plan.notes;
}
