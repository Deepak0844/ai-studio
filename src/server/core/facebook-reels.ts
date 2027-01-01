// Pairs an Instagram Reel with its copy on the linked Facebook Page. Meta gives no id that links the two. No IO.

export interface PageReel { id: string; createdAt: number; text: string; views: number | null }

const NEAR_MS = 10 * 60_000;
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** /{page}/video_reels. Rows without an id or a time are left out. */
export function parsePageReels(body: unknown): PageReel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  return (data as Array<Record<string, unknown> | null>).flatMap((r) => {
    const createdAt = Date.parse(String(r?.created_time));
    if (typeof r?.id !== "string" || !Number.isFinite(createdAt)) return [];
    return [{ id: r.id, createdAt, text: typeof r.description === "string" ? r.description : "", views: typeof r.views === "number" && r.views >= 0 ? r.views : null }];
  });
}

/** The one copy with the same caption; else the only one posted within ten minutes. Two candidates: none, never a guess. */
export function matchPageReel(reels: PageReel[], post: { caption: string; postedAt: number | null }): PageReel | null {
  const text = norm(post.caption);
  const same = text ? reels.filter((r) => norm(r.text) === text) : [];
  if (same.length) return same.length === 1 ? same[0]! : null;
  const at = post.postedAt;
  const near = at === null ? [] : reels.filter((r) => Math.abs(r.createdAt - at) <= NEAR_MS);
  return near.length === 1 ? near[0]! : null;
}
