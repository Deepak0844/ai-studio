import type pg from "pg";
import { PAGE_SIZE, type LibraryFilter, type Status } from "@/server/core/videos-view";
import type { VideoFormat, VideoKind, VideoLanguage } from "@/server/db/videos";

export interface LibraryRow {
  id: string;
  topic: string;
  format: VideoFormat;
  kind: VideoKind;
  language: VideoLanguage;
  status: Status;
  createdAt: Date;
  /** Newest of the video's own update and its latest stage run. */
  lastActivity: Date;
  /** Settled spend so far, micro-USD (1 USD = 1_000_000). */
  costMicroUsd: number;
  /** On YouTube or Instagram (or possibly so): cannot be deleted. Same rule as delete_video(). */
  published: boolean;
}

// A short still has to go to Instagram when an account is connected and no post of it has gone out. `v` is the videos row.
const IG_PENDING = "v.format = 'short' and exists (select 1 from instagram_accounts a where a.status = 'ok') and not exists (select 1 from instagram_posts p where p.video_id = v.id and p.state = 'posted')";
// The pipeline leaves a finished video "waiting" so it stays editable; once it is on YouTube (and Instagram, where that applies) the Library calls it done.
const SHOWN_STATUS = `case when v.status = 'waiting' and exists (select 1 from uploads u where u.video_id = v.id and u.status = 'uploaded') then (case when ${IG_PENDING} then 'ig_pending' else 'done' end) else v.status end`;

const PUBLISHED = "exists (select 1 from uploads u where u.video_id = v.id and (u.status = 'uploaded' or u.youtube_id is not null)) or exists (select 1 from instagram_posts p where p.video_id = v.id and p.state in ('posted', 'check_instagram'))";

export async function instagramPending(db: Pick<pg.Pool, "query">, videoId: string): Promise<boolean> {
  return (await db.query(`select 1 from videos v where v.id = $1 and ${IG_PENDING}`, [videoId])).rowCount === 1;
}

/** Newest first, one page (default PAGE_SIZE from `f.page`). `total` counts every match of the filters. */
export async function listVideos(
  db: pg.Pool,
  f: LibraryFilter,
  page: { limit: number; offset: number } = { limit: PAGE_SIZE, offset: (f.page - 1) * PAGE_SIZE },
): Promise<{ rows: LibraryRow[]; total: number; hasNext: boolean }> {
  const r = await db.query(
    `select v.id, v.topic, v.format, v.kind, v.language, ${SHOWN_STATUS} as status, v.created_at, count(*) over () as total,
            greatest(v.updated_at, x.last) as last_activity, x.cost, (${PUBLISHED}) as published
       from videos v
       left join lateral (
         select max(sr.updated_at) as last, coalesce(sum(si.actual_micro_usd) filter (where si.status = 'done'), 0) as cost
           from stage_runs sr left join spend_intents si on si.stage_run_id = sr.id
          where sr.video_id = v.id
       ) x on true
      where ($1::text is null or v.format = $1) and ($2::text is null or ${SHOWN_STATUS} = $2)
        and ($3::text is null or v.language = $3) and ($4::text is null or v.kind = $4)
        and ($5::text is null or v.topic ilike '%' || replace(replace(replace($5, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%')
      order by v.created_at desc, v.id desc
      limit $6 offset $7`,
    [f.format ?? null, f.status ?? null, f.language ?? null, f.kind ?? null, f.q ?? null, page.limit, page.offset],
  );
  const total = r.rows.length ? Number(r.rows[0].total) : page.offset === 0 ? 0 : await countVideos(db, f);
  const rows = r.rows.map(
    (x): LibraryRow => ({ id: x.id, topic: x.topic, format: x.format, kind: x.kind, language: x.language, status: x.status, createdAt: x.created_at, lastActivity: x.last_activity, costMicroUsd: Number(x.cost), published: x.published }),
  );
  return { rows, total, hasNext: page.offset + rows.length < total };
}

/** Count only (a page past the end has no rows to carry the window count). */
async function countVideos(db: pg.Pool, f: LibraryFilter): Promise<number> {
  const r = await db.query<{ n: string }>(
    `select count(*) as n from videos v
      where ($1::text is null or v.format = $1) and ($2::text is null or ${SHOWN_STATUS} = $2)
        and ($3::text is null or v.language = $3) and ($4::text is null or v.kind = $4)
        and ($5::text is null or v.topic ilike '%' || replace(replace(replace($5, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%')`,
    [f.format ?? null, f.status ?? null, f.language ?? null, f.kind ?? null, f.q ?? null],
  );
  return Number(r.rows[0]?.n ?? 0);
}

/** ⌘K jump-to: videos whose title contains `q` (case-insensitive; % and _ match literally), newest first. Blank → []. */
export async function searchVideoTitles(db: Pick<pg.Pool, "query">, q: string, limit = 8): Promise<Array<{ id: string; title: string; format: VideoFormat }>> {
  const term = q.trim();
  if (!term) return [];
  const r = await db.query<{ id: string; topic: string; format: VideoFormat }>(
    `select id, topic, format from videos
      where topic ilike '%' || replace(replace(replace($1, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%'
      order by created_at desc, id desc limit $2`,
    [term, limit],
  );
  return r.rows.map((x) => ({ id: x.id, title: x.topic, format: x.format }));
}
