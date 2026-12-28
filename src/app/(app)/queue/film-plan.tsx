import type { GateContent } from "@/server/db/queue-data";
import type { FlatBoard } from "@/server/mango/flat-board";
import { blueprintNotes, isNewBoard, shotSummary } from "@/server/mango/storyboard";
import { Pill } from "@/ui/primitives/pill";

// A film's plan on its approval card: facts, treatment, spoken lines. Every word here was written by the AI after reading
// web pages, so it is shown as plain text; only http and https addresses become links.

type Plan = Extract<GateContent, { kind: "film_plan" }>;
const LABEL = { sourced: "Sourced", calculated: "Calculated", typical: "Typical" } as const;
/** What the app found when it opened the fact's pages. */
const PROOF = { confirmed: ["On the page", "positive"], differs: ["Page says otherwise", "negative"], not_found: ["Not found on the page", "warning"], unreadable: ["Page could not be read", "warning"], unchecked: ["Not checked", "warning"] } as const;

/** Whether the film's data flatters the fast way is for the owner to judge: its counts stand beside the average. */
const countsLine = (a: NonNullable<Plan["algo"]>): string =>
  a.race ? `This film: ${a.plain} against ${a.fast} ${a.unit}. Average over ${a.n} other tries: ${a.plainAvg} against ${a.fastAvg}.` : `This film: ${a.fast} ${a.unit}. Average over ${a.n} other tries: ${a.fastAvg}.`;

export const filmAsk = (c: Plan): string =>
  `Approving ${c.pictures ? "voices exactly these lines and draws the test pictures. You see those before the film is made." : "makes the film from this plan, speaking exactly these lines."} It uses your Claude subscription. Claude stops at about ₹${c.limitInr}; the last reply can go over. A paid voice is counted separately. ₹${c.usedInr} used so far.`;

export function SkippedFacts({ skipped }: { skipped: string[] }) {
  return (
    <div role="note" data-testid="film-skipped" className="flex min-w-0 flex-col gap-2 rounded-card bg-pill-warning-bg p-4 text-pill-warning-ink">
      <p className="m-0 text-body">These fact lines could not be read; they will not be on the facts screen.</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-small">
        {skipped.map((line, i) => <li key={i} className="[overflow-wrap:anywhere]">{line}</li>)}
      </ul>
    </div>
  );
}

