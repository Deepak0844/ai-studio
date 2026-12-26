import type { GateContent } from "@/server/db/queue-data";
import { cn, focusRing } from "@/ui/lib/cn";

// A film's test pictures on their approval card. A picture opens full size in a new tab.

type Look = Extract<GateContent, { kind: "film_look" }>;
type Check = NonNullable<Look["check"]>;

/** What the AI picture check did, said plainly: only "clear" and "found" mean an AI looked. */
const PICTURE: Record<NonNullable<Check["picture"]>, string> = {
  clear: "The AI picture check looked and found nothing wrong.",
  found: "The AI picture check looked once and found what is listed below.",
  skipped: "The AI picture check did not run.",
  failed: "The AI picture check gave no answer, so the pictures were not checked by AI.",
  unseen: "The AI picture check did not finish, so the pictures were not checked by AI.",
};
/** The page's own checks (flows, word timing), one plain line each: "Flows: clear", "Word timing: skipped (test voice)". */
function PageChecks({ checks }: { checks: NonNullable<Check["checks"]> }) {
  return (
    <ul data-testid="film-page-checks" aria-label="The page's own checks" className="m-0 flex list-none flex-col gap-0.5 p-0 text-body text-muted">
      {checks.map((c) => (
        <li key={c.name} className="[overflow-wrap:anywhere]">{`${c.name[0]!.toUpperCase()}${c.name.slice(1)}: ${c.status}${c.why ? ` (${c.why})` : ""}`}</li>
      ))}
    </ul>
  );
}

function CheckStatus({ check }: { check: Check }) {
  if (!check.picture) return check.checked ? null : <p data-testid="film-check" className="m-0 text-body text-muted">The pictures were not checked by the second AI.</p>;
  const measured = check.measured ? `Measured check: ${check.measured === "found" ? "found faults." : "nothing wrong."} ` : "";
  const looked = check.looked ? ` It looked only at ${check.looked.join(", ")}: the other shots still had measured faults.` : "";
  return <p data-testid="film-check-status" className="m-0 text-body text-muted [overflow-wrap:anywhere]">{measured}{PICTURE[check.picture]}{looked}</p>;
}

/** "s02: the label…" lines grouped by shot, in first-seen order; lines without a shot id go in one group with shot "". */
export function groupByShot(lines: readonly string[]): { shot: string; lines: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const line of lines) {
    const m = /^\s*([sn]\d+[a-z]?)\s*:\s*(.*)$/i.exec(line);
    const shot = m ? m[1]!.toLowerCase() : "";
    groups.set(shot, [...(groups.get(shot) ?? []), m ? m[2]! : line]);
  }
  return [...groups].map(([shot, ls]) => ({ shot, lines: ls }));
}

export function FilmLook({ c }: { c: Look }) {
  return (
    <div data-testid="film-look" className="flex min-w-0 flex-col gap-3">
      {c.pictures.length === 0 ? (
        <p className="m-0 text-body text-muted">The pictures cannot be shown right now (the media key is locked or the files have no path). Reload, or check Settings, Keys.</p>
      ) : (
        <ul aria-label="Test pictures" className={cn("m-0 grid list-none gap-3 p-0", c.wide ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
          {c.pictures.map((src, i) => (
            <li key={src} className="min-w-0">
              <a href={src} target="_blank" rel="noreferrer" aria-label={`Open test picture ${i + 1} full size`} className={cn("block overflow-hidden rounded-card border border-border bg-raised", focusRing)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a signed, private media link: not for the image optimiser */}
                <img src={src} alt={`Test picture ${i + 1}`} className={cn("w-full object-cover", c.wide ? "aspect-video" : "aspect-[9/16]")} />
              </a>
              {c.captions[i] ? <p className="m-0 mt-1.5 text-small text-muted [overflow-wrap:anywhere]">{c.captions[i]}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {c.check ? <CheckStatus check={c.check} /> : null}
      {c.check?.checks?.length ? <PageChecks checks={c.check.checks} /> : null}
      {c.check && c.check.open.length > 0 ? (
        <div data-testid="film-check" className="text-body">
          {c.check.unfixed ? (
            <p className="m-0 mb-2 [overflow-wrap:anywhere]">The fix did not finish: {c.check.unfixed} Send the pictures back to have them fixed; if the film reaches its limit, you can allow more.</p>
          ) : null}
          <p className="m-0 font-medium">{c.check.unfixed ? "Found wrong before the fix" : c.check.redrawn?.length ? "Still wrong after one redraw" : "Still wrong in these pictures"} <span className="font-normal text-muted">· {c.check.open.length}</span></p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {groupByShot(c.check.open).map((g) => (
              <li key={g.shot || "other"} className="grid min-w-0 grid-cols-[3.25rem_minmax(0,1fr)] gap-3 rounded-card border border-border px-3 py-2">
                <span className="h-fit w-fit rounded-full bg-pill-negative-bg px-2 text-small font-medium text-pill-negative-ink">{g.shot || "other"}</span>
                <ul className="m-0 list-disc pl-4 text-body text-muted [overflow-wrap:anywhere]">{g.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {c.check?.redrawn?.length ? (
        <div data-testid="film-redrawn" className="flex min-w-0 flex-col gap-1 text-body">
          <p className="m-0 font-medium">Found by the AI picture check and drawn again: please look at these <span className="font-normal text-muted">· {c.check.redrawn.length}</span></p>
          <ul className="m-0 pl-5 text-muted [overflow-wrap:anywhere]">{c.check.redrawn.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      ) : null}
      {c.place ? (
        <div data-testid="film-new-place" className="flex min-w-0 flex-col gap-1 text-body">
          <p className="m-0 [overflow-wrap:anywhere]">New place: {c.place.name}</p>
          {c.place.open.length > 0 ? (
            <div className="rounded-card bg-pill-warning-bg p-3 text-pill-warning-ink">
              <p className="m-0 text-small font-medium">Still wrong after the fix ({c.place.open.length})</p>
              <ul className="m-0 mt-1 pl-5 text-small [overflow-wrap:anywhere]">{c.place.open.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {c.objects.length > 0 ? <p data-testid="film-new-objects" className="m-0 text-body [overflow-wrap:anywhere]">New in this film: {c.objects.join(", ")}</p> : null}
      {c.memory ? <p data-testid="film-memory" className="m-0 max-w-[68ch] text-small text-muted">{c.memory}</p> : null}
      <p className="m-0 text-small text-muted tabular-nums">₹{c.usedInr} of ₹{c.limitInr} used so far (list price; your subscription, nothing is billed).</p>
    </div>
  );
}
