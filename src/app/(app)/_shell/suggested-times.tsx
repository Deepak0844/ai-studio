"use client";

import Link from "next/link";
import { blockTime, suggestionLabel, type Platform, type Suggestion } from "@/server/core/post-checks";
import { nextSlot } from "@/server/core/posting-times";
import { pressable } from "@/ui/primitives/button";
import { cn, focusRing } from "@/ui/lib/cn";

/** Up to 3 times beside a schedule box, each saying where it comes from. A tap only fills the box; nothing is scheduled by it. */
export function SuggestedTimes({ suggestions, platform, disabled = false, onPick }: { suggestions: readonly Suggestion[]; platform: Platform; disabled?: boolean; onPick: (value: string) => void }) {
  if (suggestions.length === 0) {
    return <p className="m-0 text-small text-muted"><Link href="/settings/schedule" className="underline">No suggested times yet</Link></p>;
  }
  return (
    <div data-testid="suggested-times" className="flex min-w-0 flex-col gap-1.5">
      <span className="text-small text-muted">Suggested times (IST)</span>
      <div className="flex min-w-0 flex-wrap gap-2">
        {suggestions.map((s) => {
          const label = suggestionLabel(s, platform);
          return (
            // The clock is read on the click, never during render.
            <button key={s.hour} type="button" disabled={disabled} title={`${blockTime(s.hour)} IST · ${label}`} onClick={() => onPick(nextSlot(s.hour, new Date()))}
              className={cn("flex min-h-11 flex-col items-start justify-center rounded-control border border-border bg-surface px-3 py-1.5 text-left transition-colors hover:border-faint hover:bg-raised disabled:opacity-50", pressable, focusRing)}>
              <span className="text-body font-medium text-text">{blockTime(s.hour)}{s.pick ? <span className="ml-1.5 text-small font-normal text-pill-positive-ink">suggested</span> : null}</span>
              <span className="text-small text-muted">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
