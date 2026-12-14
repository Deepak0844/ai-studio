import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sendIgFirstComment } from "@/server/db/instagram-first-comment";
import { addContent } from "@/server/db/videos";
import { InstagramApiError, type AcctRef, type InstagramClient } from "@/server/providers/instagram/client";
import { withTestDb, type TestDb } from "../support/db";

// After a Reel is posted, its drafted first comment goes to Instagram once, only when comment dry run is off. Fake Instagram only.

let db: TestDb;
const acct: AcctRef = { igUserId: "ig-1", way: "facebook", token: "T" };

beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
});

const dryRun = (on: boolean) =>
  db.ownerPool.query("insert into settings (key, value, updated_by) values ('comments.dry_run', $1::jsonb, 'system') on conflict (key) do update set value = excluded.value", [JSON.stringify(on)]);

function client(fail?: Error) {
  const calls: Array<{ media: string; text: string }> = [];
  const c: Pick<InstagramClient, "postComment"> = {
    postComment: async (_a, media, text) => {
      calls.push({ media, text });
      if (fail) throw fail;
      return { commentId: "C1" };
    },
  };
  return { c, calls };
}

async function posted(o: { state?: string; comment?: string } = {}) {
  const acc = (await db.pool.query(
    "insert into instagram_accounts (ig_user_id, username, way, token_secret_name, token_expires_at, status) values ('ig-1','abc','facebook','instagram.ig-1.token', now() + interval '60 days','ok') on conflict (ig_user_id) do update set username = excluded.username returning id",
  )).rows[0].id as string;
  const v = (await db.pool.query("insert into videos (format, kind, language, topic) values ('short','mango','en','t') returning id")).rows[0].id as string;
  await addContent(db.pool, v, "titles", { body: { pinnedComment: o.comment ?? "Would you have guessed the pump goes down the hole?" }, sha256: "b".repeat(64) });
  return (await db.pool.query(
    "insert into instagram_posts (video_id, account_id, due_at, kind, state, file_sha256, caption, media_id) values ($1,$2,now(),'now',$3,'s','c','M-1') returning id",
    [v, acc, o.state ?? "posted"],
  )).rows[0].id as string;
}
const row = async (id: string) => (await db.pool.query("select comment_state, comment_reason from instagram_posts where id = $1", [id])).rows[0];

describe("sendIgFirstComment", () => {
  it("posts nothing while comment dry run is on (the default)", async () => {
    const id = await posted();
    const f = client();
    expect(await sendIgFirstComment(db.pool, f.c, acct, id)).toBe("skipped");
    expect(f.calls).toEqual([]);
    expect(await row(id)).toEqual({ comment_state: null, comment_reason: null });
  });

  it("posts the drafted comment once on a posted Reel; a second call posts nothing", async () => {
    await dryRun(false);
    const id = await posted();
    const f = client();
    expect(await sendIgFirstComment(db.pool, f.c, acct, id)).toBe("posted");
    expect(f.calls).toEqual([{ media: "M-1", text: "Would you have guessed the pump goes down the hole?" }]);
    expect(await row(id)).toEqual({ comment_state: "posted", comment_reason: null });
    expect(await sendIgFirstComment(db.pool, f.c, acct, id)).toBe("skipped");
    expect(f.calls).toHaveLength(1);
  });

  it("skips a post that is not posted, and a comment with a link", async () => {
    await dryRun(false);
    const f = client();
    expect(await sendIgFirstComment(db.pool, f.c, acct, await posted({ state: "check_instagram" }))).toBe("skipped");
    expect(await sendIgFirstComment(db.pool, f.c, acct, await posted({ comment: "More at example.com" }))).toBe("skipped");
    expect(f.calls).toEqual([]);
  });

  it("says to reconnect when the login lacks the comment permission, and never retries", async () => {
    await dryRun(false);
    const id = await posted();
    const f = client(new InstagramApiError("Instagram refused: no permission", 200));
    expect(await sendIgFirstComment(db.pool, f.c, acct, id)).toBe("failed");
    expect(await row(id)).toEqual({ comment_state: "failed", comment_reason: "Instagram did not allow the comment: reconnect Instagram in Settings to give the comment permission" });
    expect(await sendIgFirstComment(db.pool, f.c, acct, id)).toBe("skipped");
    expect(f.calls).toHaveLength(1);
  });
});
