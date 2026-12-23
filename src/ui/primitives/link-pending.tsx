"use client";

import { useLinkStatus } from "next/link";
import { Spinner } from "./spinner";

// Feedback while a clicked <Link> waits for its page. Each must sit inside the <Link>. None of them changes the layout.

/** In a button-looking link: covers the label with a spinner on the button's own background. */
export function LinkBusy() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="absolute inset-0 grid place-items-center rounded-[inherit] bg-inherit"><Spinner /></span> : null;
}

/** Swaps an icon (a step number, a tick) for a spinner. */
export function LinkPendingIcon({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={12} /> : <>{children}</>;
}

/** Under a text tab: a pulsing line along its bottom edge. The tab needs `relative`. */
export function LinkUnderline() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`pointer-events-none absolute inset-x-0 -bottom-px h-0.5 bg-text/50 transition-opacity motion-safe:animate-pulse ${pending ? "opacity-100" : "opacity-0"}`} />;
}

/** At the right end of a menu link: a small spinner. The link needs `relative`. */
export function LinkSpinnerEnd() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="absolute inset-y-0 right-2 grid place-items-center bg-inherit text-muted"><Spinner size={12} /></span> : null;
}
