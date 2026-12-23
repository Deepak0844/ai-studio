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

/**
 * When a Short went public, from its latest metadata. Public: the go-live time when set, else the upload finish. Private: the
 * go-live time (a scheduled video), else never. Unlisted or unreadable: never.
 */
export function youtubeLiveAt(meta: unknown, finishedAt: Date | null): Date | null {
  const m = meta as { visibility?: unknown; publish_at?: unknown } | null;
  if (!m || (m.visibility !== "public" && m.visibility !== "private")) return null;
  if (typeof m.publish_at === "string") {
    const ms = Date.parse(m.publish_at);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }
  if (m.publish_at != null) return null;
  return m.visibility === "public" ? finishedAt : null;
}

/**
 * `done` holds `${postRef}:${mark}` for checks already saved without an error, `tried` those saved with one. A failed check is
 * tried again only while a good read could still be on time: after that it could never be scored, so it is left alone.
 */
export function checksDue(posts: readonly LivePost[], done: ReadonlySet<string>, now: Date, tried: ReadonlySet<string> = new Set()): Array<LivePost & { mark: Mark }> {
  const out: Array<LivePost & { mark: Mark }> = [];
  for (const p of posts) {
    const age = now.getTime() - p.liveAt.getTime();
    if (age > WINDOW_MS) continue;
    for (const mark of MARKS) {
      const key = `${p.postRef}:${mark}`;
      if (age >= mark * H && !done.has(key) && !(tried.has(key) && age > mark * H + LATE_MS)) out.push({ ...p, mark });
    }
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

// ---- suggestions ----

export interface Suggestion { hour: number; source: "test" | "own" | "early" | "guess"; count: number; ratio: number | null; pick: boolean }

/** The middle of a block, for example "9:00 am" for the 8–10 am block. */
export function blockTime(hour: number): string {
  const h = hour + 1;
  return `${h % 12 || 12}:00 ${h < 12 ? "am" : "pm"}`;
}

const isTest = (hour: number): boolean => (TEST_BLOCKS as readonly number[]).includes(hour);
const fromOwn = (b: BlockScore): Suggestion => ({ hour: b.hour, source: b.status === "known" ? "own" : "early", count: b.count, ratio: b.median, pick: false });

/**
 * At most 3, the pick first. While some test block has fewer than 5 posts, every other post goes to the emptiest test block
 * (ties by TEST_BLOCKS order); the rest go to the best own block outside the test, else the guess's best outside the test.
 */
export function pickSuggestions(scores: readonly BlockScore[], lastBlock: number | null, guess: { blocks: ReadonlyArray<{ hour: number; count: number }> } | null): Suggestion[] {
  const ranked = [...scores].sort((a, b) => (a.status === b.status ? 0 : a.status === "known" ? -1 : 1) || b.median - a.median || b.count - a.count);
  const countOf = (hour: number) => scores.find((s) => s.hour === hour)?.count ?? 0;
  const open = TEST_BLOCKS.filter((h) => countOf(h) < KNOWN_AT);
  const testHour = open.reduce<number | null>((best, h) => (best === null || countOf(h) < countOf(best) ? h : best), null);
  const test: Suggestion | null = testHour === null ? null : { hour: testHour, source: "test", count: countOf(testHour), ratio: null, pick: false };
  const guesses: Suggestion[] = (guess?.blocks ?? []).map((g) => ({ hour: g.hour, source: "guess", count: g.count, ratio: null, pick: false }));
  const inTest = test !== null;
  const ownBest = ranked.find((b) => !inTest || !isTest(b.hour));
  const best: Suggestion | null = ownBest ? fromOwn(ownBest) : (guesses.find((g) => !inTest || !isTest(g.hour)) ?? null);
  const testFirst = test !== null && (lastBlock === null || !isTest(lastBlock));
  const out: Suggestion[] = [];
  const add = (s: Suggestion | null | undefined) => {
    if (s && out.length < 3 && !out.some((o) => o.hour === s.hour)) out.push({ ...s, pick: out.length === 0 });
  };
  for (const s of testFirst ? [test, best] : [best, test]) add(s);
  for (const b of ranked) add(fromOwn(b));
  for (const g of guesses) add(g);
  return out;
}

export function suggestionLabel(s: Suggestion, platform: Platform): string {
  switch (s.source) {
    case "test":
      return `Test slot · ${s.count} of ${KNOWN_AT}`;
    case "own":
      return `From your ${s.count} ${platform === "youtube" ? "Shorts" : "Reels"} · ${s.ratio}× your usual`;
    case "early":
      return `Early · ${s.count} of ${KNOWN_AT}`;
    case "guess":
      return `Guess from similar Shorts${platform === "instagram" ? " · borrowed from YouTube" : ""}`;
  }
}

/** "Test: 9 am 2/5 · 1 pm 0/5 · …", or "Test finished" once every test block has 5 posts. */
export function testProgress(scores: readonly BlockScore[]): string {
  const counts = TEST_BLOCKS.map((h) => [h, scores.find((s) => s.hour === h)?.count ?? 0] as const);
  if (counts.every(([, n]) => n >= KNOWN_AT)) return "Test finished";
  return `Test: ${counts.map(([h, n]) => `${blockTime(h).replace(":00", "")} ${Math.min(n, KNOWN_AT)}/${KNOWN_AT}`).join(" · ")}`;
}
