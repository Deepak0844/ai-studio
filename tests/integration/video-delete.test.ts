import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseLibraryQuery } from "@/server/core/videos-view";
import { deleteVideo } from "@/server/db/video-delete";
import { listVideos } from "@/server/db/videos-list";
import { createVideoRow } from "@/server/db/videos";
import { withTestDb, type TestDb } from "../support/db";

let db: TestDb;
beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
});

const SESSION = "0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e99";
const mk = () => createVideoRow(db.pool, { format: "short", kind: "mango", language: "en", topic: "t" });
const rows = async () => (await listVideos(db.pool, parseLibraryQuery({}))).rows;
const stage = (videoId: string, status: string) =>
  db.pool.query("insert into stage_runs (id, video_id, name, input_hash, status) values ($1,$2,'script','h',$3)", ["0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e01", videoId, status]);

describe("deleteVideo", () => {
  it("deletes an unpublished video with its runs", async () => {
    const v = await mk();
    await stage(v.id, "succeeded");
    expect((await rows())[0]!.published).toBe(false);
    expect((await deleteVideo(db.pool, SESSION, v.id)).ok).toBe(true);
    expect(await rows()).toEqual([]);
    expect((await deleteVideo(db.pool, SESSION, v.id)).ok).toBe(false);
  });

  it("refuses a published video", async () => {
    const v = await mk();
    await db.pool.query("insert into uploads (id, video_id, status) values ($1,$2,'uploaded')", ["0190f3a2-7c1e-7a55-9d3b-2f6c8a1b4e21", v.id]);
    expect((await rows())[0]!.published).toBe(true);
    expect(await deleteVideo(db.pool, SESSION, v.id)).toEqual({ ok: false, message: "Published videos can't be deleted." });
    expect(await rows()).toHaveLength(1);
  });

  it("refuses a video that is still working", async () => {
    const v = await mk();
    await stage(v.id, "running");
    expect((await deleteVideo(db.pool, SESSION, v.id)).ok).toBe(false);
    expect(await rows()).toHaveLength(1);
  });
});
