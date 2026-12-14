import type pg from "pg";
import { replyTextProblem, riskReasons } from "@/server/core/comments";
import { isLang } from "@/server/core/lang";
import type { AcctRef, InstagramApiError, InstagramClient } from "@/server/providers/instagram/client";
import { recordAudit } from "./audit";
import { getSetting } from "./settings";

// After a Reel is posted, the drafted first comment (the same one question the YouTube video gets, shown on the video page)
// is posted on it as the account. Once per post (instagram_posts.comment_state), only when comment dry run is off, never
// retried. The API cannot pin it, so the owner pins it in the app.

export type IgCommentResult = "posted" | "skipped" | "failed";

/** Read from the error's own fields (db code may not import providers): an InstagramApiError carries code and the two getters. */
function why(err: unknown): string {
  const e = (err ?? {}) as Partial<InstagramApiError>;
  if (e.isPermission) return "Instagram did not allow the comment: reconnect Instagram in Settings to give the comment permission";
  if (e.isAuth) return "the Instagram login is no longer valid: reconnect Instagram in Settings";
  if (typeof e.code === "number" && typeof e.message === "string") return e.message.slice(0, 250);
  return "Instagram did not answer, so the comment may or may not be up: check the Reel";
}

export async function sendIgFirstComment(pool: pg.Pool, client: Pick<InstagramClient, "postComment">, acct: AcctRef, postId: string): Promise<IgCommentResult> {
  const p = (await pool.query<{ video_id: string; media_id: string | null; language: string }>(
    `select p.video_id, p.media_id, v.language from instagram_posts p join videos v on v.id = p.video_id
      where p.id = $1 and p.state = 'posted' and p.comment_state is null`,
    [postId],
  )).rows[0];
  if (!p?.media_id) return "skipped";
  if ((await getSetting(pool, "comments.dry_run")) !== false) return "skipped";
  const drafted = (await pool.query<{ body: { pinnedComment?: unknown } }>("select body from video_content where video_id = $1 and kind = 'titles' order by version desc limit 1", [p.video_id])).rows[0]?.body?.pinnedComment;
  const t = replyTextProblem(drafted);
  if (!t.ok || riskReasons(t.text, isLang(p.language) ? p.language : "en").length) return "skipped";
  // Claim the one send: a second call finds the claim and stops. A crash after the claim sends nothing again.
  const claim = await pool.query("update instagram_posts set comment_state = 'claimed' where id = $1 and state = 'posted' and comment_state is null", [postId]);
  if (!claim.rowCount) return "skipped";
  let reason: string | null = null;
  try {
    await client.postComment(acct, p.media_id, t.text);
  } catch (e) {
    reason = why(e);
  }
  await pool.query("update instagram_posts set comment_state = $2, comment_reason = $3 where id = $1", [postId, reason === null ? "posted" : "failed", reason]);
  await recordAudit(pool, "instagram.first_comment", { postId, videoId: p.video_id, ok: reason === null, ...(reason === null ? {} : { reason }) }).catch(() => undefined);
  return reason === null ? "posted" : "failed";
}
