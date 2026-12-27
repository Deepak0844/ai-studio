import { existsSync } from "node:fs";
import path from "node:path";
import { instagramFull } from "@/server/core/seo";
import { listAccounts } from "@/server/db/instagram-accounts";
import { listPostsForVideo, REEL_COVER_PATH } from "@/server/db/instagram-posts";
import { storageRoot } from "@/server/storage/paths";
import { loadSuggestions } from "@/server/db/post-checks";
import { getPool } from "@/server/db/pool";
import { loadSeoTab } from "@/server/db/seo";
import type { VideoPage } from "@/server/db/video-page";
import { InstagramPostPanel } from "./instagram-post-panel";
import { InstagramTextForm } from "./instagram-text-form";
import { ReelCover } from "./reel-cover";
import { WriteTitlesForm } from "./titles-forms";
import { cn } from "@/ui/lib/cn";
import { pressable } from "@/ui/primitives/button";

// The Instagram tab (Shorts only): post or schedule the Reel to a connected account, or download it and copy the text.
// No YouTube text is shown here.
export async function InstagramTabPanel({ p }: { p: VideoPage }) {
  const pool = getPool();
  const [t, accounts, posts, suggestions] = await Promise.all([loadSeoTab(pool, p.head.id), listAccounts(pool), listPostsForVideo(pool, p.head.id), loadSuggestions(pool, "instagram")]);
  const ig = t.body?.instagram;
  const lang = p.head.language;
  const hasCover = existsSync(path.join(storageRoot(), REEL_COVER_PATH(p.head.id)));
  const CARD = "flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface p-pad";
  return (
    <div className="flex min-w-0 flex-col gap-gap">
      <section aria-label="Instagram text" className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="m-0 text-section font-semibold text-text">Text</h3>
            <p className="m-0 text-small text-muted">Or post it yourself: download the video and copy the text.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {p.videoSrc ? (
              <a href={p.videoSrc} download={`reel-${p.head.id}.mp4`} className={cn("inline-flex min-h-11 items-center rounded-control border border-control bg-surface px-3 text-small font-medium text-text hover:border-faint hover:bg-raised sm:min-h-8", pressable)}>
                Download video
              </a>
            ) : null}
            <WriteTitlesForm videoId={p.head.id} again={t.body !== null} disabled={!t.canWrite || t.busy} both />
          </div>
        </div>
        {!p.videoSrc ? <p className="m-0 text-small text-muted">No video yet. It can be downloaded after the video is made.</p> : null}
        {!t.canWrite && !ig ? <p className="m-0 text-small text-muted">Approve the script first to generate copy.</p> : null}
        {t.busy ? <p className="m-0 text-small text-muted">Writing copy now…</p> : null}
        {!t.busy && p.runStatus.seo === "failed" ? <p role="alert" className="m-0 text-small text-pill-negative-ink">Last run failed (see History). Regenerate to retry.</p> : null}
        {t.stale ? <p className="m-0 text-small text-pill-negative-ink">Script changed. Regenerate to match.</p> : null}
        {!ig ? (
          <p data-testid="empty" className="m-0 rounded-control border border-dashed border-border p-pad text-body text-muted">No Instagram text yet. Write titles or Regenerate to make it.</p>
        ) : (
          // keyed by the text, so a Regenerate refills the boxes
          <InstagramTextForm key={instagramFull(ig)} videoId={p.head.id} title={ig.title} caption={ig.caption} hashtags={ig.hashtags.join(" ")} altText={ig.altText || undefined} full={instagramFull(ig)} lang={lang} />
        )}
      </section>

      <section aria-label="Post to Instagram" className={CARD}>
        <h3 className="m-0 text-section font-semibold text-text">Post to Instagram</h3>
        <InstagramPostPanel videoId={p.head.id} accounts={accounts} posts={posts} hasVideo={!!p.videoSrc} hasText={!!ig} hasCover={hasCover} suggestions={suggestions} />
      </section>

      {ig && p.videoSrc ? (
        <section aria-label="Reel cover" className={CARD}>
          <h3 className="m-0 text-section font-semibold text-text">Reel cover</h3>
          <ReelCover src={p.videoSrc} title={ig.title} videoId={p.head.id} canPost={accounts.length > 0} stills={p.coverStills} startAt={p.coverAt} />
        </section>
      ) : null}
    </div>
  );
}
