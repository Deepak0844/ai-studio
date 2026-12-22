"use client";

import { useActionState, useState } from "react";
import type { Check } from "@/server/core/seo";
import type { UploadDetails } from "@/server/core/upload-details";
import { Button } from "@/ui/primitives/button";
import { Pill } from "@/ui/primitives/pill";
import { cn, focusRing } from "@/ui/lib/cn";
import { StatusLine } from "@/ui/states/status-line";
import { saveDetailsAction, type DetailsState } from "./details-actions";
import { CopyField } from "./copy-field";

const FIELD = "w-full rounded-control border border-control bg-page px-3 py-2 text-body text-text transition-colors hover:border-faint";
const SECTION = "flex min-w-0 flex-col gap-2 border-b border-border py-4 first:pt-0 last:border-b-0";
const HEAD = "flex min-w-0 flex-wrap items-center justify-between gap-2";
const LABEL = "text-small font-semibold text-text";
const ANGLE: Record<string, string> = { premise: "Build challenge", clear: "Clear", curiosity: "Curiosity", number: "Number or surprise" };
export type TitleOption = { angle: string; text: string; checks: Check[] };

/** No / Yes as two real radio buttons drawn as a switch: always visible, no folded box to open first. */
function YesNo({ name, label, value }: { name: string; label: string; value: boolean }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-small text-muted">{label}</legend>
      <div className="inline-flex w-fit gap-0.5 rounded-control bg-raised p-0.5">
        {(["no", "yes"] as const).map((v) => (
          <label key={v} className="relative">
            <input type="radio" name={name} value={v} defaultChecked={(v === "yes") === value} className="peer sr-only" />
            <span className={cn("block cursor-pointer rounded-[5px] px-3.5 py-1 text-body font-medium text-muted transition-colors hover:text-text peer-checked:bg-surface peer-checked:text-text peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-text")}>{v === "no" ? "No" : "Yes"}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Upload details as one form in sections: title (with the suggested titles under it), description, tags, pinned comment, settings.
 *  Each text has its own Copy button. One bar at the bottom says whether anything is unsaved. Saving never uploads anything. */
export function UploadDetailsForm({ videoId, details, saved, channelTitle, chapterLines = null, options = [], lang, descriptionChecks = [], pinnedComment = null, headAction }: {
  videoId: string; details: UploadDetails; saved: boolean; channelTitle: string | null; chapterLines?: string | null;
  options?: TitleOption[]; lang?: string; descriptionChecks?: Check[]; pinnedComment?: string | null; headAction?: React.ReactNode;
}) {
  const [state, run, pending] = useActionState<DetailsState, FormData>(saveDetailsAction, {});
  const [title, setTitle] = useState(details.title);
  const [description, setDescription] = useState(details.description);
  const [tags, setTags] = useState(details.tags.join(", "));
  // Unsaved = changed since the last answer from the server, or the last save failed.
  const [changedAt, setChangedAt] = useState<DetailsState | null>(null);
  const dirty = changedAt !== null && (changedAt === state || !state.ok);
  const setDirty = () => setChangedAt(state);
  const addChapters = () => {
    if (!chapterLines || description.includes(chapterLines)) return;
    setDescription(`${description.trimEnd()}${description.trim() === "" ? "" : "\n\n"}${chapterLines}`);
    setDirty();
  };
  const tagCount = tags.split(",").map((t) => t.trim()).filter(Boolean).length;
  return (
    <>
    {/* The regenerate button is its own form, so it sits above this one: a form can't hold another form. */}
    {headAction ? <div className="flex flex-wrap items-center justify-between gap-2 pb-3"><span className="text-small text-muted">Pick a suggested title or write your own.</span>{headAction}</div> : null}
    <form action={run} onChange={() => setDirty()} data-testid="details-form" className="flex min-w-0 flex-col">
      <input type="hidden" name="videoId" value={videoId} />

      <div className={SECTION}>
        <div className={HEAD}>
          <label htmlFor={`title-${videoId}`} className={LABEL}>Title</label>
          <span className="text-small text-muted tabular-nums">{[...title].length} / 100</span>
        </div>
        <input id={`title-${videoId}`} name="title" lang={lang} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={FIELD} required />
        {options.length > 0 ? (
          <ul aria-label="Suggested titles" className="m-0 flex list-none flex-col gap-1.5 p-0">
            {options.map((o, i) => {
              const on = title === o.text;
              const bad = o.checks.filter((c) => !c.ok);
              return (
                <li key={i} data-testid="title-option">
                  <button type="button" aria-pressed={on} onClick={() => { setTitle(o.text); setDirty(); }}
                    className={cn("flex w-full min-w-0 items-center justify-between gap-3 rounded-control border px-3 py-2 text-left transition-colors", on ? "border-text bg-raised" : "border-border hover:border-faint hover:bg-raised", focusRing)}>
                    <span lang={lang} className="min-w-0 text-body [overflow-wrap:anywhere]">{o.text}</span>
                    <span className="shrink-0 text-small text-muted">{ANGLE[o.angle] ?? o.angle} · <span className="tabular-nums">{[...o.text].length}</span>{bad.length ? " · Check" : ""}</span>
                  </button>
                  {bad.length ? <ul className="m-0 mt-1 flex list-none flex-wrap gap-1.5 p-0">{bad.map((c) => <li key={c.id}><Pill tone="warning">Check: {c.label}</Pill></li>)}</ul> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <div className={SECTION}>
        <div className={HEAD}>
          <label htmlFor={`desc-${videoId}`} className={LABEL}>Description</label>
          <span className="flex items-center gap-2">
            {chapterLines ? <Button variant="ghost" size="sm" onClick={addChapters}>+ Add chapters</Button> : null}
            <CopyField value={description} label="Copy description" />
          </span>
        </div>
        <textarea id={`desc-${videoId}`} name="description" lang={lang} value={description} onChange={(e) => setDescription(e.target.value)} rows={5} className={FIELD} />
        {chapterLines ? <pre data-testid="chapter-lines" className="m-0 whitespace-pre-wrap rounded-control bg-raised p-2.5 text-small text-muted [overflow-wrap:anywhere]">{chapterLines}</pre> : null}
        {descriptionChecks.length ? <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">{descriptionChecks.map((c) => <li key={c.id}><Pill tone={c.ok ? "positive" : "warning"}>{c.ok ? "OK" : "Check"}: {c.label}</Pill></li>)}</ul> : null}
      </div>

      <div className={SECTION}>
        <div className={HEAD}>
          <label htmlFor={`tags-${videoId}`} className={LABEL}>Tags</label>
          <span className="flex items-center gap-2"><span className="text-small text-muted tabular-nums">{tagCount} tags · {tags.length} / 500</span><CopyField value={tags} label="Copy tags" /></span>
        </div>
        <input id={`tags-${videoId}`} name="tags" lang={lang} value={tags} onChange={(e) => setTags(e.target.value)} className={FIELD} />
      </div>

      {pinnedComment ? (
        <div className={SECTION}>
          <div className={HEAD}>
            <span className={LABEL}>Pinned comment</span>
            <CopyField value={pinnedComment} label="Copy pinned comment" />
          </div>
          <p lang={lang} className="m-0 rounded-control bg-raised px-3 py-2 text-body [overflow-wrap:anywhere]">{pinnedComment}</p>
          <p className="m-0 text-small text-muted">Posted right after a public upload, and on the Reel once it is posted, when comment dry run is off. Pin it yourself in each app.</p>
        </div>
      ) : null}

      <div className={SECTION}>
        <div className={HEAD}>
          <span className={LABEL}>Upload settings</span>
          <span className="text-small text-muted">{channelTitle ? `From "${channelTitle}"` : "General defaults"}</span>
        </div>
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4">
          <YesNo name="made_for_kids" label="Made for kids?" value={details.made_for_kids} />
          <YesNo name="synthetic_content" label="Looks real but is made or changed by AI?" value={details.synthetic_content} />
          <div className="flex gap-3">
            <label className="flex flex-col gap-1.5 text-small text-muted">Category
              <input name="category_id" type="number" min={1} max={99} defaultValue={details.category_id} title="27 = Education" className={cn(FIELD, "w-20")} required />
            </label>
            <label className="flex flex-col gap-1.5 text-small text-muted">Language
              <input name="language" defaultValue={details.language} maxLength={12} className={cn(FIELD, "w-20")} required />
            </label>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface py-3">
        <div className="min-w-0">
          <span className={cn("text-small", dirty ? "font-medium text-pill-warning-ink" : "text-muted")}>{dirty ? "Unsaved changes" : saved || state.ok ? "All saved" : "Not saved yet: these are suggestions"}</span>
          <StatusLine tone={state.ok ? "ok" : "error"} className="min-h-0">{state.ok ? null : state.message}</StatusLine>
        </div>
        <Button type="submit" loading={pending} variant={dirty || !saved ? "primary" : "secondary"}>Save details</Button>
      </div>
    </form>
    </>
  );
}
