/** What the finished film step says the owner should check before publishing; nothing when there is nothing to check. */
export function FilmWarnings({ warnings }: { warnings: readonly string[] }) {
  if (!warnings.length) return null;
  return (
    <section role="note" aria-label="Check before publishing" data-testid="film-warnings" className="flex min-w-0 flex-col gap-1 rounded-card bg-pill-warning-bg p-3 text-pill-warning-ink">
      <p className="m-0 text-body font-medium">Check before publishing</p>
      <ul className="m-0 pl-5 text-small [overflow-wrap:anywhere]">
        {warnings.map((w, i) => <li key={i}>{w}</li>)}
      </ul>
    </section>
  );
}
