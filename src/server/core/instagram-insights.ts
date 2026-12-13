// Pure parsing of Instagram insights answers. No IO.

/** Reel metric names as Meta spells them. */
export const REEL_METRICS = ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"] as const;

export interface ReelStats {
  views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saved: number | null; interactions: number | null;
  /** Meta's watch times, taken as milliseconds (the reference page states no unit). */
  avgWatchMs: number | null; totalWatchMs: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** One metric from an insights answer: `total_value.value` (account totals) or the first `values[].value` (media). Missing -> null. */
export function insightValue(body: unknown, name: string): number | null {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const m = (data as Array<{ name?: unknown; total_value?: { value?: unknown }; values?: Array<{ value?: unknown }> }>).find((d) => d?.name === name);
  return num(m?.total_value?.value ?? m?.values?.[0]?.value);
}

export function parseReelStats(body: unknown): ReelStats {
  const v = (n: (typeof REEL_METRICS)[number]) => insightValue(body, n);
  return {
    views: v("views"), reach: v("reach"), likes: v("likes"), comments: v("comments"), shares: v("shares"), saved: v("saved"),
    interactions: v("total_interactions"), avgWatchMs: v("ig_reels_avg_watch_time"), totalWatchMs: v("ig_reels_video_view_total_time"),
  };
}
