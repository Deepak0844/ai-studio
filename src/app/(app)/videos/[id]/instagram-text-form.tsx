"use client";

import { useActionState, useState } from "react";
import { Button } from "@/ui/primitives/button";
import { cn } from "@/ui/lib/cn";
import { StatusLine } from "@/ui/states/status-line";
import { CopyField } from "./copy-field";
import { saveInstagramTextAction, type IgState } from "./instagram-actions";

const FIELD = "w-full rounded-control border border-control bg-page px-3 py-2 text-body text-text transition-colors hover:border-faint";
const HEAD = "flex min-w-0 flex-wrap items-center justify-between gap-2";
const LABEL = "text-small font-semibold text-text";

/** The Reel's words, editable in place (no second read-only copy). Boxes are controlled so a refused save keeps what was typed. */
export function InstagramTextForm({ videoId, title, caption, hashtags, altText, full, lang }: { videoId: string; title: string; caption: string; hashtags: string; altText?: string; full: string; lang: string }) {
  const [t, setTitle] = useState(title);
  const [c, setCaption] = useState(caption);
  const [h, setHashtags] = useState(hashtags);
  const [state, save, pending] = useActionState<IgState, FormData>(saveInstagramTextAction, {});
  const dirty = t !== title || c !== caption || h !== hashtags;
  return (
    <form action={save} data-testid="instagram-edit" className="flex min-w-0 flex-col gap-4">
      <input type="hidden" name="videoId" value={videoId} />
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className={HEAD}>
          <label htmlFor={`ig-title-${videoId}`} className={LABEL}>Title</label>
          <span className="flex items-center gap-2"><span className="text-small text-muted tabular-nums">{[...t].length} chars · first line of the caption</span><CopyField value={t} label="Copy Instagram title" /></span>
        </div>
        <input id={`ig-title-${videoId}`} data-testid="instagram-title" name="title" aria-label="Title" lang={lang} value={t} onChange={(e) => setTitle(e.target.value)} required className={FIELD} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className={HEAD}>
          <label htmlFor={`ig-caption-${videoId}`} className={LABEL}>Caption</label>
          <CopyField value={full} label="Copy Instagram caption" text="Copy all" />
        </div>
        <textarea id={`ig-caption-${videoId}`} data-testid="instagram-caption" name="caption" aria-label="Caption" lang={lang} value={c} onChange={(e) => setCaption(e.target.value)} required rows={4} className={FIELD} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={`ig-tags-${videoId}`} className={LABEL}>Hashtags</label>
        <input id={`ig-tags-${videoId}`} data-testid="instagram-hashtags" name="hashtags" aria-label="Hashtags" lang={lang} value={h} onChange={(e) => setHashtags(e.target.value)} className={FIELD} />
      </div>
      {altText ? (
        <div data-testid="instagram-alt" className="flex min-w-0 flex-col gap-1.5">
          <div className={HEAD}>
            <span className={LABEL}>Alt text <span className="font-normal text-muted">· for accessibility and search</span></span>
            <CopyField value={altText} label="Copy Instagram alt text" />
          </div>
          <p lang={lang} className="m-0 rounded-control bg-raised px-3 py-2 text-body [overflow-wrap:anywhere]">{altText}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="min-w-0">
          <span className={cn("text-small", dirty ? "font-medium text-pill-warning-ink" : "text-muted")}>{dirty ? "Unsaved changes" : "All saved"}</span>
          <StatusLine tone={state.ok ? "ok" : "error"} className="min-h-0">{state.ok ? null : state.message}</StatusLine>
        </div>
        <Button loading={pending} type="submit" disabled={pending || !dirty}>Save text</Button>
      </div>
    </form>
  );
}
