import type pg from "pg";
import { recordAudit } from "@/server/db/audit";

const REFUSALS = {
  not_found: "That video could not be found.",
  published: "Published videos can't be deleted.",
  busy: "This video is still working or uploading. Cancel it or wait, then delete it.",
} as const;

/** Deletes a video that was never published; the guards live in delete_video() (migration 0140). */
export async function deleteVideo(db: pg.Pool, sessionId: string, videoId: string): Promise<{ ok: boolean; message: string }> {
  const { rows } = await db.query<{ r: "deleted" | keyof typeof REFUSALS }>("select delete_video($1) as r", [videoId]);
  const r = rows[0]!.r;
  if (r !== "deleted") return { ok: false, message: REFUSALS[r] };
  await recordAudit(db, "video.deleted", { videoId, sessionId });
  return { ok: true, message: "Video deleted." };
}
