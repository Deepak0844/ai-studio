import { cn } from "../lib/cn";

const TONE = { ok: "text-pill-positive-ink", error: "text-pill-negative-ink", muted: "text-muted" } as const;

/**
 * A form's result message with its own line kept free, so a message appearing never pushes the page down.
 * The empty line is still a polite live region; the message fades in. Errors are announced as alerts.
 */
export function StatusLine({ tone = "muted", testid, className, children }: { tone?: keyof typeof TONE; testid?: string; className?: string; children?: React.ReactNode }) {
  return (
    <div aria-live="polite" className={cn("min-h-5 text-small", className)}>
      {children ? (
        <p role={tone === "error" ? "alert" : "status"} data-testid={testid} className={cn("ui-fade m-0 [overflow-wrap:anywhere]", TONE[tone])}>{children}</p>
      ) : null}
    </div>
  );
}

/** Picks the tone and text from the usual `{ error?, ok? }` action state. */
export function FormStatus({ state, ok = "Saved.", className }: { state: { error?: string; ok?: boolean }; ok?: string; className?: string }) {
  return state.error ? <StatusLine tone="error" className={className}>{state.error}</StatusLine> : <StatusLine tone="ok" className={className}>{state.ok ? ok : null}</StatusLine>;
}
