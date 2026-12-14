import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sendFirstComment } from "@/server/db/first-comment";
import { addContent, createVideoRow } from "@/server/db/videos";
import type { Uploader } from "@/server/providers/uploader";
import { ensureChannel } from "../support/channel-fixture";
import { withTestDb, type TestDb } from "../support/db";

// After a PUBLIC video is uploaded, its drafted first comment goes to YouTube once, only when comment dry run is off. Fake YouTube only.

let db: TestDb;

beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
  await ensureChannel(db.pool, "UCfirst");
});

const dryRun = (on: boolean) =>
  db.ownerPool.query("insert into settings (key, value, updated_by) values ('comments.dry_run', $1::jsonb, 'system') on conflict (key) do update set value = excluded.value", [JSON.stringify(on)]);

function poster(answer: { ok: true } | { ok: false; reason: string } = { ok: true }) {
  const calls: Array<{ yt: string; text: string }> = [];
  const u: Pick<Uploader, "postComment"> = { postComment: async (_row, yt, text) => { calls.push({ yt, text }); return answer; } };
  return { u, calls };
}

async function video(o: { visibility?: string; publishAt?: string | null; comment?: string } = {}) {
  const v = await createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "Why the sea is salty", channelId: "UCfirst" });
  const meta = { visibility: o.visibility ?? "public", publish_at: o.publishAt ?? null };
  await addContent(db.pool, v.id, "metadata", { body: meta, sha256: "a".repeat(64) });
  const titles = { pinnedComment: o.comment ?? "Would you have guessed the salt comes from rocks?" };
  await addContent(db.pool, v.id, "titles", { body: titles, sha256: "b".repeat(64) });
  const up = (await db.ownerPool.query<{ id: string }>(
    "insert into uploads (id, video_id, status, channel_id, youtube_id, started_at, finished_at, attempt) values (gen_random_uuid(), $1, 'uploaded', 'UCfirst', 'ytFIRST1', now(), now(), 1) returning id",
    [v.id],
  )).rows[0]!.id;
  return { v, up };
}
const log = async (up: string) => (await db.pool.query<{ event: string }>("select event from upload_log where upload_id = $1 order by id", [up])).rows.map((r) => r.event);

describe("sendFirstComment", () => {
  it("posts nothing while comment dry run is on (the default)", async () => {
    const { up } = await video();
    const p = poster();
    expect(await sendFirstComment(db.pool, p.u, up)).toBe("skipped");
    expect(p.calls).toEqual([]);
    expect(await log(up)).toEqual(["first_comment_skipped: comment dry run is on"]);
  });

  it("posts the drafted comment once on a public video; a second call posts nothing", async () => {
    await dryRun(false);
    const { up } = await video();
    const p = poster();
    expect(await sendFirstComment(db.pool, p.u, up)).toBe("posted");
    expect(p.calls).toEqual([{ yt: "ytFIRST1", text: "Would you have guessed the salt comes from rocks?" }]);
    expect(await log(up)).toEqual(["first_comment_claimed", "first_comment_posted"]);
    expect(await sendFirstComment(db.pool, p.u, up)).toBe("skipped");
    expect(p.calls).toHaveLength(1);
  });

  it("skips a private or scheduled video, one YouTube kept private, and a comment with a link", async () => {
    await dryRun(false);
    const p = poster();
    expect(await sendFirstComment(db.pool, p.u, (await video({ visibility: "private" })).up)).toBe("skipped");
    expect(await sendFirstComment(db.pool, p.u, (await video({ publishAt: "2027-01-01T00:00:00Z" })).up)).toBe("skipped");
    const kept = await video();
    await db.pool.query("insert into upload_log (upload_id, event) values ($1, 'privacy_mismatch: approved=public reported=private')", [kept.up]);
    expect(await sendFirstComment(db.pool, p.u, kept.up)).toBe("skipped");
    const linked = await video({ comment: "More at example.com" });
    expect(await sendFirstComment(db.pool, p.u, linked.up)).toBe("skipped");
    expect(await log(linked.up)).toEqual(["first_comment_skipped: no safe drafted comment"]);
    expect(p.calls).toEqual([]);
  });

  it("writes a refusal down and never retries it", async () => {
    await dryRun(false);
    const { up } = await video();
    const p = poster({ ok: false, reason: "YouTube refused the comment (HTTP 403)" });
    expect(await sendFirstComment(db.pool, p.u, up)).toBe("failed");
    expect(await log(up)).toEqual(["first_comment_claimed", "first_comment_failed: YouTube refused the comment (HTTP 403)"]);
    expect(await sendFirstComment(db.pool, p.u, up)).toBe("skipped");
    expect(p.calls).toHaveLength(1);
  });
});
