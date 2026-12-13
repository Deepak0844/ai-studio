"use server";

import { refresh } from "next/cache";
import { assertActionOrigin } from "@/lib/auth/action-origin";
import { requireOwner } from "@/lib/auth/require-owner";
import { getPool } from "@/server/db/pool";
import { deleteVideo } from "@/server/db/video-delete";

export type DeleteState = { ok?: boolean; message?: string };

export async function deleteVideoAction(_prev: DeleteState, form: FormData): Promise<DeleteState> {
  const owner = await requireOwner();
  const origin = await assertActionOrigin();
  if (origin) return { ok: false, message: origin };
  const id = String(form.get("videoId") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "That video could not be found." };
  const r = await deleteVideo(getPool(), owner.sessionId, id);
  if (r.ok) refresh();
  return r;
}
