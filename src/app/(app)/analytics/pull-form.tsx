"use client";

import { useActionState } from "react";
import { Button } from "@/ui/primitives/button";
import { pullAnalyticsAction, type PullState } from "./actions";

export function PullForm() {
  const [state, run, pending] = useActionState<PullState, FormData>(() => pullAnalyticsAction(), {});
  return (
    <form action={run} className="flex min-w-0 flex-col items-start gap-2 sm:max-w-lg sm:items-end sm:text-right">
      <Button type="submit" loading={pending}>
        Run now
      </Button>
      {state.message ? (
        <p role={state.ok ? "status" : "alert"} className={`m-0 text-small ${state.ok ? "text-pill-positive-ink" : "text-pill-negative-ink"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
