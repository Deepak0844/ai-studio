import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateMasterKey, makeKeyring } from "@/server/core/vault-crypto";
import { getR2View, r2Creds, removeR2, saveR2 } from "@/server/db/r2";
import { withTestDb, type TestDb } from "../support/db";

let db: TestDb;
const ring = makeKeyring(generateMasterKey());
const GOOD = { accountId: "a".repeat(32), bucket: "reels", accessKeyId: "b".repeat(32), secretAccessKey: "c".repeat(64) };
const pass = async () => null;
beforeAll(async () => {
  db = await withTestDb();
});
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
});

describe("R2 storage for Reels", () => {
  it("is off until saved", async () => {
    expect(await r2Creds(db.pool, ring)).toBeNull();
    expect(await getR2View(db.pool, ring)).toBeNull();
  });
  it("round-trips through the vault; the page view has no keys", async () => {
    expect(await saveR2(db.pool, ring, GOOD, pass)).toEqual({ ok: true });
    expect(await r2Creds(db.pool, ring)).toEqual(GOOD);
    expect(await getR2View(db.pool, ring)).toEqual({ accountId: GOOD.accountId, bucket: "reels" });
  });
  it("a blank secret keeps the stored one", async () => {
    await saveR2(db.pool, ring, GOOD, pass);
    expect(await saveR2(db.pool, ring, { ...GOOD, bucket: "other", secretAccessKey: "" }, pass)).toEqual({ ok: true });
    expect(await r2Creds(db.pool, ring)).toEqual({ ...GOOD, bucket: "other" });
  });
  it("saves nothing when the fields are wrong, without calling Cloudflare", async () => {
    let called = false;
    const r = await saveR2(db.pool, ring, { ...GOOD, accountId: "x" }, async () => ((called = true), null));
    expect(r).toEqual({ ok: false, fieldErrors: { accountId: expect.any(String) } });
    expect(called).toBe(false);
    expect(await r2Creds(db.pool, ring)).toBeNull();
  });
  it("saves nothing when the connection check fails", async () => {
    expect(await saveR2(db.pool, ring, GOOD, async () => "Could not read")).toEqual({ ok: false, message: "Could not read" });
    expect(await r2Creds(db.pool, ring)).toBeNull();
  });
  it("audit rows never contain a key", async () => {
    await saveR2(db.pool, ring, GOOD, pass);
    const audit = JSON.stringify((await db.ownerPool.query("select * from audit_log")).rows);
    expect(audit).toContain("instagram_r2.saved");
    expect(audit).not.toContain(GOOD.accessKeyId);
    expect(audit).not.toContain(GOOD.secretAccessKey);
  });
  it("remove turns it off", async () => {
    await saveR2(db.pool, ring, GOOD, pass);
    await removeR2(db.pool);
    expect(await r2Creds(db.pool, ring)).toBeNull();
  });
});
