import { z } from "zod";
import { requireOwnerApi } from "@/lib/auth/require-owner";
import { loadFilmLive } from "@/server/db/film-live";
import { getPool } from "@/server/db/pool";

// Polled every two seconds by an open video page while its film is being made.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwnerApi(request, { keepAlive: false }); // a poll is not the owner being there
  if (owner instanceof Response) return owner;
  const headers = { "cache-control": "no-store" };
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return Response.json({ error: "not_found" }, { status: 404, headers });
  return Response.json({ live: await loadFilmLive(getPool(), id.data) }, { headers });
}
