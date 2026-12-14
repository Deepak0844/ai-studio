import type pg from "pg";
import type { Uploader } from "@/server/providers/uploader";
import { replyTextProblem, riskReasons } from "@/server/core/comments";
import { isLang } from "@/server/core/lang";
import { recordAudit } from "./audit";
import { getSetting } from "./settings";

// After a PUBLIC video is uploaded, the drafted first comment (the titles step's one question that invites a reply, shown on the
// video page before publishing) is posted on it as the channel. Viewers comment more where the channel asked first; the API
// cannot pin, so the owner pins it in YouTube. It runs once per upload (upload_log `first_comment_claimed`), only when comment
// dry run is off, and nothing retries: an unclear answer is written down for the owner to check.

export type FirstCommentResult = "posted" | "skipped" | "failed";

async function note(pool: pg.Pool, uploadId: string, event: string): Promise<void> {
  await pool.query("insert into upload_log (upload_id, event) values ($1, $2)", [uploadId, event.slice(0, 300)]).catch(() => undefined);
}

export async function sendFirstComment(pool: pg.Pool, uploader: Pick<Uploader, "postComment">, uploadId: string, opts: { signal?: AbortSignal } = {}): Promise<FirstCommentResult> {
  if (!uploader.postComment) return "skipped";
  const up = (await pool.query<{ video_id: string; youtube_id: string | null; language: string; row_id: string | null }>(
    `select u.video_id, u.youtube_id, v.language, c.id as row_id
       from uploads u join videos v on v.id = u.video_id left join youtube_channels c on c.channel_id = u.channel_id
      where u.id = $1 and u.status = 'uploaded'`,
    [uploadId],
  )).rows[0];
  if (!up?.youtube_id || !up.row_id) return "skipped";
  if ((await getSetting(pool, "comments.dry_run")) !== false) return note(pool, uploadId, "first_comment_skipped: comment dry run is on").then(() => "skipped");
  // Only on a video that is public now: a private or scheduled video takes no comments, and YouTube may have kept it private.
  const meta = (await pool.query<{ body: { visibility?: unknown; publish_at?: unknown } }>("select body from video_content where video_id = $1 and kind = 'metadata' order by version desc limit 1", [up.video_id])).rows[0]?.body;
  const kept = (await pool.query("select 1 from upload_log where upload_id = $1 and event like 'privacy_mismatch:%' limit 1", [uploadId])).rowCount;
  if (meta?.visibility !== "public" || meta.publish_at || kept) return "skipped";
  const drafted = (await pool.query<{ body: { pinnedComment?: unknown } }>("select body from video_content where video_id = $1 and kind = 'titles' order by version desc limit 1", [up.video_id])).rows[0]?.body?.pinnedComment;
  const t = replyTextProblem(drafted);
  if (!t.ok || riskReasons(t.text, isLang(up.language) ? up.language : "en").length) return note(pool, uploadId, "first_comment_skipped: no safe drafted comment").then(() => "skipped");
  // Claim the one send: a second call finds the claim and stops. A crash after the claim sends nothing again.
  const claim = await pool.query(
    `insert into upload_log (upload_id, event) select $1, 'first_comment_claimed'
      where not exists (select 1 from upload_log where upload_id = $1 and event = 'first_comment_claimed')`,
    [uploadId],
  );
  if (!claim.rowCount) return "skipped";
  const r = await uploader.postComment(up.row_id, up.youtube_id, t.text, opts.signal ?? AbortSignal.timeout(60_000));
  await note(pool, uploadId, r.ok ? "first_comment_posted" : `first_comment_failed: ${r.reason}`);
  await recordAudit(pool, "upload.first_comment", { uploadId, videoId: up.video_id, ok: r.ok, ...(r.ok ? {} : { reason: r.reason }) }).catch(() => undefined);
  return r.ok ? "posted" : "failed";
}
