"use client";

import { useEffect, useState } from "react";
import type { FilmLive } from "@/server/db/film-live";
import { Progress } from "@/ui/primitives/progress";

const EVERY_MS = 2000;

/** How far the film is, asked again every two seconds while the tab is open. The page itself is not drawn again for it. */
export function FilmProgress({ videoId, first }: { videoId: string; first: FilmLive }) {
  const [live, setLive] = useState(first);
  const [lost, setLost] = useState(false);
  const running = first.state === "running";

  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout>;
    const stop = new AbortController();
    const ask = async () => {
      if (!document.hidden) {
        try {
          const r = await fetch(`/api/videos/${videoId}/progress`, { cache: "no-store", signal: stop.signal });
          if (!r.ok) throw new Error(String(r.status));
          const next = ((await r.json()) as { live: FilmLive | null }).live;
          if (next) setLive(next); // null: the step just ended, and the page's own feed brings what comes next
          setLost(false);
        } catch {
          if (!stop.signal.aborted) setLost(true);
        }
      }
      if (!stop.signal.aborted) timer = setTimeout(ask, EVERY_MS);
    };
    timer = setTimeout(ask, EVERY_MS);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [videoId, running]);

  // Nothing is asked for while the film waits or is stopped: what the page brought is what holds.
  const x = running ? live : first;
  const round = x.step.round > 1 ? `, round ${x.step.round}` : "";
  // One line while it waits: the film page must fit one laptop screen, and what the owner answers comes first.
  if (x.state === "waiting") {
    return (
      <section aria-label="Progress now" data-testid="film-running" data-state={x.state} className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 rounded-card border border-border bg-raised px-3 py-1.5">
        <p className="m-0 flex items-baseline gap-2 text-body font-semibold">Whole film <span data-testid="film-percent" className="tabular-nums">{x.percent}%</span></p>
        <Progress value={x.percent} aria-label="Whole film progress" className="h-2 w-auto min-w-24 flex-1 bg-surface" />
        <p data-testid="film-now" className="m-0 text-small text-muted">{x.step.label}{round}: waiting for you</p>
      </section>
    );
  }
  return (
    <section aria-label="Progress now" data-testid="film-running" data-state={x.state} className="flex min-w-0 shrink-0 flex-col gap-3 rounded-card border border-border bg-raised p-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3 text-body">
          <span className="font-semibold">Whole film</span>
          <span data-testid="film-percent" className="text-section font-semibold tabular-nums">{x.percent}%</span>
        </p>
        <Progress value={x.percent} aria-label="Whole film progress" className="h-2 bg-surface" />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="m-0 flex items-baseline justify-between gap-x-3 text-body">
          <span className="min-w-0"><span className="font-medium">{x.step.label}{round}</span>{x.eta ? <span className="text-muted tabular-nums"> · {x.eta}</span> : null}</span>
          <span data-testid="step-percent" className="shrink-0 tabular-nums">{x.step.percent}%</span>
        </p>
        <Progress value={x.step.percent} aria-label={`${x.step.label} progress`} className="bg-surface" />
        <p data-testid="film-now" className="m-0 flex flex-wrap justify-between gap-x-3 text-small text-muted tabular-nums">
          <span className="min-w-0 [overflow-wrap:anywhere]">{x.note}</span>
          {lost ? <span className="text-pill-warning-ink">Not connected to the app, trying again</span>
            : x.activity ? <span data-testid="film-activity" className={x.activity.quiet ? "text-pill-warning-ink" : undefined}>{x.activity.words}</span> : null}
        </p>
      </div>
    </section>
  );
}
