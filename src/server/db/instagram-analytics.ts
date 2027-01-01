// The Instagram half of the analytics pull. Read-only against Meta. Nothing is retried: a failed part is written to the
// snapshot as `error` and shown, and the next pull that day may replace it (a good row is never touched).
import type pg from "pg";
import type { Keyring } from "@/server/core/vault-crypto";
import { matchPageReel, type PageReel } from "@/server/core/facebook-reels";
import type { ReelStats } from "@/server/core/instagram-insights";
import { safeReason } from "@/server/core/paid-call";
import { quotaDay } from "@/server/core/youtube-oauth";
import type { AcctRef, InstagramApiError, InstagramClient } from "@/server/providers/instagram/client";
import { recordAudit } from "./audit";
import { accountToken } from "./instagram-accounts";
import type { PullBy } from "./analytics";

export interface IgPullResult { pulled: number; failed: number; alreadyDone: number; skipped: Array<{ account: string; reason: string }>; /** Accounts whose login may not read Facebook watch time. */ noWatch: string[] }

const RECONNECT = "reconnect it in Settings, Instagram";
const WEEK_S = 7 * 86_400;

const isIgError = (e: unknown): e is InstagramApiError => e instanceof Error && e.name === "InstagramApiError";

// Reasons that end this account's pull: every further call would be refused the same way.
function stopReason(e: unknown): string | null {
  // By shape, not instanceof: db code may import only types from providers.
  if (!isIgError(e)) return null;
  if (e.isAuth) return `the login has expired, ${RECONNECT}`;
  if (e.isPermission) return `no permission to read insights, ${RECONNECT}`;
  return null;
}
const reasonOf = (e: unknown) => (isIgError(e) ? e.message : safeReason(e)).slice(0, 500);

export async function pullInstagramAnalytics(db: pg.Pool, ring: Keyring | (() => Keyring), client: InstagramClient, by: PullBy, opts: { now?: Date } = {}): Promise<IgPullResult> {
  const now = opts.now ?? new Date();
  const day = quotaDay(now);
  const until = Math.floor(now.getTime() / 1000);
  const out: IgPullResult = { pulled: 0, failed: 0, alreadyDone: 0, skipped: [], noWatch: [] };
  const accounts = (await db.query<{ id: string; ig_user_id: string; username: string; way: AcctRef["way"]; page_id: string | null; status: string }>(
    "select id, ig_user_id, username, way, page_id, status from instagram_accounts where status in ('ok', 'reconnect') order by username",
  )).rows;

  for (const a of accounts) {
    const skip = (reason: string) => out.skipped.push({ account: `@${a.username}`, reason });
    if (a.status !== "ok") {
      skip(`needs reconnecting (Settings, Instagram)`);
      continue;
    }
    let acct: AcctRef;
    try {
      acct = { igUserId: a.ig_user_id, way: a.way, token: await accountToken(db, ring, a.id) };
    } catch {
      skip("could not read its login key");
      continue;
    }
    const posts = (await db.query<{ id: string; media_id: string; caption: string; sent: Date | null; done: boolean }>(
      `select p.id, p.media_id, p.caption, p.publish_sent_at as sent, exists (select 1 from instagram_analytics x where x.post_id = p.id and x.day = $2::date and x.error is null) as done
         from instagram_posts p where p.account_id = $1 and p.state = 'posted' and p.media_id is not null order by p.due_at desc`,
      [a.id, day],
    )).rows;
    out.alreadyDone += posts.filter((p) => p.done).length;

    try {
      const had = await db.query("select 1 from instagram_account_analytics where account_id = $1 and day = $2::date and error is null", [a.id, day]);
      if (!had.rowCount) await saveAccount(db, client, acct, a.id, day, until);
      const todo = posts.filter((x) => !x.done);
      // The Facebook half never costs the Instagram numbers: whatever cannot be read stays empty.
      const onPage: PageReel[] = a.page_id && a.way === "facebook" && todo.length ? await client.pageReels(acct, a.page_id).catch(() => []) : [];
      let mayReadWatch = true;
      for (const p of todo) {
        let s: ReelStats | null = null;
        let facebook: number | null = null;
        let facebookWatch: number | null = null;
        let error: string | null = null;
        try {
          s = await client.reelStats(acct, p.media_id);
          const copy = matchPageReel(onPage, { caption: p.caption, postedAt: p.sent?.getTime() ?? null });
          // The Page also counts a copy Instagram cannot report. facebookViews is refused for a Reel not shared to Facebook.
          facebook = copy?.views ?? (await client.facebookViews(acct, p.media_id).catch(() => null));
          if (copy && mayReadWatch) {
            facebookWatch = await client.pageReelWatchMs(acct, copy.id).catch((e: unknown) => {
              if (isIgError(e) && e.isPermission) {
                mayReadWatch = false;
                out.noWatch.push(`@${a.username}`);
              }
              return null;
            });
          }
        } catch (e) {
          if (stopReason(e)) throw e;
          error = reasonOf(e);
        }
        await db.query(
          `insert into instagram_analytics (post_id, day, views, reach, likes, comments, shares, saved, interactions, avg_watch_ms, total_watch_ms, error, facebook_views, facebook_avg_watch_ms)
           values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           on conflict (post_id, day) do update set views = excluded.views, reach = excluded.reach, likes = excluded.likes, comments = excluded.comments,
             shares = excluded.shares, saved = excluded.saved, interactions = excluded.interactions, avg_watch_ms = excluded.avg_watch_ms,
             total_watch_ms = excluded.total_watch_ms, error = excluded.error, facebook_views = excluded.facebook_views,
             facebook_avg_watch_ms = excluded.facebook_avg_watch_ms, pulled_at = now()
             where instagram_analytics.error is not null`,
          [p.id, day, s?.views ?? null, s?.reach ?? null, s?.likes ?? null, s?.comments ?? null, s?.shares ?? null, s?.saved ?? null, s?.interactions ?? null, s?.avgWatchMs ?? null, s?.totalWatchMs ?? null, error, facebook, facebookWatch],
        );
        if (error) out.failed++;
        else out.pulled++;
      }
    } catch (e) {
      const reason = stopReason(e);
      if (!reason) throw e;
      skip(reason);
    }
  }
  if (accounts.length) {
    await recordAudit(db, "analytics.instagram_pulled", {
      by: by.kind, sessionId: by.kind === "session" ? by.sessionId : null,
      pulled: out.pulled, failed: out.failed, alreadyDone: out.alreadyDone, skippedAccounts: out.skipped.length,
    });
  }
  return out;
}

