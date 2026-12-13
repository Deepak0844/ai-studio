"use server";

import { refresh } from "next/cache";
import { assertActionOrigin } from "@/lib/auth/action-origin";
import { requireOwner } from "@/lib/auth/require-owner";
import { pullAnalytics, pullMessage } from "@/server/db/analytics";
import { igPullMessage, pullInstagramAnalytics } from "@/server/db/instagram-analytics";
import { loadKeyring } from "@/server/db/master-key";
import { getPool } from "@/server/db/pool";
import { defaultGoogleHttp } from "@/server/db/youtube-channels";
import { createInstagramClient } from "@/server/providers/instagram/client";
import { createFakeInstagram } from "@/server/providers/instagram/fake";

export interface PullState {
  ok?: boolean;
  message?: string;
}

// Owner session only. Reads from YouTube and Instagram and writes snapshots; it never uploads, posts or changes anything there.
export async function pullAnalyticsAction(): Promise<PullState> {
  const owner = await requireOwner();
  const origin = await assertActionOrigin();
  if (origin) return { ok: false, message: origin };
  try {
    const r = await pullAnalytics(getPool(), loadKeyring, defaultGoogleHttp, { kind: "session", sessionId: owner.sessionId });
    const client = process.env.ENGINE_DRY_RUN === "1" ? createFakeInstagram() : createInstagramClient();
    // Its own catch: the YouTube numbers are already saved.
    const ig = await pullInstagramAnalytics(getPool(), loadKeyring, client, { kind: "session", sessionId: owner.sessionId }).catch(() => null);
    refresh();
    const ok = r.failed === 0 && !r.quotaStopped && ig !== null && ig.failed === 0 && ig.skipped.length === 0;
    return { ok, message: [pullMessage(r), ig ? igPullMessage(ig) : "The Instagram pull could not finish."].filter(Boolean).join(" ") };
  } catch {
    return { ok: false, message: "The pull could not finish. Nothing was changed on YouTube. Try again." };
  }
}
