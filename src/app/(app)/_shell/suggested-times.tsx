"use client";

import Link from "next/link";
import { nextSlot, slotLabel, type PostingTimes } from "@/server/core/posting-times";
import { pressable } from "@/ui/primitives/button";
import { cn, focusRing } from "@/ui/lib/cn";

/** Up to 3 times beside a schedule box. A tap only fills the box; nothing is scheduled by it. */
export function SuggestedTimes({ times, borrowed = false, disabled = false, onPick }: { times: PostingTimes | null; borrowed?: boolean; disabled?: boolean; onPick: (value: string) => void }) {
  const blocks = times?.blocks.slice(0, 3) ?? [];
  if (blocks.length === 0) {
    return <p className="m-0 text-small text-muted"><Link href="/settings/schedule" className="underline">No suggested times yet</Link></p>;
  }
  return (
    <div data-testid="suggested-times" className="flex min-w-0 flex-col gap-1.5">
      <span className="text-small text-muted">Good times (when similar Shorts did well){borrowed ? ", borrowed from YouTube Shorts" : ""}</span>
      <div className="flex min-w-0 flex-wrap gap-2">
        {blocks.map((b, i) => {
          const [time, rest] = slotLabel(b, false).split(" · ");
          return (
            // The clock is read on the click, never during render.
            <button key={b.hour} type="button" disabled={disabled} title={slotLabel(b, borrowed)} onClick={() => onPick(nextSlot(b.hour, new Date()))}
              className={cn("flex min-h-11 flex-col items-start justify-center rounded-control border border-border bg-surface px-3 py-1.5 text-left transition-colors hover:border-faint hover:bg-raised disabled:opacity-50", pressable, focusRing)}>
              <span className="text-body font-medium text-text">{time?.replace(" IST", "")}{i === 0 ? <span className="ml-1.5 text-small font-normal text-pill-positive-ink">best</span> : null}</span>
              <span className="text-small text-muted">{rest?.replace(" similar Shorts, ", " Shorts · ").replace(" views per subscriber", " views/sub")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
