"use client";

import { useActionState } from "react";
import { pullAnalyticsAction, type PullState } from "@/app/(app)/analytics/actions";
import { syncCommentsAction } from "@/app/(app)/engagement/actions";
import { Button } from "@/ui/primitives/button";
import { StatusLine } from "@/ui/states/status-line";

// Same owner-only, audit-logged actions as the Analytics and Engagement pages (read from YouTube; nothing is posted or published).
function RunNow({ label, run }: { label: string; run: () => Promise<PullState> }) {
  const [state, act, pending] = useActionState<PullState, FormData>(() => run(), {});
  return (
    <form action={act} className="flex min-w-0 flex-col gap-1">
      <Button type="submit" variant="secondary" loading={pending} className="w-fit">{label}</Button>
      <StatusLine tone={state.ok ? "ok" : "error"}>{state.message}</StatusLine>
    </form>
  );
}

export function RunNowForms() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      <RunNow label="Pull analytics now" run={pullAnalyticsAction} />
      <RunNow label="Sync comments now" run={syncCommentsAction} />
    </div>
  );
}
