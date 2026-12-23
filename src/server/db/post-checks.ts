import type pg from "pg";
import { YT_ID, parseStats, statsUrl, type Stats } from "@/server/core/analytics";
import { safeReason } from "@/server/core/paid-call";
import { blockOf, checksDue, isLate, pickSuggestions, scoreBlocks, youtubeLiveAt, type BlockScore, type CheckedPost, type LivePost, type Mark, type Platform, type Suggestion } from "@/server/core/post-checks";
import type { Keyring } from "@/server/core/vault-crypto";
import type { AcctRef, InstagramClient } from "@/server/providers/instagram/client";
import { accountToken } from "./instagram-accounts";
import { loadPostingTimes } from "./posting-times";
import { getAccessToken, reserveQuota, type GoogleHttp } from "./youtube-channels";

// Views exactly 24 h and 48 h after each Short and Reel goes live (read only). YouTube: one videos.list per 50 videos, quota
// reserved first. Instagram: the Reel's views insight. A failed read is saved with its error and tried again on the next tick
// while the post is still young; a good read is never touched again.

type Ring = Keyring | (() => Keyring);
const H = 3600_000;
const BATCH = 50;
/** A scheduled Short may be uploaded well before it goes live. */
const UPLOAD_LOOKBACK_MS = 60 * 24 * H;

export async function livePosts(db: Pick<pg.Pool, "query">, since: Date): Promise<LivePost[]> {
  const yt = await db.query<{ youtube_id: string; channel_id: string; finished_at: Date | null; meta: unknown }>(
    `select distinct on (u.youtube_id) u.youtube_id, u.channel_id, u.finished_at,
            (select body from video_content c where c.video_id = u.video_id and c.kind = 'metadata' order by c.version desc limit 1) as meta
       from uploads u
      where u.status = 'uploaded' and u.youtube_id is not null and coalesce(u.finished_at, u.created_at) >= $1
      order by u.youtube_id, u.finished_at desc nulls last`,
    [new Date(since.getTime() - UPLOAD_LOOKBACK_MS)],
  );
  const out: LivePost[] = [];
  for (const r of yt.rows) {
    const liveAt = youtubeLiveAt(r.meta, r.finished_at);
    if (YT_ID.test(r.youtube_id) && liveAt && liveAt >= since) out.push({ platform: "youtube", targetId: r.channel_id, postRef: r.youtube_id, liveAt });
  }
  const ig = await db.query<{ id: string; account_id: string; publish_sent_at: Date }>(
    "select id, account_id, publish_sent_at from instagram_posts where state = 'posted' and media_id is not null and publish_sent_at >= $1",
    [since],
  );
  for (const r of ig.rows) out.push({ platform: "instagram", targetId: r.account_id, postRef: r.id, liveAt: r.publish_sent_at });
  return out;
}

async function save(db: Pick<pg.Pool, "query">, p: LivePost & { mark: Mark }, views: number | null, error: string | null, at: Date): Promise<void> {
  await db.query(
    `insert into post_checks (platform, target_id, post_ref, live_at, mark_h, views, error, checked_at) values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (platform, post_ref, mark_h) do update set views = excluded.views, error = excluded.error, checked_at = excluded.checked_at
      where post_checks.error is not null`,
    [p.platform, p.targetId, p.postRef, p.liveAt, p.mark, views, error?.slice(0, 300) ?? null, at],
  );
}

const groupBy = <T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
};

export async function runPostChecks(db: pg.Pool, ring: Ring, http: GoogleHttp, ig: InstagramClient, now: Date = new Date()): Promise<{ saved: number; failed: number }> {
  const out = { saved: 0, failed: 0 };
  const posts = await livePosts(db, new Date(now.getTime() - 50 * H));
  if (posts.length === 0) return out;
  const saved = (await db.query<{ k: string; failed: boolean }>("select post_ref || ':' || mark_h as k, error is not null as failed from post_checks where post_ref = any($1::text[])", [posts.map((p) => p.postRef)])).rows;
  const due = checksDue(posts, new Set(saved.filter((r) => !r.failed).map((r) => r.k)), now, new Set(saved.filter((r) => r.failed).map((r) => r.k)));
  const record = async (p: LivePost & { mark: Mark }, views: number | null, error: string | null) => {
    await save(db, p, views, error, now);
    if (error) out.failed++;
    else out.saved++;
  };

  // Out of YouTube quota: YouTube waits for the next tick; Instagram still goes.
  youtube: for (const [channelId, list] of groupBy(due.filter((d) => d.platform === "youtube"), (d) => d.targetId)) {
    const row = (await db.query<{ id: string }>("select id from youtube_channels where channel_id = $1 and status = 'connected' limit 1", [channelId])).rows[0];
    if (!row) continue;
    const tok = await getAccessToken(db, ring, http, row.id);
    if (!tok.ok) continue;
    const auth = { headers: { authorization: `Bearer ${tok.accessToken}` } };
    const ids = [...new Set(list.map((d) => d.postRef))];
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      if (!(await reserveQuota(db, "videos.list"))) break youtube;
      let stats = new Map<string, Stats>();
      let failure: string | null = null;
      try {
        const res = await http(statsUrl(batch), auth);
        if (res.ok) stats = parseStats(await res.json().catch(() => null));
        else failure = `YouTube statistics answered ${res.status}`;
      } catch (e) {
        failure = `YouTube statistics: ${safeReason(e)}`;
      }
      for (const d of list.filter((x) => batch.includes(x.postRef))) {
        const s = stats.get(d.postRef);
        const error = failure ?? (!s || s.privacy !== "public" ? "not public at check time" : s.views === null ? "YouTube returned no view count" : null);
        await record(d, error ? null : s!.views, error);
      }
    }
  }

  const igDue = due.filter((d) => d.platform === "instagram");
  if (igDue.length) {
    const meta = new Map(
      (await db.query<{ id: string; media_id: string; ig_user_id: string; way: AcctRef["way"]; status: string; account_id: string }>(
        "select p.id, p.media_id, a.ig_user_id, a.way, a.status, a.id as account_id from instagram_posts p join instagram_accounts a on a.id = p.account_id where p.id = any($1::uuid[])",
        [igDue.map((d) => d.postRef)],
      )).rows.map((r) => [r.id, r]),
    );
    for (const [accountId, list] of groupBy(igDue, (d) => d.targetId)) {
      const first = meta.get(list[0]!.postRef);
      if (!first || first.status !== "ok") continue;
      let acct: AcctRef;
      try {
        acct = { igUserId: first.ig_user_id, way: first.way, token: await accountToken(db, ring, accountId) };
      } catch {
        continue;
      }
      for (const d of list) {
        try {
          const views = (await ig.reelStats(acct, meta.get(d.postRef)!.media_id)).views;
          await record(d, views, views === null ? "Instagram returned no view count" : null);
        } catch (e) {
          await record(d, null, `Instagram: ${safeReason(e)}`);
        }
      }
    }
  }
  return out;
}

