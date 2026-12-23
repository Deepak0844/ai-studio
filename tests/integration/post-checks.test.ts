import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKeyring } from "@/server/core/vault-crypto";
import { GOOGLE_SCOPES, quotaDay } from "@/server/core/youtube-oauth";
import { saveOwnGoogleApp } from "@/server/db/google-app";
import { loadChecked, loadOwnTimes, loadSuggestions, runPostChecks } from "@/server/db/post-checks";
import { putSecret } from "@/server/db/vault";
import { addContent, createVideoRow } from "@/server/db/videos";
import { completeConnect, confirmChannel, listAccounts, startConnect, type GoogleHttp } from "@/server/db/youtube-channels";
import { createFakeInstagram } from "@/server/providers/instagram/fake";
import { withTestDb, type TestDb } from "../support/db";

// Views exactly 24 h and 48 h after a post goes live: fake Google and a fake Instagram only.

let db: TestDb;
const ring = makeKeyring(randomBytes(32).toString("base64"));
const SESSION = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-22T12:00:00Z");
const H = 3600_000;
const YT = "abcDEF12345";
const ago = (h: number) => new Date(NOW.getTime() - h * H);

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeGoogle(state: { privacy: string }): GoogleHttp {
  return async (url) => {
    if (url.includes("oauth2.googleapis.com/token")) return reply({ access_token: "at", refresh_token: "1//r", scope: GOOGLE_SCOPES.join(" ") });
    if (url.includes("userinfo")) return reply({ sub: "sub-1", email: "me@example.com" });
    if (url.includes("youtube/v3/channels")) return reply({ items: [{ id: "UCchan1", snippet: { title: "My Channel" } }] });
    if (url.includes("youtube/v3/videos")) return reply({ items: [{ id: YT, statistics: { viewCount: "120" }, status: { privacyStatus: state.privacy } }] });
    return reply({ error: "unexpected" }, 500);
  };
}

async function connect(http: GoogleHttp): Promise<void> {
  const r = await startConnect(db.pool, { sessionId: SESSION, appUrl: "http://localhost:3000" });
  if (!r.ok) throw new Error(r.reason);
  await completeConnect(db.pool, ring, http, { sessionId: SESSION, state: new URL(r.url).searchParams.get("state")!, code: "c", appUrl: "http://localhost:3000" });
  await confirmChannel(db.pool, (await listAccounts(db.pool))[0]!.channels[0]!.id, SESSION);
}

async function short(visibility: string, finishedHoursAgo: number): Promise<void> {
  const v = await createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "why sky is blue", channelId: "UCchan1" });
  await db.ownerPool.query(
    "insert into uploads (id, video_id, status, channel_id, youtube_id, started_at, finished_at, attempt) values (gen_random_uuid(), $1, 'uploaded', 'UCchan1', $2, $3, $3, 1)",
    [v.id, YT, ago(finishedHoursAgo)],
  );
  await addContent(db.pool, v.id, "metadata", { body: { title: "t", visibility, publish_at: null }, sha256: "0".repeat(64) });
}

async function reel(sentHoursAgo: number): Promise<string> {
  await putSecret(db.pool, ring, "instagram.17.token", "tok", { hint: false });
  const a = await db.ownerPool.query<{ id: string }>(
    "insert into instagram_accounts (ig_user_id, username, way, token_secret_name, token_expires_at, status) values ('17','me','instagram','instagram.17.token', now() + interval '30 days', 'ok') returning id",
  );
  const v = await createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "why sky is blue" });
  const p = await db.ownerPool.query<{ id: string }>(
    "insert into instagram_posts (video_id, account_id, due_at, kind, state, file_sha256, caption, media_id, publish_sent_at) values ($1, $2, $3, 'now', 'posted', 'x', 'c', 'M1', $3) returning id",
    [v.id, a.rows[0]!.id, ago(sentHoursAgo)],
  );
  return p.rows[0]!.id;
}

const rows = async () => (await db.ownerPool.query("select platform, post_ref, mark_h, views::int as views, error from post_checks order by platform, mark_h")).rows;

beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
  await saveOwnGoogleApp(db.pool, ring, { clientId: "123456789012-abcdefghijklmnopqrstuv12.apps.googleusercontent.com", clientSecret: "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1" });
});

describe("post checks", () => {
  it("checks a Short at 24 h", async () => {
    const http = fakeGoogle({ privacy: "public" });
    await connect(http);
    await short("public", 24 + 5 / 60);
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), NOW);
    expect(await rows()).toEqual([{ platform: "youtube", post_ref: YT, mark_h: 24, views: 120, error: null }]);
    expect((await loadChecked(db.pool, "youtube", "UCchan1"))[0]).toMatchObject({ postRef: YT, views24: 120, late24: false });
  });

  it("skips an unlisted Short", async () => {
    const http = fakeGoogle({ privacy: "unlisted" });
    await connect(http);
    await short("unlisted", 25);
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), NOW);
    expect(await rows()).toEqual([]);
  });

  it("saves a private video as an error and replaces it once public", async () => {
    const state = { privacy: "private" };
    const http = fakeGoogle(state);
    await connect(http);
    await short("public", 24.5);
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), NOW);
    expect(await rows()).toEqual([{ platform: "youtube", post_ref: YT, mark_h: 24, views: null, error: "not public at check time" }]);
    state.privacy = "public";
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), new Date(NOW.getTime() + 10 * 60_000));
    expect(await rows()).toEqual([{ platform: "youtube", post_ref: YT, mark_h: 24, views: 120, error: null }]);
  });

  it("checks a Reel at 48 h once its 24 h row is there", async () => {
    const id = await reel(48.2);
    await db.ownerPool.query("insert into post_checks (platform, target_id, post_ref, live_at, mark_h, views, checked_at) select 'instagram', account_id::text, id::text, publish_sent_at, 24, 300, publish_sent_at + interval '24 hours' from instagram_posts");
    await runPostChecks(db.pool, ring, fakeGoogle({ privacy: "public" }), createFakeInstagram(), NOW);
    expect(await rows()).toEqual([
      { platform: "instagram", post_ref: id, mark_h: 24, views: 300, error: null },
      { platform: "instagram", post_ref: id, mark_h: 48, views: 500, error: null },
    ]);
  });

  it("still checks Reels when the YouTube quota is used up", async () => {
    const http = fakeGoogle({ privacy: "public" });
    await connect(http);
    await short("public", 24.2);
    const id = await reel(24.2);
    await db.ownerPool.query("insert into quota_usage (day, units) values ($1, 1000000) on conflict (day) do update set units = 1000000", [quotaDay(new Date())]);
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), NOW);
    expect(await rows()).toEqual([{ platform: "instagram", post_ref: id, mark_h: 24, views: 500, error: null }]);
  });

  it("leaves a failed check alone once it could only be late", async () => {
    const http = fakeGoogle({ privacy: "private" });
    await connect(http);
    await short("public", 24.5);
    await runPostChecks(db.pool, ring, http, createFakeInstagram(), NOW);
    await db.ownerPool.query("truncate quota_usage");
    await runPostChecks(db.pool, ring, fakeGoogle({ privacy: "public" }), createFakeInstagram(), new Date(NOW.getTime() + 2 * H));
    expect(await rows()).toEqual([{ platform: "youtube", post_ref: YT, mark_h: 24, views: null, error: "not public at check time" }]);
  });

  it("ignores a post older than 50 h", async () => {
    await reel(51);
    await runPostChecks(db.pool, ring, fakeGoogle({ privacy: "public" }), createFakeInstagram(), NOW);
    expect(await rows()).toEqual([]);
  });

  it("offers a test slot first for a channel with no checked posts, keyed by channel id", async () => {
    await connect(fakeGoogle({ privacy: "public" }));
    const own = await loadOwnTimes(db.pool, NOW);
    expect(own).toMatchObject([{ platform: "youtube", targetId: "UCchan1", name: "My Channel", blocks: [], lastBlock: null }]);
    expect((await loadSuggestions(db.pool, "youtube")).UCchan1![0]).toMatchObject({ hour: 8, source: "test", pick: true });
  });
});
