import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKeyring } from "@/server/core/vault-crypto";
import { igPullMessage, loadInstagramAnalytics, pullInstagramAnalytics } from "@/server/db/instagram-analytics";
import { putSecret } from "@/server/db/vault";
import { createVideoRow } from "@/server/db/videos";
import { createFakeInstagram } from "@/server/providers/instagram/fake";
import { withTestDb, type TestDb } from "../support/db";

// The Instagram half of the analytics pull: a fake Instagram only. One snapshot per Reel and account per day.

let db: TestDb;
const ring = makeKeyring(randomBytes(32).toString("base64"));
const NOW = new Date("2026-11-04T12:00:00Z");
const BY = { kind: "worker" } as const;

async function posted(status = "ok", way = "instagram") {
  await putSecret(db.pool, ring, "instagram.17.token", "tok", { hint: false });
  const a = await db.ownerPool.query<{ id: string }>(
    "insert into instagram_accounts (ig_user_id, username, way, token_secret_name, token_expires_at, status, page_id) values ('17','me',$2,'instagram.17.token', now() + interval '30 days', $1, case when $2 = 'facebook' then 'P1' end) returning id",
    [status, way],
  );
  const v = await createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "why sky is blue" });
  await db.ownerPool.query(
    "insert into instagram_posts (video_id, account_id, due_at, kind, state, file_sha256, caption, media_id) values ($1, $2, now(), 'now', 'posted', 'x', 'c', 'M1')",
    [v.id, a.rows[0]!.id],
  );
}

beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
});

describe("instagram analytics pull", () => {
  it("saves a Reel and its account once a day", async () => {
    await posted();
    const client = createFakeInstagram();
    expect(await pullInstagramAnalytics(db.pool, ring, client, BY, { now: NOW })).toMatchObject({ pulled: 1, failed: 0 });
    expect(await pullInstagramAnalytics(db.pool, ring, client, BY, { now: NOW })).toMatchObject({ pulled: 0, alreadyDone: 1 });
    expect(client.calls).toEqual(["accountStats", "reelStats", "facebookViews"]);
    const view = await loadInstagramAnalytics(db.pool);
    expect(view.accounts[0]).toMatchObject({ username: "me", followers: 1200, reach: 900, views: 1500 });
    expect(view.reels[0]).toMatchObject({ views: 500, facebookViews: 2500, avgWatchMs: 7400, pulled: true, error: null });
  });

  it("keeps the Instagram numbers of a Reel that is not on Facebook", async () => {
    await posted();
    expect(await pullInstagramAnalytics(db.pool, ring, createFakeInstagram({ failOn: "facebookViews" }), BY, { now: NOW })).toMatchObject({ pulled: 1, failed: 0 });
    expect((await loadInstagramAnalytics(db.pool)).reels[0]).toMatchObject({ views: 500, facebookViews: null, error: null });
  });

  it("reads the Facebook copy's views and watch time from the linked Page", async () => {
    await posted("ok", "facebook");
    const client = createFakeInstagram();
    await pullInstagramAnalytics(db.pool, ring, client, BY, { now: NOW });
    expect(client.calls).toEqual(["accountStats", "pageReels", "reelStats", "pageReelWatchMs"]);
    expect((await loadInstagramAnalytics(db.pool)).reels[0]).toMatchObject({ views: 500, facebookViews: 2600, facebookAvgWatchMs: 12_800 });
  });

  it("keeps the views and says to reconnect when the login may not read watch time", async () => {
    await posted("ok", "facebook");
    const r = await pullInstagramAnalytics(db.pool, ring, createFakeInstagram({ failOn: "pageReelWatchMs", failCode: 200 }), BY, { now: NOW });
    expect(r).toMatchObject({ pulled: 1, failed: 0, noWatch: ["@me"] });
    expect(igPullMessage(r)).toContain("Facebook watch time not allowed for @me: reconnect it");
    expect((await loadInstagramAnalytics(db.pool)).reels[0]).toMatchObject({ facebookViews: 2600, facebookAvgWatchMs: null, error: null });
  });

  it("writes a failed Reel as an error and lets the next pull replace it", async () => {
    await posted();
    await pullInstagramAnalytics(db.pool, ring, createFakeInstagram({ failOn: "reelStats" }), BY, { now: NOW });
    expect((await loadInstagramAnalytics(db.pool)).reels[0]!.error).toContain("fake reelStats failure");
    expect(await pullInstagramAnalytics(db.pool, ring, createFakeInstagram(), BY, { now: NOW })).toMatchObject({ pulled: 1 });
    expect((await loadInstagramAnalytics(db.pool)).reels[0]).toMatchObject({ views: 500, error: null });
  });

  it("skips an account without the permission and says to reconnect", async () => {
    await posted();
    const r = await pullInstagramAnalytics(db.pool, ring, createFakeInstagram({ failOn: "accountStats", failCode: 10 }), BY, { now: NOW });
    expect(r).toMatchObject({ pulled: 0, failed: 0 });
    expect(igPullMessage(r)).toContain("skipped @me: no permission to read insights, reconnect it");
  });

  it("says nothing with no account", async () => {
    expect(igPullMessage(await pullInstagramAnalytics(db.pool, ring, createFakeInstagram(), BY, { now: NOW }))).toBe("");
  });
});
