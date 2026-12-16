"use client";

import { useActionState } from "react";
import { Button } from "@/ui/primitives/button";
import { Input } from "@/ui/primitives/input";
import { Label } from "@/ui/primitives/label";
import type { R2View } from "@/server/db/r2";
import { removeR2Action, saveR2Action } from "./actions";
import { IDLE_R2, type R2SaveState } from "./state";

function Field({ id, label, hint, error, secret, value }: { id: string; label: string; hint: string; error?: string; secret?: boolean; value?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} type={secret ? "password" : "text"} defaultValue={value} spellCheck={false} autoCapitalize="none" aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} className="font-mono" />
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-small text-negative">
          {error}
        </p>
      ) : (
        <p className="text-small text-faint">{hint}</p>
      )}
    </div>
  );
}

export function R2Form({ view, disabled }: { view: R2View | null; disabled: boolean }) {
  const [state, action, pending] = useActionState<R2SaveState, FormData>(saveR2Action, IDLE_R2);
  const e = state.fieldErrors ?? {};
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-body text-muted">
        Reels are uploaded to your private bucket, Instagram downloads them from there, and the app deletes them afterwards. In the bucket&apos;s settings, also add a lifecycle rule that deletes objects after 1 day, in case the app stops mid-post.
      </p>
      <form action={action} autoComplete="off" className="flex flex-col gap-5">
        <fieldset disabled={disabled || pending} className="flex flex-col gap-5">
          <Field id="accountId" label="Account ID" value={view?.accountId} error={e.accountId} hint="Cloudflare dashboard, R2, Overview." />
          <Field id="bucket" label="Bucket name" value={view?.bucket} error={e.bucket} hint="A private bucket, for example aistudio-reels." />
          <Field id="accessKeyId" label="Access key ID" secret error={e.accessKeyId} hint={view ? "Stored. Enter it again to save changes." : "R2, Manage API tokens. Give the token Object Read & Write on this bucket only."} />
          <Field id="secretAccessKey" label="Secret access key" secret error={e.secretAccessKey} hint={view ? "Stored. Leave empty to keep it." : "Shown once, when you create the token."} />
        </fieldset>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={disabled || pending}>
            {pending ? "Testing…" : "Save and test"}
          </Button>
          <p role="status" className={`text-small ${state.status === "error" ? "text-negative" : "text-muted"}`}>
            {state.message ?? ""}
          </p>
        </div>
      </form>
      {view ? (
        <form action={removeR2Action}>
          <Button type="submit" variant="secondary">
            Turn off
          </Button>
        </form>
      ) : null}
    </div>
  );
}
