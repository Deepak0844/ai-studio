// Posting times from the owner's own posts: views exactly 24 h and 48 h after a post goes live, scored per 2-hour block of
// India time. Pure: no IO. A post is compared with the posts nearest it in time, so a growing channel does not make newer
// blocks look better just for being newer.

export const TEST_BLOCKS = [8, 12, 14, 0] as const;
export const MARKS = [24, 48] as const;
/** A block counts as known at this many scored posts. */
export const KNOWN_AT = 5;

export type Platform = "youtube" | "instagram";
export type Mark = (typeof MARKS)[number];

const H = 3600_000;
const IST_MS = 5.5 * H;
/** A post is looked at while it is at most this old: the last mark plus the late allowance. */
const WINDOW_MS = 50 * H;
/** A check this long past its mark is kept but never scored. */
const LATE_MS = 2 * H;
const NEAREST = 10;
const MIN_BASE = 3;

/** Block start in IST: 0, 2 … 22. */
export const blockOf = (liveAt: Date): number => Math.floor(new Date(liveAt.getTime() + IST_MS).getUTCHours() / 2) * 2;

export interface LivePost { platform: Platform; targetId: string; postRef: string; liveAt: Date }

/** `done` holds `${postRef}:${mark}` for checks already saved without an error. */
export function checksDue(posts: readonly LivePost[], done: ReadonlySet<string>, now: Date): Array<LivePost & { mark: Mark }> {
  const out: Array<LivePost & { mark: Mark }> = [];
  for (const p of posts) {
    const age = now.getTime() - p.liveAt.getTime();
    if (age > WINDOW_MS) continue;
    for (const mark of MARKS) if (age >= mark * H && !done.has(`${p.postRef}:${mark}`)) out.push({ ...p, mark });
  }
  return out;
}

export const isLate = (liveAt: Date, mark: Mark, checkedAt: Date): boolean => checkedAt.getTime() - (liveAt.getTime() + mark * H) > LATE_MS;

export interface CheckedPost { targetId: string; postRef: string; liveAt: Date; views24: number | null; late24: boolean; views48: number | null }
export interface BlockScore {
  hour: number;
  count: number;
  /** Median of the posts' ratios to their nearby posts, 1 decimal. */
  median: number;
  /** Raw median views at 24 h and 48 h. */
  views24: number;
  views48: number | null;
  status: "known" | "early";
}

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)]! + s[Math.ceil((s.length - 1) / 2)]!) / 2;
}

/** One target's posts. Late or failed 24 h checks are neither scored nor used as another post's baseline. */
export function scoreBlocks(posts: readonly CheckedPost[]): BlockScore[] {
  const usable = posts.filter((p): p is CheckedPost & { views24: number } => p.views24 !== null && !p.late24);
  const byBlock = new Map<number, { ratios: number[]; v24: number[]; v48: number[] }>();
  for (const p of usable) {
    const others = usable
      .filter((o) => o !== p)
      .sort((a, b) => Math.abs(a.liveAt.getTime() - p.liveAt.getTime()) - Math.abs(b.liveAt.getTime() - p.liveAt.getTime()))
      .slice(0, NEAREST);
    if (others.length < MIN_BASE) continue;
    const base = median(others.map((o) => o.views24));
    if (base <= 0) continue;
    const b = byBlock.get(blockOf(p.liveAt)) ?? { ratios: [], v24: [], v48: [] };
    b.ratios.push(p.views24 / base);
    b.v24.push(p.views24);
    if (p.views48 !== null) b.v48.push(p.views48);
    byBlock.set(blockOf(p.liveAt), b);
  }
  return [...byBlock]
    .map(([hour, b]) => ({
      hour,
      count: b.ratios.length,
      median: Math.round(median(b.ratios) * 10) / 10,
      views24: Math.round(median(b.v24)),
      views48: b.v48.length ? Math.round(median(b.v48)) : null,
      status: b.ratios.length >= KNOWN_AT ? ("known" as const) : ("early" as const),
    }))
    .sort((a, b) => b.median - a.median || b.count - a.count);
}
