// The owner's Cloudflare R2 bucket for Reel videos: pure format rules. No IO. Error text never contains a submitted value.
export interface R2Creds { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string }
export type R2FieldErrors = Partial<Record<keyof R2Creds, string>>;

export const R2_SECRET_NAME = "instagram.r2";

const RULES: Record<keyof R2Creds, [RegExp, string]> = {
  accountId: [/^[0-9a-f]{32}$/, "A Cloudflare account ID is 32 letters a-f and digits."],
  bucket: [/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, "A bucket name is 3 to 63 small letters, digits and dashes."],
  accessKeyId: [/^[0-9a-f]{32}$/, "An R2 access key ID is 32 letters a-f and digits."],
  secretAccessKey: [/^[0-9a-f]{64}$/, "An R2 secret access key is 64 letters a-f and digits."],
};

export function validateR2(raw: R2Creds): { ok: true; value: R2Creds } | { ok: false; fieldErrors: R2FieldErrors } {
  const value = {} as R2Creds;
  const fieldErrors: R2FieldErrors = {};
  for (const k of Object.keys(RULES) as (keyof R2Creds)[]) {
    value[k] = raw[k].trim();
    if (!RULES[k][0].test(value[k])) fieldErrors[k] = RULES[k][1];
  }
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, value };
}
