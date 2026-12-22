"use client";

import { Trash2 } from "lucide-react";
import { useActionState } from "react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/ui/primitives/alert-dialog";
import { Button } from "@/ui/primitives/button";
import { deleteVideoAction, type DeleteState } from "./actions";
import { StatusLine } from "@/ui/states/status-line";

/** A published video keeps a disabled button that says why. `relative z-10` keeps clicks off the row link. */
export function DeleteVideoButton({ videoId, topic, published }: { videoId: string; topic: string; published: boolean }) {
  const [state, run, pending] = useActionState<DeleteState, FormData>(deleteVideoAction, {});
  const trigger = (
    <Button variant="ghost" size="sm" disabled={published} aria-label={`Delete video: ${topic}${published ? " (published, can't be deleted)" : ""}`}>
      <Trash2 size={16} aria-hidden />
    </Button>
  );
  if (published) return <span className="relative z-10 inline-block cursor-not-allowed" title="Published videos can't be deleted">{trigger}</span>;
  return (
    <span className="relative z-10 inline-block" title="Delete video">
      <AlertDialog>
        <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
        <AlertDialogContent className="text-left whitespace-normal">
          <AlertDialogTitle>Delete this video?</AlertDialogTitle>
          <AlertDialogDescription>“{topic}” and its script, history and cost records are removed. This can’t be undone.</AlertDialogDescription>
          <StatusLine tone="error">{state.message && !state.ok ? state.message : null}</StatusLine>
          <form action={run} className="flex justify-end gap-2">
            <input type="hidden" name="videoId" value={videoId} />
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <Button type="submit" variant="destructive" loading={pending}>Delete video</Button>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </span>
  );
}