/** One target's checked posts, oldest first. A late or failed 48 h read counts as missing. */
export async function loadChecked(db: Pick<pg.Pool, "query">, platform: Platform, targetId: string): Promise<CheckedPost[]> {
  const { rows } = await db.query<{ post_ref: string; live_at: Date; mark_h: number; views: string | null; error: string | null; checked_at: Date }>(
    "select post_ref, live_at, mark_h, views::text, error, checked_at from post_checks where platform = $1 and target_id = $2 order by live_at, mark_h",
    [platform, targetId],
  );
  const by = new Map<string, CheckedPost>();
  for (const r of rows) {
    const p = by.get(r.post_ref) ?? { targetId, postRef: r.post_ref, liveAt: r.live_at, views24: null, late24: false, views48: null };
    const ok = r.error === null && r.views !== null;
    if (r.mark_h === 24) {
      p.views24 = ok ? Number(r.views) : null;
      p.late24 = isLate(r.live_at, 24, r.checked_at);
    } else if (ok && !isLate(r.live_at, 48, r.checked_at)) p.views48 = Number(r.views);
    by.set(r.post_ref, p);
  }
  return [...by.values()];
}

export interface OwnTimes { platform: Platform; targetId: string; name: string; blocks: BlockScore[]; lastBlock: number | null; suggestions: Suggestion[] }

/**
 * One entry per connected YouTube channel and per ready Instagram account. The last block is that of the target's most recent
 * post (a scheduled one included), so the test can take turns with the best block.
 */
export async function loadOwnTimes(db: pg.Pool, now: Date = new Date()): Promise<OwnTimes[]> {
  const [guess, channels, accounts, recent] = await Promise.all([
    loadPostingTimes(db),
    db.query<{ channel_id: string; title: string }>("select channel_id, title from youtube_channels where status = 'connected' order by title, channel_id"),
    db.query<{ id: string; username: string }>("select id, username from instagram_accounts where status = 'ok' order by username"),
    livePosts(db, new Date(now.getTime() - 14 * 24 * H)),
  ]);
  const targets: Array<{ platform: Platform; targetId: string; name: string }> = [
    ...channels.rows.map((c) => ({ platform: "youtube" as const, targetId: c.channel_id, name: c.title })),
    ...accounts.rows.map((a) => ({ platform: "instagram" as const, targetId: a.id, name: `@${a.username}` })),
  ];
  return Promise.all(targets.map(async (t) => {
    const blocks = scoreBlocks(await loadChecked(db, t.platform, t.targetId));
    const last = recent.filter((p) => p.platform === t.platform && p.targetId === t.targetId).sort((a, b) => b.liveAt.getTime() - a.liveAt.getTime())[0];
    const lastBlock = last ? blockOf(last.liveAt) : null;
    return { ...t, blocks, lastBlock, suggestions: pickSuggestions(blocks, lastBlock, guess) };
  }));
}

/** Suggestions by channel id or account id, for the schedule boxes. */
export async function loadSuggestions(db: pg.Pool, platform: Platform): Promise<Record<string, Suggestion[]>> {
  return Object.fromEntries((await loadOwnTimes(db)).filter((o) => o.platform === platform).map((o) => [o.targetId, o.suggestions]));
}

export function throttledPostChecks(db: pg.Pool, ring: Ring, http: GoogleHttp, ig: InstagramClient, everyMs = 5 * 60_000): () => Promise<void> {
  let last = 0;
  return async () => {
    const t = Date.now();
    if (t - last < everyMs) return;
    last = t;
    try {
      await runPostChecks(db, ring, http, ig);
    } catch {
      // never reaches the worker loop
    }
  };
}
