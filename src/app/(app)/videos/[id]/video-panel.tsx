"use client";

import { useEffect, useState } from "react";
import { cn, focusRing } from "@/ui/lib/cn";

export type PanelTab = { id: string; label: string; count?: number; node: React.ReactNode };

/** The right side of the Video step: one panel, one view at a time (Quality check, Evidence, Chat), so the page does not grow
 *  with every claim or message. Every view stays mounted, so a half-filled form is not lost. A link to #film-chat opens the chat. */
export function VideoPanel({ tabs, initial }: { tabs: PanelTab[]; initial?: string }) {
  const [on, setOn] = useState(initial && tabs.some((t) => t.id === initial) ? initial : tabs[0]?.id);
  useEffect(() => {
    const follow = () => { if (window.location.hash === "#film-chat" && tabs.some((t) => t.id === "chat")) setOn("chat"); };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [tabs]);
  return (
    <section aria-label="Checks, evidence and chat" data-testid="video-panel" className="flex min-w-0 flex-col rounded-card border border-border bg-surface">
      <div role="tablist" aria-label="Video panel" className="flex flex-wrap gap-0.5 border-b border-border p-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`vp-tab-${t.id}`}
            aria-selected={on === t.id}
            aria-controls={`vp-panel-${t.id}`}
            onClick={() => setOn(t.id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 text-body font-medium transition-colors sm:min-h-9",
              on === t.id ? "bg-raised text-text" : "text-muted hover:bg-raised/60 hover:text-text",
              focusRing,
            )}
          >
            {t.label}
            {t.count ? <span className="rounded-full bg-page px-1.5 text-small tabular-nums text-muted">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`vp-panel-${t.id}`} aria-labelledby={`vp-tab-${t.id}`} hidden={on !== t.id} className="flex min-w-0 flex-col gap-gap p-pad">
          {t.node}
        </div>
      ))}
    </section>
  );
}
