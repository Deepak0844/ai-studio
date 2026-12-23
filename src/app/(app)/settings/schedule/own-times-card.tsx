import { blockTime, KNOWN_AT, testProgress } from "@/server/core/post-checks";
import type { OwnTimes } from "@/server/db/post-checks";

const PLATFORM = { youtube: "YouTube", instagram: "Instagram" } as const;
const cell = "px-2 py-1.5 text-left";

/** Posting times from the owner's own posts: views exactly 24 h and 48 h after each post, per channel and account. */
export function OwnTimesCard({ items }: { items: OwnTimes[] }) {
  return (
    <section aria-labelledby="own-times-h" data-testid="own-times" className="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface p-pad xl:col-span-2">
      <h2 id="own-times-h" className="m-0 text-title font-semibold">Your posting times</h2>
      <p className="m-0 text-small text-muted">
        Each post&apos;s views are read 24 and 48 hours after it goes live. A post is compared with your posts nearest to it in time
        (× your usual). A time is known after {KNOWN_AT} posts. Until then, every other suggestion is a test of an untried time.
      </p>
      {items.length === 0 ? <p className="m-0 text-body text-muted">Connect a YouTube channel or an Instagram account to start.</p> : null}
      {items.map((o) => (
        <div key={`${o.platform}-${o.targetId}`} className="flex min-w-0 flex-col gap-2">
          <h3 className="m-0 text-body font-semibold">{o.name} · {PLATFORM[o.platform]}</h3>
          <p className="m-0 text-small text-muted">{testProgress(o.blocks)}</p>
          {o.blocks.length === 0 ? (
            <p className="m-0 text-small text-muted">No checked posts yet. The first numbers come 24 hours after your next post.</p>
          ) : (
            <div className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-[28rem] border-collapse text-small">
                <thead className="text-muted">
                  <tr>
                    <th className={cell}>Time (IST)</th><th className={cell}>Status</th><th className={cell}>Posts</th>
                    <th className={cell}>Views at 24 h</th><th className={cell}>Views at 48 h</th><th className={cell}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {o.blocks.map((b) => (
                    <tr key={b.hour} className="border-t border-rule">
                      <td className={cell}>{blockTime(b.hour)}</td>
                      <td className={cell}>{b.status === "known" ? "Known" : `Early ${b.count} of ${KNOWN_AT}`}</td>
                      <td className={cell}>{b.count}</td>
                      <td className={cell}>{b.views24}</td>
                      <td className={cell}>{b.views48 ?? "–"}</td>
                      <td className={cell}>{b.median}×</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
