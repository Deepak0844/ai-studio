import type { IgAnalyticsView } from "@/server/db/instagram-analytics";
import { Pill } from "@/ui/primitives/pill";
import { Cell, DataHead, DataRow, DataTable, HeadCell } from "@/ui/states/data-table";

const int = new Intl.NumberFormat("en-IN");
const count = (v: number | null) => (v === null ? "—" : int.format(v));
const secs = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)}s`);

export function InstagramAnalytics({ view }: { view: IgAnalyticsView }) {
  if (view.accounts.length === 0 && view.reels.length === 0) return null;
  return (
    <section aria-labelledby="ig-title" data-testid="analytics-instagram" className="flex min-w-0 flex-col gap-3 xl:col-span-2">
      <h2 id="ig-title" className="m-0 text-section font-semibold">Instagram and Facebook Reels</h2>
      {view.accounts.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {view.accounts.map((a) => (
            <li key={a.username} className="text-small tabular-nums text-muted">
              <span className="font-medium text-text">@{a.username}</span> · {count(a.followers)} followers · last 7 days: {count(a.reach)} reach, {count(a.views)} views
            </li>
          ))}
        </ul>
      ) : null}
      {view.reels.length === 0 ? (
        <p className="m-0 rounded-card border border-dashed border-border p-pad text-body text-muted">No posted Reels yet.</p>
      ) : (
        <>
        <DataTable>
          <caption className="sr-only">Posted Reel analytics</caption>
          <DataHead>
            <HeadCell>Reel</HeadCell>
            <HeadCell className="max-sm:hidden">Status</HeadCell>
            <HeadCell className="text-right">Instagram views</HeadCell>
            <HeadCell className="text-right">Facebook views</HeadCell>
            <HeadCell className="text-right max-md:hidden">Reach</HeadCell>
            <HeadCell className="text-right max-sm:hidden">Likes</HeadCell>
            <HeadCell className="text-right max-lg:hidden">Comments</HeadCell>
            <HeadCell className="text-right max-lg:hidden">Shares</HeadCell>
            <HeadCell className="text-right max-lg:hidden">Saves</HeadCell>
            <HeadCell className="text-right">Instagram avg watch</HeadCell>
            <HeadCell className="text-right">Facebook avg watch</HeadCell>
          </DataHead>
          <tbody>
            {view.reels.map((r) => (
              <DataRow key={r.postId} data-testid="instagram-row">
                <Cell className="max-w-0 min-w-40 w-[34%]">
                  {r.permalink ? (
                    <a href={r.permalink} target="_blank" rel="noreferrer" className="block truncate font-medium text-text" title={r.topic}>{r.topic}</a>
                  ) : (
                    <span className="block truncate font-medium text-text" title={r.topic}>{r.topic}</span>
                  )}
                  <span className="block truncate text-small text-muted">@{r.username}</span>
                </Cell>
                <Cell className="max-sm:hidden">
                  {r.error ? <Pill tone="warning" title={r.error}>Pull error</Pill> : r.pulled ? <Pill tone="positive">Synced</Pill> : <Pill tone="neutral">Pending</Pill>}
                </Cell>
                <Cell className="text-right tabular-nums">{count(r.views)}</Cell>
                <Cell className="text-right tabular-nums">{count(r.facebookViews)}</Cell>
                <Cell className="text-right tabular-nums max-md:hidden">{count(r.reach)}</Cell>
                <Cell className="text-right tabular-nums max-sm:hidden">{count(r.likes)}</Cell>
                <Cell className="text-right tabular-nums max-lg:hidden">{count(r.comments)}</Cell>
                <Cell className="text-right tabular-nums max-lg:hidden">{count(r.shares)}</Cell>
                <Cell className="text-right tabular-nums max-lg:hidden">{count(r.saved)}</Cell>
                <Cell className="text-right tabular-nums">{secs(r.avgWatchMs)}</Cell>
                <Cell className="text-right tabular-nums">{secs(r.facebookAvgWatchMs)}</Cell>
              </DataRow>
            ))}
          </tbody>
        </DataTable>
        <p className="m-0 text-small text-muted">Reach, likes, comments, shares and saves are Instagram only. A dash under a Facebook number: the Reel is not shared to Facebook, or the number is not in yet.</p>
        </>
      )}
    </section>
  );
}
