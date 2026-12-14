import { mkdtempSync, readFileSync, realpathSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildEngineConfig } from "@/server/core/engine-config";
import { getLocalAiStatus, setAiSource, takeLocalAiSlot } from "@/server/db/claude-code";
import { createModel, listModels, listRoutes, setRoute } from "@/server/db/llm-models";
import { setSetting } from "@/server/db/settings";
import { createVideoRow } from "@/server/db/videos";
import { runEngine, type EngineDeps } from "@/server/engine/run";
import { withTestDb, type TestDb } from "../support/db";

// The Antigravity switch in the database, and the engine run launcher with a scripted fake `agy`.

const FAKE = path.resolve("tests/fixtures/fake-agy.mjs");
const STAGE = "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e91";
let db: TestDb;
let root: string;
let home: string;
beforeAll(async () => {
  db = await withTestDb();
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "agy-runs-")));
  home = realpathSync(mkdtempSync(path.join(tmpdir(), "agy-home-")));
});
afterAll(async () => {
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
  // reset() truncates every table; put back the migrations' suggestion rows the switch copies (owner role: the app may not insert).
  await db.ownerPool.query(
    `insert into model_catalog_defaults (id, provider, model_id, label, base_url, is_free, capabilities) values
     ('claude-code', 'claude_code', 'default', 'Claude Code (this machine)', null, true, '{"structuredOutput":true,"toolUse":false,"vision":false,"nativeWebSearch":false,"contextWindow":200000}'),
     ('antigravity', 'antigravity', 'default', 'Antigravity (this machine)', null, true, '{"structuredOutput":true,"toolUse":false,"vision":false,"nativeWebSearch":false,"contextWindow":200000}')`,
  );
});

const on = { ...buildEngineConfig(new Map()).engine, enabled: true, runner: "antigravity" as const };
const deps = (over: Partial<EngineDeps> = {}): EngineDeps => ({
  db: db.pool, root, config: on, command: { cmd: process.execPath, prefix: [FAKE] },
  env: { PATH: process.env.PATH, HOME: home, USER: "u", LANG: "C", TERM: "dumb", DATABASE_URL: "postgres://secret" },
  tools: () => [], killGraceMs: 200, now: () => new Date("2026-12-14T12:00:00Z"), ...over,
});
const video = async () => (await createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "engine" })).id;
const req = (videoId: string, mode: string, over: Record<string, unknown> = {}) => ({ videoId, stageRunId: STAGE, kind: "film" as const, prompt: `MODE:${mode}`, long: false, signal: new AbortController().signal, ...over });
const row = async (videoId: string) => (await db.pool.query("select status, input_tokens, output_tokens, cost_usd_equiv::text as cost, turns, error from engine_runs where video_id = $1 order by started_at desc limit 1", [videoId])).rows[0];

describe("runEngine on Antigravity", () => {
  it("runs inside work/ with locks, records usage at no cost, and removes the locks", async () => {
    const v = await video();
    const r = await runEngine(deps(), req(v, "ok"));
    if (!r.ok) throw new Error(JSON.stringify(r));
    const seen = JSON.parse(r.text) as { cwd: string; args: string[]; locks: string[]; env: string[] };
    expect(seen.cwd).toBe(path.join(root, "videos", v, "engine", "work"));
    expect(seen.locks).toEqual(["hooks.json", "mcp_config.json", "policy.json"]);
    expect(seen.env).not.toContain("DATABASE_URL");
    expect((seen as unknown as { toolTimeout: number }).toolTimeout).toBe(on.buildTimeoutS);
    expect(existsSync(path.join(seen.cwd, ".agents"))).toBe(false);
    expect(await row(v)).toMatchObject({ status: "succeeded", input_tokens: "100", output_tokens: "20", cost: "0.000000", turns: 1 });
  });

  it("resumes the conversation agy made for the app's session id", async () => {
    const v = await video();
    const session = { id: "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4ea1", resume: false };
    await runEngine(deps(), req(v, "ok", { session }));
    expect(readFileSync(path.join(home, ".gemini", "antigravity-cli", "aistudio-sessions", session.id), "utf8")).toBe("conv-1");
    const r = await runEngine(deps(), req(v, "ok", { session: { ...session, resume: true }, keepWork: true }));
    if (!r.ok) throw new Error(JSON.stringify(r));
    const args = (JSON.parse(r.text) as { args: string[] }).args;
    expect(args[args.indexOf("--conversation") + 1]).toBe("conv-1");
  });

  it("a resume with no saved conversation says so and starts nothing", async () => {
    const v = await video();
    const r = await runEngine(deps({ command: { cmd: "/nonexistent-cli", prefix: [] } }), req(v, "ok", { session: { id: "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4ea2", resume: true }, keepWork: true }));
    expect(r).toMatchObject({ ok: false, noSession: true });
  });

  it.each([
    ["shell", /does not allow \(run_command\)/, "killed"],
    ["loop", /limit of 1000 tokens/, "killed"],
    ["login", /not signed in/, "failed"],
  ])("stops or fails a %s run", async (mode, message, status) => {
    const v = await video();
    const r = await runEngine(deps({ config: { ...on, tokenLimit: 1000 } }), req(v, mode));
    expect(r.ok === false && !r.limit && r.message).toMatch(message);
    expect(await row(v)).toMatchObject({ status });
  });

  it("a usage limit pauses the run", async () => {
    const v = await video();
    const r = await runEngine(deps(), req(v, "quota"));
    expect(r).toMatchObject({ ok: false, limit: true, resumeAt: new Date("2026-12-14T12:30:00Z") });
    expect(await row(v)).toMatchObject({ status: "limit" });
  });
});

describe("Antigravity switch", () => {
  const api = { provider: "anthropic", modelId: "m", label: "Paid", baseUrl: null, prices: { inputPerMTokMicro: 1, outputPerMTokMicro: 1 }, isFree: false, capabilities: { structuredOutput: true, toolUse: true, vision: true, nativeWebSearch: true, contextWindow: 200000 }, enabled: true };

  it("switches from API to Claude Code to Antigravity and back to API", async () => {
    const paid = await createModel(db.pool, api, { actor: "session" });
    await setRoute(db.pool, "titles", paid.id, { actor: "session" });
    await setAiSource(db.pool, true, { actor: "session" });
    await setAiSource(db.pool, true, { actor: "session", ai: "antigravity" });
    const agy = (await listModels(db.pool)).find((m) => m.provider === "antigravity")!;
    expect((await listRoutes(db.pool)).titles).toBe(agy.id);
    expect((await getLocalAiStatus(db.pool, "antigravity")).switchOn).toBe(true);
    expect((await getLocalAiStatus(db.pool, "claude_code")).switchOn).toBe(false);
    await setAiSource(db.pool, false, { actor: "session" });
    expect((await listRoutes(db.pool)).titles).toBe(paid.id);
    expect((await getLocalAiStatus(db.pool, "antigravity")).enabled).toBe(false);
  });

  it("has its own daily cap", async () => {
    await setSetting(db.pool, "antigravity.daily_cap", 1, { actor: "session" });
    expect(await takeLocalAiSlot(db.pool, "antigravity")).toBe(true);
    expect(await takeLocalAiSlot(db.pool, "antigravity")).toBe(false);
    expect(await takeLocalAiSlot(db.pool, "claude_code")).toBe(true);
  });
});
