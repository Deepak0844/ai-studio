import { RETENTION_DAYS } from "@/server/core/research";
import type { ResearchView } from "@/server/db/research";
import { AddChannelForm, DecideButtons, FindButtons, FindWinners, OpeningPairForm, RemoveWatch } from "./channel-forms";

// "Channels I learn from". Everything from YouTube is untrusted text: shown through React's escaping and never acted on.
const card = "flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-pad";
const n = (v: number) => v.toLocaleString("en-US");
const SHOWN = 8; // suggestions listed before "Show more"

/** "topic overlap 2 word(s); language matches; 253 subscribers" as short tags. */
const tags = (reason: string) => reason.split(/;\s*/).map((t) => t.replace(/\((s)\)/g, "s").replace(/^topic overlap (\d+) words?/, "$1 topic words").trim()).filter(Boolean);
const initial = (t: string) => [...t.trim()][0]?.toUpperCase() ?? "?";

function Suggestion({ channel, s }: { channel: string; s: ResearchView["suggestions"][number] }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-3 transition-colors hover:border-faint" data-testid="suggestion-row">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <a href={`https://www.youtube.com/channel/${s.competitorId}`} target="_blank" rel="noopener noreferrer" className="min-w-0 text-body font-semibold [overflow-wrap:anywhere] hover:underline">{s.title || s.competitorId}</a>
        <span className="shrink-0 rounded-control bg-pill-positive-bg px-1.5 text-small font-semibold tabular-nums text-pill-positive-ink" title="Score">{s.score}</span>
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {tags(s.reason).map((t) => <li key={t} className="rounded-full bg-raised px-2 text-small text-muted">{t}</li>)}
      </ul>
      <div className="mt-auto"><DecideButtons channel={channel} competitor={s.competitorId} title={s.title || s.competitorId} /></div>
    </li>
  );
}

export function ChannelsTab({ channel, v }: { channel: { id: string; channelId: string; title: string } | null; v: ResearchView }) {
  if (!channel) return <p className="m-0 text-body text-muted">Connect and confirm a YouTube channel in Settings, Channels to learn from other channels.</p>;
  return (
    // Keyed by channel, so results and messages of one channel are not left on screen for another.
    <div key={channel.id} className="grid min-w-0 gap-layout xl:grid-cols-2 xl:items-start">
      <section aria-labelledby="learn-h" className={`${card} xl:col-span-2`}>
        <h2 id="learn-h" className="text-title font-semibold">{channel.title}</h2>
        <p className="m-0 text-body text-muted">Studies breakout videos on watched channels (public metrics retained {RETENTION_DAYS} days).</p>
        <FindButtons row={channel.id} />
      </section>

      <section aria-labelledby="watch-h" className={`${card} xl:col-span-2`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="watch-h" className="text-title font-semibold">Watching <span className="text-body font-normal text-muted">· {v.watching.length}</span></h2>
          {v.watching[0] ? <span className="text-small text-muted">Refreshed {v.watching[0].refreshedAtIst} IST</span> : null}
        </div>
        <AddChannelForm row={channel.id} />
        {v.watching.length === 0 ? (
          <p className="text-body text-muted">You are not watching any channel yet.</p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-1 p-0">
            {v.watching.map((w) => (
              <li key={w.competitorId} className="group grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 rounded-control px-2 py-1.5 transition-colors hover:bg-raised" data-testid="watch-row">
                <span aria-hidden className="grid size-8 place-items-center rounded-full bg-pill-warning-bg text-small font-semibold text-pill-warning-ink">{initial(w.title || w.competitorId)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-body font-medium">{w.title || w.competitorId}</span>
                  <span className="block text-small text-muted">{w.videos} videos</span>
                </span>
                <RemoveWatch row={channel.id} competitor={w.competitorId} title={w.title || w.competitorId} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sug-h" className={`${card} xl:col-span-2`}>
        <h2 id="sug-h" className="text-title font-semibold">Suggested channels <span className="text-body font-normal text-muted">· {v.suggestions.length}</span></h2>
        {v.suggestions.length === 0 ? (
          <p className="text-body text-muted">No suggestions yet. Press Find competitors.</p>
        ) : (
          <>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3 p-0">
              {v.suggestions.slice(0, SHOWN).map((s) => <Suggestion key={s.competitorId} channel={channel.channelId} s={s} />)}
            </ul>
            {v.suggestions.length > SHOWN ? (
              <details className="group">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-control border border-control px-4 text-body font-medium transition-colors hover:border-faint hover:bg-raised sm:min-h-9 [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">Show {v.suggestions.length - SHOWN} more</span><span className="hidden group-open:inline">Show fewer</span>
                </summary>
                <ul className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3 p-0">
                  {v.suggestions.slice(SHOWN).map((s) => <Suggestion key={s.competitorId} channel={channel.channelId} s={s} />)}
                </ul>
              </details>
            ) : null}
          </>
        )}
      </section>

      <section aria-labelledby="out-h" className={`${card} xl:col-span-2`}>
        <h2 id="out-h" className="text-title font-semibold">Breakout videos</h2>
        <p className="text-small text-muted">Videos from watched channels with at least 3 times that channel&apos;s median views, published in the last 14 days.</p>
        {v.outliers.length === 0 ? (
          <p className="text-body text-muted">None right now. Watch a few channels, then press Refresh watched videos.</p>
        ) : (
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-body">
              <thead>
                <tr className="border-b border-rule text-small text-muted">
                  <th className="py-2 pr-4 font-medium">Video</th>
                  <th className="py-2 pr-4 font-medium">Channel</th>
                  <th className="py-2 pr-4 text-right font-medium">Views</th>
                  <th className="py-2 pr-4 text-right font-medium">Times median</th>
                  <th className="py-2 text-right font-medium">Age</th>
                </tr>
              </thead>
              <tbody>
                {v.outliers.map((o) => (
                  <tr key={o.videoId} data-testid="outlier-row" className="border-b border-rule last:border-0">
                    <td className="max-w-xs py-2 pr-4 break-words"><a href={`https://youtu.be/${o.videoId}`} target="_blank" rel="noopener noreferrer" className="underline">{o.title || o.videoId}</a></td>
                    <td className="py-2 pr-4">{o.channel}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{n(o.views)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{o.xMedian}x</td>
                    <td className="py-2 text-right tabular-nums">{o.ageDays} day{o.ageDays === 1 ? "" : "s"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {v.pairs[0] ? (
        <section aria-labelledby="open-h" className={`${card} xl:col-span-2`}>
          <h2 id="open-h" className="text-title font-semibold">Compare two openings <span className="text-body font-normal text-muted">· {v.noted} noted</span></h2>
          <p className="m-0 max-w-prose text-body text-muted">Two Shorts from {v.pairs[0].channel}: one did very well, one did not. Watch the first 3 seconds of each and write what you see. Suggest hooks learns from your newest notes.</p>
          <OpeningPairForm row={channel.id} pair={v.pairs[0]} />
        </section>
      ) : null}

      <section aria-labelledby="win-h" className={`${card} xl:col-span-2`}>
        <h2 id="win-h" className="text-title font-semibold">Check a niche and find winners</h2>
        <p className="m-0 max-w-prose text-body text-muted">Is a topic open to small channels, and which Shorts on it did far better than usual for their own channel. Study the pattern; do not copy the video.</p>
        <FindWinners row={channel.id} />
      </section>
    </div>
  );
}
