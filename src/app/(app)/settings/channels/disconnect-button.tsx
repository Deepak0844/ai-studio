"use client";

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/ui/primitives/alert-dialog";
import { Button } from "@/ui/primitives/button";
import { SubmitButton } from "@/ui/primitives/submit-button";

/** Disconnect asks first: it is a quiet button until pressed, never the loudest thing on the card. */
export function DisconnectChannel({ id, title, action }: { id: string; title: string; action: (form: FormData) => Promise<void> }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className="not-disabled:hover:bg-pill-negative-bg not-disabled:hover:text-pill-negative-ink">Disconnect</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>Disconnect {title}?</AlertDialogTitle>
        <AlertDialogDescription>The app stops uploading to this channel. Videos already on YouTube stay. You can connect it again later.</AlertDialogDescription>
        <form action={action} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="id" value={id} />
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <SubmitButton variant="destructive">Disconnect</SubmitButton>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