/** Followers, and the last week's reach and views. A refusal that ends the account is thrown; any other is written. */
async function saveAccount(db: pg.Pool, client: InstagramClient, acct: AcctRef, accountId: string, day: string, until: number): Promise<void> {
  let s = { followers: null as number | null, reach: null as number | null, views: null as number | null };
  let error: string | null = null;
  try {
    s = await client.accountStats(acct, until - WEEK_S, until);
  } catch (e) {
    if (stopReason(e)) throw e;
    error = reasonOf(e);
  }
  await db.query(
    `insert into instagram_account_analytics (account_id, day, followers, reach, views, error) values ($1, $2::date, $3, $4, $5, $6)
     on conflict (account_id, day) do update set followers = excluded.followers, reach = excluded.reach, views = excluded.views, error = excluded.error, pulled_at = now()
       where instagram_account_analytics.error is not null`,
    [accountId, day, s.followers, s.reach, s.views, error],
  );
}

/** Empty when no Instagram account is connected, so the message stays YouTube only. */
export function igPullMessage(r: IgPullResult): string {
  if (!r.pulled && !r.failed && !r.alreadyDone && !r.skipped.length) return "";
  const parts = [`Instagram: pulled ${r.pulled} Reel${r.pulled === 1 ? "" : "s"}`];
  if (r.alreadyDone) parts.push(`${r.alreadyDone} already done today`);
  if (r.failed) parts.push(`${r.failed} failed`);
  for (const s of r.skipped) parts.push(`skipped ${s.account}: ${s.reason}`);
  for (const account of r.noWatch) parts.push(`Facebook watch time not allowed for ${account}: ${RECONNECT}`);
  return parts.join(". ") + ".";
}

export interface IgReelRow extends ReelStats { facebookViews: number | null; facebookAvgWatchMs: number | null; postId: string; topic: string; username: string; permalink: string | null; pulled: boolean; error: string | null }
export interface IgAccountRow { username: string; followers: number | null; reach: number | null; views: number | null; day: string }
export interface IgAnalyticsView { accounts: IgAccountRow[]; reels: IgReelRow[] }

const n = (v: string | null): number | null => (v === null ? null : Number(v));

/** Every posted Reel with its newest snapshot, and each account's newest good one. */
export async function loadInstagramAnalytics(db: Pick<pg.Pool, "query">): Promise<IgAnalyticsView> {
  const reels = await db.query<Record<"views" | "reach" | "likes" | "comments" | "shares" | "saved" | "interactions" | "avg_watch_ms" | "total_watch_ms" | "facebook_views" | "facebook_avg_watch_ms", string | null> & {
    id: string; topic: string; username: string; permalink: string | null; day: string | null; error: string | null;
  }>(
    `select p.id, v.topic, a.username, p.permalink, x.day::text as day, x.error, x.views, x.reach, x.likes, x.comments, x.shares, x.saved, x.interactions, x.avg_watch_ms, x.total_watch_ms, x.facebook_views, x.facebook_avg_watch_ms
       from instagram_posts p
       join videos v on v.id = p.video_id
       join instagram_accounts a on a.id = p.account_id
       left join lateral (select * from instagram_analytics s where s.post_id = p.id order by s.day desc limit 1) x on true
      where p.state = 'posted' and p.media_id is not null
      order by p.due_at desc, p.id`,
  );
  const accounts = await db.query<{ username: string; followers: string | null; reach: string | null; views: string | null; day: string }>(
    `select distinct on (s.account_id) a.username, s.followers, s.reach, s.views, s.day::text as day
       from instagram_account_analytics s join instagram_accounts a on a.id = s.account_id
      where s.error is null and a.status <> 'disconnected' order by s.account_id, s.day desc`,
  );
  return {
    accounts: accounts.rows.map((r) => ({ username: r.username, followers: n(r.followers), reach: n(r.reach), views: n(r.views), day: r.day })).sort((a, b) => a.username.localeCompare(b.username)),
    reels: reels.rows.map((r) => ({
      postId: r.id, topic: r.topic, username: r.username, permalink: r.permalink, pulled: r.day !== null, error: r.error,
      views: n(r.views), reach: n(r.reach), likes: n(r.likes), comments: n(r.comments), shares: n(r.shares), saved: n(r.saved),
      interactions: n(r.interactions), avgWatchMs: n(r.avg_watch_ms), totalWatchMs: n(r.total_watch_ms), facebookViews: n(r.facebook_views), facebookAvgWatchMs: n(r.facebook_avg_watch_ms),
    })),
  };
}
