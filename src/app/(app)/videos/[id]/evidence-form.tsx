"use client";

import { useActionState, useState } from "react";
import { ChevronRight, Link2, Calculator } from "lucide-react";
import { Button } from "@/ui/primitives/button";
import { cn, focusRing } from "@/ui/lib/cn";
import { StatusLine } from "@/ui/states/status-line";
import { evidenceAction, type EvidenceState } from "./evidence-actions";

export interface ClaimRow { text: string; kind: "sourced" | "computed"; source_url: string; quote: string; method: string }
const FIELD = "w-full rounded-control border border-control bg-page px-3 py-2 text-body text-text transition-colors hover:border-faint";
const blank = (): ClaimRow => ({ text: "", kind: "sourced", source_url: "", quote: "", method: "" });
const toWire = (r: ClaimRow) => (r.kind === "sourced" ? { text: r.text, kind: "sourced", source_url: r.source_url, quote: r.quote } : { text: r.text, kind: "computed", method: r.method });
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/** Claim editor. Each claim is one short row; clicking it opens just that claim to edit, so eight claims stay one screen tall.
 *  "Save and verify" and "Re-verify" both send all claims to the server, which checks them and HEADs each link. */
export function EvidenceEditor({ videoId, initial, verified }: { videoId: string; initial: ClaimRow[]; verified: boolean }) {
  const [rows, setRows] = useState<ClaimRow[]>(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [state, run, pending] = useActionState<EvidenceState, FormData>(evidenceAction, {});
  const set = (i: number, patch: Partial<ClaimRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const changed = JSON.stringify(rows) !== JSON.stringify(initial);
  return (
    <form action={run} data-testid="evidence-form" className="flex min-w-0 flex-col gap-3">
      <input type="hidden" name="videoId" value={videoId} />
      <input type="hidden" name="claims" value={JSON.stringify(rows.map(toWire))} />
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map((r, i) => {
          const isOpen = open === i;
          const where = r.kind === "sourced" ? (r.source_url ? host(r.source_url) : "No link yet") : (r.method || "No method yet");
          return (
            <li key={i} data-testid="claim-row" className={cn("min-w-0 overflow-hidden rounded-card border transition-colors", isOpen ? "border-faint" : "border-border")}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`Claim ${i + 1}: ${r.text || "empty"}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className={cn("grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-raised", focusRing)}
              >
                {r.kind === "sourced" ? <Link2 size={15} aria-hidden className="text-muted" /> : <Calculator size={15} aria-hidden className="text-muted" />}
                <span className="min-w-0">
                  <span className="block truncate text-body text-text">{r.text || "New claim"}</span>
                  <span className="block truncate text-small text-muted">{where}</span>
                </span>
                <ChevronRight size={16} aria-hidden className={cn("text-muted transition-transform", isOpen && "rotate-90")} />
              </button>
              {isOpen ? (
                <div className="ui-fade grid gap-3 border-t border-border p-3">
                  <label className="flex flex-col gap-1 text-small text-muted">Claim
                    <input aria-label={`Claim ${i + 1} text`} value={r.text} onChange={(e) => set(i, { text: e.target.value })} className={FIELD} />
                  </label>
                  <div role="group" aria-label={`Claim ${i + 1} kind`} className="inline-flex w-fit gap-0.5 rounded-control bg-raised p-0.5">
                    {(["sourced", "computed"] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={r.kind === k} onClick={() => set(i, { kind: k })}
                        className={cn("rounded-[5px] px-3 py-1 text-small font-medium transition-colors", r.kind === k ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text", focusRing)}>
                        {k === "sourced" ? "From a link" : "Worked out"}
                      </button>
                    ))}
                  </div>
                  {r.kind === "sourced" ? (
                    <>
                      <label className="flex flex-col gap-1 text-small text-muted">Link
                        <input aria-label={`Claim ${i + 1} link`} value={r.source_url} onChange={(e) => set(i, { source_url: e.target.value })} className={FIELD} inputMode="url" />
                      </label>
                      <label className="flex flex-col gap-1 text-small text-muted">Quote from the source
                        <input aria-label={`Claim ${i + 1} quote`} value={r.quote} onChange={(e) => set(i, { quote: e.target.value })} className={FIELD} />
                      </label>
                    </>
                  ) : (
                    <label className="flex flex-col gap-1 text-small text-muted">How it was worked out
                      <input aria-label={`Claim ${i + 1} method`} value={r.method} onChange={(e) => set(i, { method: e.target.value })} className={FIELD} />
                    </label>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setOpen(null)}>Done</Button>
                    <Button variant="ghost" size="sm" className="text-pill-negative-ink" onClick={() => { setRows((x) => x.filter((_, j) => j !== i)); setOpen(null); }}>Remove claim {i + 1}</Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => { setRows((x) => [...x, blank()]); setOpen(rows.length); }}>Add claim</Button>
        <Button type="submit" loading={pending}>{verified && !changed ? "Re-verify" : "Save and verify"}</Button>
        <Button type="submit" variant="ghost" name="intent" value="reseed" disabled={pending}>Start again from the script</Button>
        {changed ? <span className="text-small font-medium text-pill-warning-ink">Unsaved changes</span> : null}
      </div>
      <StatusLine tone={state.ok ? "ok" : "error"}>{state.message}</StatusLine>
      <p className="m-0 text-small text-muted">Verify checks each link with a quick, safe request (public web addresses only, 10 links at most, one try each). Only you can do this.</p>
    </form>
  );
}