/** What the storyboard check had changed, and the claims it put right. */
function BoardChanges({ c }: { c: Pick<Plan, "factFixes" | "boardOpen"> }) {
  return (
    <>
      {c.boardOpen?.length ? (
        <section aria-label="Changed after the storyboard check" data-testid="film-board-open" className="flex min-w-0 flex-col gap-2 rounded-card bg-pill-warning-bg p-4 text-pill-warning-ink">
          <h4 className="m-0 text-small font-medium">Found by the storyboard check and changed: please look at these ({c.boardOpen.length})</h4>
          <ul className="m-0 pl-5 text-small [overflow-wrap:anywhere]">
            {c.boardOpen.map((f, i) => <li key={i}>{f.line}: {f.wrong}{f.show ? ` → ${f.show}` : ""}</li>)}
          </ul>
        </section>
      ) : null}
      {c.factFixes?.length ? (
        <section aria-label="Fixed after the fact check" data-testid="film-fact-fixes" className="flex min-w-0 flex-col gap-2">
          <h4 className="m-0 text-small font-medium text-muted">Fixed after the fact check</h4>
          <ul className="m-0 pl-5 text-small [overflow-wrap:anywhere]">
            {c.factFixes.map((f, i) => <li key={i}>{f.wrong} → {f.show}</li>)}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** A 2D film's storyboard: who and what comes back, then each shot with every line said in it. */
function FlatBoardView({ c, board, lang }: { c: Pick<Plan, "lines" | "factFixes" | "boardOpen">; board: FlatBoard; lang: string }) {
  const lineText = new Map(c.lines.map((l) => [l.id, l.text]));
  return (
    <div data-testid="film-storyboard" className="flex min-w-0 flex-col gap-4">
      {board.cast.length ? (
        <section aria-label="Cast" className="flex min-w-0 flex-col gap-2">
          <h4 className="m-0 text-small font-medium text-muted">Comes back in more than one shot ({board.cast.length})</h4>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {board.cast.map((m, i) => (
              <li key={i} className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3 text-small [overflow-wrap:anywhere]">
                <span className="font-medium">{m.name}</span>
                <span className="text-muted">{m.what}{m.colors ? ` · ${m.colors}` : ""}</span>
                {m.keeps ? <span className="text-muted">Always the same: {m.keeps}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {board.faults?.length ? (
        <section aria-label="Left out of the storyboard" className="flex min-w-0 flex-col gap-2 rounded-card bg-pill-warning-bg p-4 text-pill-warning-ink">
          <h4 className="m-0 text-small font-medium">Could not be read and left out ({board.faults.length})</h4>
          <ul className="m-0 pl-5 text-small [overflow-wrap:anywhere]">{board.faults.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </section>
      ) : null}
      <BoardChanges c={c} />
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {board.shots.map((s) => (
          <li key={s.id} className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3">
            <span className="flex flex-wrap items-center gap-2 text-small font-medium tabular-nums">{s.id}{s.kind ? <Pill tone="neutral">{s.kind}</Pill> : null}</span>
            {s.lines.map((l) => (lineText.get(l) ? <p key={l} lang={lang} className="m-0 text-body [overflow-wrap:anywhere]">{lineText.get(l)}</p> : null))}
            <p className="m-0 text-small text-muted [overflow-wrap:anywhere]">{s.shows}</p>
            <details className="min-w-0 text-small">
              <summary className="cursor-pointer text-muted">Details</summary>
              <dl className="m-0 mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
                {([
                  ["Learns", s.learns], ["Where", s.where], ["Framing", s.framing], ["Cast", s.cast.join(", ")],
                  ["Start", s.start], ["Action", s.action], ["End", s.end], ["Why", s.why],
                  ["On the word", s.word], ["Feeling", s.feeling], ["Time jump", s.jump],
                  ["Text", [s.headline, ...s.labels].filter(Boolean).join(" · ")],
                ] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="font-medium">{k}</dt><dd className="m-0 text-muted">{v}</dd></div>)}
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StoryboardView({ c, lang }: { c: Pick<Plan, "storyboard" | "lines" | "factFixes" | "boardOpen">; lang: string }) {
  const board = c.storyboard;
  if (!board) return <p className="m-0 text-body text-muted">No storyboard yet.</p>;
  if ("form" in board) return <FlatBoardView c={c} board={board} lang={lang} />;
  const lineText = new Map(c.lines.map((l) => [l.id, l.text]));
  // Part spots are shown on each part instead; only the state gaps are listed here.
  const notes = blueprintNotes(board).filter((n) => !n.includes("(at)"));
  return (
    <div data-testid="film-storyboard" className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-1 rounded-card bg-raised p-4 text-small">
        <p className="m-0 [overflow-wrap:anywhere]"><span className="font-medium">World:</span> {board.world.places}</p>
        <p className="m-0 text-muted [overflow-wrap:anywhere]"><span className="font-medium text-ink">Start → End:</span> {board.world.start} → {board.world.end}</p>
      </div>
      {board.objects.length > 0 ? (
        <section aria-label="Hero objects" className="flex min-w-0 flex-col gap-2">
          <h4 className="m-0 text-small font-medium text-muted">Hero objects ({board.objects.length})</h4>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {board.objects.map((o) => (
              <li key={o.name} className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3 text-small">
                <span className="font-medium">{o.name}</span>
                <span className="text-muted [overflow-wrap:anywhere]">{o.what}</span>
                <span className="text-faint [overflow-wrap:anywhere]">Parts: {o.parts.map((p) => p.name).join(", ")}{o.moves.length > 0 ? ` · Moves: ${o.moves.map((m) => m.name).join(", ")}` : ""}</span>
                {o.unsure?.length ? <span className="text-pill-warning-ink [overflow-wrap:anywhere]">Guessed: {o.unsure.join("; ")}</span> : null}
                <details className="min-w-0">
                  <summary className="cursor-pointer text-muted">Blueprint</summary>
                  <ul className="m-0 mt-1 pl-5 [overflow-wrap:anywhere]">
                    {o.parts.map((p) => <li key={p.name}><span className="font-medium">{p.name}</span>: {p.shape}{p.material ? `, ${p.material}` : ""} · on {p.on}{p.at ? ` (${p.at})` : p.on !== "ground" ? " (spot not given)" : ""}</li>)}
                    {o.moves.map((m) => <li key={`move-${m.name}`}><span className="font-medium">Move {m.name}</span>: {m.how} {m.part}{m.runs ? ", keeps running (state is its speed)" : ""}{m.follows ? `, driven by ${m.follows}` : ""}{m.direction ? `, ${m.direction}` : ""}{m.what ? ` (${m.what})` : ""}</li>)}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {board.place ? (
        <section aria-label="New place" data-testid="film-new-place-plan" className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3 text-small">
          <span className="font-medium">{`New place: ${board.place.name}`}</span>
          <span className="text-muted [overflow-wrap:anywhere]">{board.place.about}</span>
          <span className="[overflow-wrap:anywhere]">{`Holds the subject: ${board.place.mounts.join(", ")}`}</span>
          {board.place.covers.length ? <span className="[overflow-wrap:anywhere]">{`Opens for a view: ${board.place.covers.join(", ")}`}</span> : null}
          {board.place.context.length ? <span className="[overflow-wrap:anywhere]">{`Round it: ${board.place.context.join(", ")}`}</span> : null}
          {board.place.anchors.length ? <span className="text-faint [overflow-wrap:anywhere]">{`Points: ${board.place.anchors.join(", ")}`}</span> : null}
        </section>
      ) : null}
      {board.processes?.length ? (
        <section aria-label="Processes" className="flex min-w-0 flex-col gap-2">
          <h4 className="m-0 text-small font-medium text-muted">Processes ({board.processes.length})</h4>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {board.processes.map((p) => (
              <li key={p.name} className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3 text-small">
                <span className="[overflow-wrap:anywhere]">{`${p.name}: ${p.what}, through ${p.through.join(" → ")}${p.driver ? `, driven by ${p.driver}` : ""}${p.direction ? ` (${p.direction})` : ""}`}</span>
                {p.unsure?.length ? <span className="text-pill-warning-ink [overflow-wrap:anywhere]">Guessed: {p.unsure.join("; ")}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {notes.length ? (
        <section aria-label="Left for the drawing to guess" data-testid="film-blueprint-notes" className="flex min-w-0 flex-col gap-2 rounded-card bg-pill-warning-bg p-4 text-pill-warning-ink">
          <h4 className="m-0 text-small font-medium">Left for the drawing to guess ({notes.length})</h4>
          <ul className="m-0 pl-5 text-small [overflow-wrap:anywhere]">
            {notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </section>
      ) : null}
      <BoardChanges c={c} />
      {board.topic ? <p className="m-0 text-small [overflow-wrap:anywhere]">Topic: {board.topic}</p> : null}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {board.shots.map((s) => isNewBoard(board) ? (
          <li key={s.id} className="flex min-w-0 flex-col gap-1 rounded-card border border-border p-3">
            <span className="text-small font-medium tabular-nums">{s.id}</span>
            {lineText.get(s.line) ? <p lang={lang} className="m-0 text-body [overflow-wrap:anywhere]">{lineText.get(s.line)}</p> : null}
            <p className="m-0 text-small text-muted [overflow-wrap:anywhere]">{shotSummary(s)}</p>
            <details className="min-w-0 text-small">
              <summary className="cursor-pointer text-muted">Details</summary>
              <dl className="m-0 mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
                {([
                  ["Learns", s.learns],
                  ["Camera", [s.framing, ...s.moves.filter((m) => m !== "none")].filter(Boolean).join(", ")],
                  ["Parts", s.parts.join(", ")],
                  ["Start", s.startState], ["Action", s.action], ["End", s.endState], ["Causes", s.causes],
                  ["State", Object.entries(s.state ?? {}).flatMap(([o, moves]) => Object.entries(moves).map(([m, [a, b]]) => `${o} ${m} ${a} → ${b}`)).join("; ")],
                  ["Flows", Object.entries(s.flows ?? {}).map(([k, [a, b]]) => `${k} ${a} → ${b}`).join("; ")],
                  ["Time jump", s.jump],
                  ["Text", [s.headline, ...s.labels].filter(Boolean).join(" · ")],
                ] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="font-medium">{k}</dt><dd className="m-0 text-muted">{v}</dd></div>)}
              </dl>
            </details>
          </li>
        ) : (
          <li key={s.id} className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border p-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="text-small font-medium tabular-nums">{s.id} · {s.line}</span>
              <div className="flex flex-wrap gap-1.5">
                <Pill tone="neutral">{s.type}</Pill>
                {s.effect && s.effect !== "none" ? <Pill tone="warning">{s.effect}</Pill> : null}
              </div>
            </div>
            {lineText.get(s.line) ? <p lang={lang} className="m-0 text-body font-medium [overflow-wrap:anywhere]">{lineText.get(s.line)}</p> : null}
            <p className="m-0 text-small text-muted [overflow-wrap:anywhere]"><span className="font-medium text-ink">Shows:</span> {s.shows}</p>
            {s.startState || s.action || s.endState ? (
              <p className="m-0 rounded-control bg-raised px-3 py-2 text-small [overflow-wrap:anywhere]">
                {s.startState ? <><span className="font-medium">Start:</span> {s.startState} </> : null}
                {s.action ? <><span className="font-medium">→ Action:</span> {s.action} </> : null}
                {s.endState ? <><span className="font-medium">→ End:</span> {s.endState}</> : null}
              </p>
            ) : null}
            <p className="m-0 text-small text-muted [overflow-wrap:anywhere]"><span className="font-medium text-ink">Place:</span> {s.place} · <span className="font-medium text-ink">Learns (muted):</span> {s.learns}</p>
            <p className="m-0 text-small text-faint [overflow-wrap:anywhere]">
              {s.parts.length > 0 ? `Parts: ${s.parts.join(", ")} · ` : ""}
              {s.headline ? `Headline: “${s.headline}” · ` : ""}
              {s.labels.length > 0 ? `Labels: ${s.labels.join(", ")}` : "No labels"}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** `part` shows one of the sections, for a page with its own switch (and its own skipped-lines warning). */
export function FilmPlan({ c, lang, part }: { c: Pick<Plan, "lines" | "facts" | "skipped" | "treatment" | "storyboard" | "factFixes" | "boardOpen" | "algo" | "alike" | "factProof">; lang: string; part?: "lines" | "facts" | "plan" | "storyboard" }) {
  const treatment = (className: string) => <pre tabIndex={0} aria-label="Treatment text" data-testid="film-treatment" className={`m-0 whitespace-pre-wrap font-sans text-body [overflow-wrap:anywhere] ${className}`}>{c.treatment}</pre>;
  if (part === "plan") return treatment("");
  if (part === "storyboard") return <StoryboardView c={c} lang={lang} />;
  return (
    <div data-testid={part === "facts" ? "film-facts" : "film-plan"} className="flex min-w-0 flex-col gap-5">
      {part === "facts" ? null : <section aria-label="Spoken lines" className="flex min-w-0 flex-col gap-2">
        {part ? null : <h3 className="m-0 text-section font-medium">Spoken lines ({c.lines.length})</h3>}
        {c.alike ? <p role="note" data-testid="film-alike" className="m-0 max-w-[68ch] rounded-card bg-pill-warning-bg p-3 text-body text-pill-warning-ink [overflow-wrap:anywhere]">This script is told much like your film &ldquo;{c.alike.topic}&rdquo;: {c.alike.pct}% of the lines open the same way, in the same order. You can send it back and ask for another telling.</p> : null}
        <ol data-testid="film-lines" className="m-0 flex list-none flex-col gap-2 p-0">
          {c.lines.map((l, i) => (
            <li key={l.id || i} className="flex min-w-0 gap-3 rounded-card bg-raised p-3">
              <span aria-hidden className="text-small text-faint tabular-nums">{i + 1}</span>
              <span className="flex min-w-0 flex-col gap-1">
                {l.headline ? <span className="max-w-[68ch] text-small text-muted [overflow-wrap:anywhere]">On the first frame: <span lang={lang}>{l.headline}</span></span> : null}
                <span lang={lang} className="max-w-[68ch] text-body [overflow-wrap:anywhere]">{l.text}</span>
                {l.say !== undefined && l.say !== l.text ? <span className="max-w-[68ch] text-small text-muted [overflow-wrap:anywhere]">Spoken as: <span lang={lang}>{l.say}</span></span> : null}
              </span>
            </li>
          ))}
        </ol>
        {c.algo ? <p data-testid="film-algo-counts" className="m-0 max-w-[68ch] text-small text-muted tabular-nums">{countsLine(c.algo)}</p> : null}
      </section>}

      {part === "lines" ? null : <section aria-label="Facts" className="flex min-w-0 flex-col gap-2">
        {part ? null : <h3 className="m-0 text-section font-medium">Facts ({c.facts.length})</h3>}
        <p className="m-0 max-w-[68ch] text-small text-muted">The notes are the film&rsquo;s own words, not quotes from the pages. Before publishing, you check the links on the video&rsquo;s Checks tab.</p>
        {c.factProof ? <p data-testid="fact-proof" className="m-0 text-body">The app opened the source pages: {c.factProof.filter((p) => p.status === "confirmed").length} of {c.factProof.length} sourced facts were found there. A page saying it does not make it true.</p> : null}
        {c.facts.length === 0 ? <p className="m-0 text-body text-muted">This plan lists no facts.</p> : (
          // A list, not a table: on a phone every fact's links and note must be readable without sideways scrolling.
          <ul aria-label="The film’s facts and where they come from" className="m-0 flex list-none flex-col p-0">
            {c.facts.map((f, i) => {
              const proof = f.label === "sourced" ? c.factProof?.find((p) => p.claim === f.claim) : undefined;
              return (
              <li key={i} className="flex min-w-0 flex-col gap-1 border-b border-rule py-3 first:border-t">
                <span className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 text-body [overflow-wrap:anywhere]">{f.claim}</span>
                  <span className="flex flex-wrap gap-2">
                    <Pill tone={f.label === "typical" ? "warning" : "neutral"}>{LABEL[f.label]}</Pill>
                    {proof ? <Pill tone={PROOF[proof.status][1]}>{PROOF[proof.status][0]}</Pill> : null}
                  </span>
                </span>
                {proof?.quote ? <span className="text-small [overflow-wrap:anywhere]">The page says: &ldquo;{proof.quote}&rdquo;</span> : null}
                {f.links.length > 0 ? (
                  <span className="flex min-w-0 flex-col gap-1 text-small">
                    {f.links.map((href) => <a key={href} href={href} target="_blank" rel="noreferrer" className="underline [overflow-wrap:anywhere]">{href}</a>)}
                  </span>
                ) : <span className="text-small text-muted [overflow-wrap:anywhere]">Link: {f.linkText || "none"}</span>}
                {f.note ? <span className="text-small text-muted [overflow-wrap:anywhere]">Film&rsquo;s note: {f.note}</span> : null}
              </li>
              );
            })}
          </ul>
        )}
        {!part && c.skipped.length > 0 ? <SkippedFacts skipped={c.skipped} /> : null}
      </section>}

      {!part && c.storyboard ? (
        <details open className="min-w-0 rounded-card border border-border">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-body font-medium">Storyboard ({c.storyboard.shots.length} shots)</summary>
          <div className="max-h-[60vh] overflow-auto border-t border-border p-4">
            <StoryboardView c={c} lang={lang} />
          </div>
        </details>
      ) : null}

      {part ? null : (
        <details className="min-w-0 rounded-card border border-border">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-body font-medium">Treatment (the director&rsquo;s plan)</summary>
          {treatment("max-h-[60vh] overflow-auto border-t border-border p-4")}
        </details>
      )}
    </div>
  );
}
