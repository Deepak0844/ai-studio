// DB side of the owner's R2 bucket. All four values are one vault entry. Only r2Creds returns the keys, and only the worker uses it.
import type pg from "pg";
import { R2_SECRET_NAME, validateR2, type R2Creds, type R2FieldErrors } from "@/server/core/r2";
import { VaultError, type Keyring } from "@/server/core/vault-crypto";
import { recordAudit } from "@/server/db/audit";
import { deleteSecret, getSecret, putSecret } from "@/server/db/vault";

type Ring = Keyring | (() => Keyring);
const keyringOf = (r: Ring) => (typeof r === "function" ? r() : r);
type Db = Pick<pg.Pool, "query">;

/** null = R2 is not set up. A stored entry that cannot be read throws: that is a problem to show, not "off". */
export async function r2Creds(db: Db, ring: Ring): Promise<R2Creds | null> {
  try {
    return JSON.parse(await getSecret(db, keyringOf(ring), R2_SECRET_NAME)) as R2Creds;
  } catch (e) {
    if (e instanceof VaultError && e.code === "not_found") return null;
    throw new Error("The saved Cloudflare R2 keys could not be read");
  }
}

export type R2View = Pick<R2Creds, "accountId" | "bucket">;

/** For the settings page: no keys. */
export async function getR2View(db: Db, ring: Ring): Promise<R2View | null> {
  const c = await r2Creds(db, ring).catch(() => null);
  return c ? { accountId: c.accountId, bucket: c.bucket } : null;
}

export type R2SaveResult = { ok: true } | { ok: false; fieldErrors?: R2FieldErrors; message?: string };

/** Saves only what `check` proved works. A blank secret access key keeps the stored one. */
export async function saveR2(pool: pg.Pool, ring: Ring, input: R2Creds, check: (c: R2Creds) => Promise<string | null>): Promise<R2SaveResult> {
  let secret = input.secretAccessKey;
  if (secret.trim() === "") secret = (await r2Creds(pool, ring).catch(() => null))?.secretAccessKey ?? "";
  const v = validateR2({ ...input, secretAccessKey: secret });
  if (!v.ok) return v;
  const problem = await check(v.value);
  if (problem) return { ok: false, message: problem };
  const c = await pool.connect();
  try {
    await c.query("begin");
    await putSecret(c, keyringOf(ring), R2_SECRET_NAME, JSON.stringify(v.value), { hint: false });
    await recordAudit(c, "instagram_r2.saved", {});
    await c.query("commit");
    return { ok: true };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function removeR2(db: pg.Pool): Promise<void> {
  if (await deleteSecret(db, R2_SECRET_NAME)) await recordAudit(db, "instagram_r2.removed", {});
}
