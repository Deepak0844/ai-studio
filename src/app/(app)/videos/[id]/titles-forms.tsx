"use client";

import { useActionState } from "react";
import type { Check } from "@/server/core/seo";
import type { UploadDetails } from "@/server/core/upload-details";
import { Button } from "@/ui/primitives/button";
import { StatusLine } from "@/ui/states/status-line";
import { UploadDetailsForm, type TitleOption } from "./details-form";
export { CopyField } from "./copy-field";
import { writeTitlesAction, type SeoState } from "./seo-actions";


/** The YouTube text: one sectioned upload-details form; the suggested titles sit under its Title box. */
export function YoutubeComposer({ videoId, lang, options, headAction, details, channelTitle, chapterLines, descriptionChecks, pinnedComment }: {
  videoId: string; lang: string; options: TitleOption[]; headAction?: React.ReactNode;
  details: { value: UploadDetails; saved: boolean } | null; channelTitle: string | null; chapterLines: string | null;
  descriptionChecks?: Check[]; pinnedComment?: string | null;
}) {
  if (!details) {
    return headAction ? <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="m-0 text-section font-semibold">Title &amp; SEO copy</h3>{headAction}</div> : null;
  }
  return (
    <div data-testid="upload-details" className="flex min-w-0 flex-col">
      <UploadDetailsForm
        key={JSON.stringify(details.value)}
        videoId={videoId}
        details={details.value}
        saved={details.saved}
        channelTitle={channelTitle}
        chapterLines={chapterLines}
        options={options}
        lang={lang}
        descriptionChecks={descriptionChecks}
        pinnedComment={pinnedComment}
        headAction={headAction}
      />
    </div>
  );
}

/** "Write titles" / "Regenerate": queues the on-demand step. Free on the Claude Code route; otherwise it costs what the titles model costs. */
export function WriteTitlesForm({ videoId, again, disabled, both = false }: { videoId: string; again: boolean; disabled: boolean; both?: boolean }) {
  const [state, run, pending] = useActionState<SeoState, FormData>(writeTitlesAction, {});
  return (
    <form action={run} className="flex min-w-0 flex-wrap items-center gap-3">
      <input type="hidden" name="videoId" value={videoId} />
      <Button loading={pending} type="submit" variant="secondary" disabled={pending || disabled}>{again ? "Regenerate" : "Write titles"}</Button>
      {both ? <span className="text-small text-muted">This writes both the YouTube and Instagram text.</span> : null}
      {state.message ? <StatusLine tone={state.ok ? "ok" : "error"}>{state.message}</StatusLine> : null}
    </form>
  );
}
