import { getPool } from "@/server/db/pool";
import { loadSeoTab } from "@/server/db/seo";
import { loadThumbnailTab } from "@/server/db/thumbnail";
import { loadChapterLines, loadUploadDetails } from "@/server/db/upload-details";
import type { VideoPage } from "@/server/db/video-page";
import { ApproveThumbnailForm, MakeThumbnailForm } from "./thumbnail-forms";
import { Box } from "./box";
import { WriteTitlesForm, YoutubeComposer } from "./titles-forms";


// The YouTube tab (id "titles"): three title options, the description, tags, pinned comment and upload details composer.
export async function TitlesTabPanel({ p }: { p: VideoPage }) {
  const t = await loadSeoTab(getPool(), p.head.id);
  const details = await loadUploadDetails(getPool(), p.head.id);
  const chapterLines = await loadChapterLines(getPool(), p.head.id);
  const thumb = p.head.format === "long" ? await loadThumbnailTab(getPool(), p.head.id) : null;
  const lang = p.head.language;
  const b = t.body;

  return (
    <>
      <div data-testid="youtube-text" className="flex min-w-0 flex-col gap-3">
        <YoutubeComposer
          videoId={p.head.id}
          lang={lang}
          options={b?.options ?? []}
          headAction={<WriteTitlesForm videoId={p.head.id} again={b !== null} disabled={!t.canWrite || t.busy} />}
          descriptionChecks={b?.descriptionChecks}
          pinnedComment={b?.pinnedComment ?? null}
          details={details ? { value: details.saved ?? details.draft, saved: details.saved !== null } : null}
          channelTitle={details?.channelTitle ?? null}
          chapterLines={chapterLines}
        />
        {!t.canWrite && b === null ? <p className="m-0 text-small text-muted">Approve the script first to generate titles.</p> : null}
        {t.busy ? <p className="m-0 text-small text-muted">Writing titles now…</p> : null}
        {!t.busy && p.runStatus.seo === "failed" ? <p role="alert" className="m-0 text-small text-pill-negative-ink">Last run failed (see History). Regenerate to retry.</p> : null}
        {t.stale ? <p data-testid="titles-stale" className="m-0 text-small text-pill-negative-ink">Script changed. Regenerate to match.</p> : null}
        {b === null ? <p data-testid="empty" className="m-0 rounded-control border border-dashed border-border p-pad text-body text-muted">No titles yet.</p> : null}
      </div>
      {thumb ? (
        <Box title="Thumbnail" testid="thumbnail">
          {thumb.busy ? <p className="m-0 text-small text-muted">Drawing thumbnail…</p> : null}
          {!thumb.busy && thumb.failed ? <p role="alert" className="m-0 text-small text-pill-negative-ink">Last run failed (see History). Remake to retry.</p> : null}
          {thumb.src ? (
            // eslint-disable-next-line @next/next/no-img-element -- a signed media address of our own picture; next/image would need the host allow-listed
            <img data-testid="thumbnail-image" src={thumb.src} alt="The thumbnail card" width={640} height={360} className="h-auto max-w-full rounded-card bg-raised" />
          ) : thumb.hasCard ? <p className="m-0 text-small text-muted">Preview unavailable (media key locked).</p> : null}
          {thumb.hasCard && thumb.seenHash ? (thumb.approved ? <p data-testid="thumbnail-approved" className="m-0 text-body text-pill-positive-ink">Thumbnail approved.</p> : <ApproveThumbnailForm key={thumb.seenHash} videoId={p.head.id} seenHash={thumb.seenHash} />) : null}
          <MakeThumbnailForm videoId={p.head.id} again={thumb.hasCard} disabled={thumb.busy} pictures={thumb.pictures} />
        </Box>
      ) : null}
    </>
  );
}
