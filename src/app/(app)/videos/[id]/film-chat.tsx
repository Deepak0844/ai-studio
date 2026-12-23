"use client";
import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/ui/primitives/button";
import { MiniMarkdown } from "@/ui/primitives/mini-markdown";
import { StatusLine } from "@/ui/states/status-line";
import { sendBackAction, type QueueState } from "../../queue/actions";
import type { GateFields } from "../../queue/forms";

export interface ChatMessage { gate: "look" | "video"; note: string; reply: string }
const WHERE = { look: "about the test pictures", video: "about the video" };
const ME = "ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-text px-3.5 py-2.5 text-page [overflow-wrap:anywhere]";
const AI = "mr-auto max-w-[92%] rounded-2xl rounded-bl-md bg-raised px-3.5 py-2.5 text-text [overflow-wrap:anywhere]";
const WHO = "mb-0.5 block text-small opacity-70";

/** The owner and the film AI about one film. A message is the same send-back note as before: same session, same money limit.
 *  No `fields` (the film is working, or cannot be changed) means no box to type in. The log scrolls inside itself, newest at the bottom. */
export function FilmChat({ messages, pending, fields, money, title = true }: { messages: ChatMessage[]; pending: string | null; fields?: GateFields; money: { usedInr: number; limitInr: number }; title?: boolean }) {
  const [sent, send, sending] = useActionState<QueueState, FormData>(sendBackAction, {});
  const log = useRef<HTMLOListElement>(null);
  const count = messages.length + (pending !== null ? 1 : 0);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [count]);
  return (
    <section id="film-chat" aria-label="Chat about this film" data-testid="film-chat" className="flex min-w-0 flex-col gap-3">
      {title ? <h3 className="m-0 text-section font-semibold">Chat about this film</h3> : null}
      {count > 0 ? (
        <ol ref={log} tabIndex={0} aria-label="Messages" className="m-0 flex max-h-[28rem] list-none flex-col gap-3 overflow-y-auto overscroll-contain p-0 pr-1 text-body">
          {messages.map((m, i) => (
            <li key={i} className="flex min-w-0 flex-col gap-2">
              <div className={ME}><span className={WHO}>You, {WHERE[m.gate]}</span><MiniMarkdown text={m.note} /></div>
              <div className={AI}><span className={WHO}>AI</span><MiniMarkdown text={m.reply || "Done. It gave no answer in words."} /></div>
            </li>
          ))}
          {pending !== null ? (
            <li className="flex min-w-0 flex-col gap-2">
              <div className={ME}><span className={WHO}>You</span><MiniMarkdown text={pending} /></div>
              <p role="status" className={`${AI} m-0 text-muted`}>Working on it…</p>
            </li>
          ) : null}
        </ol>
      ) : <p className="m-0 text-body text-muted">No messages yet.</p>}
      {fields ? (
        <form action={send} className="flex flex-col gap-2 border-t border-border pt-3">
          {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <div className="flex items-end gap-2">
            <textarea name="note" aria-label="What should change?" rows={2} minLength={3} maxLength={1000} required placeholder="What should change? The spoken lines and the voice stay as they are." className="min-h-16 w-full flex-1 resize-y rounded-card border border-control bg-surface p-3 text-body text-text transition-colors placeholder:text-faint hover:border-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text" />
            <Button loading={sending} type="submit" disabled={sending}>Send</Button>
          </div>
          <StatusLine tone={sent.ok ? "ok" : "error"}>{sent.message}</StatusLine>
        </form>
      ) : null}
      <p className="m-0 text-small text-muted tabular-nums">Each message spends more: ₹{money.usedInr} of ₹{money.limitInr} used so far (list price; your subscription, nothing is billed).</p>
    </section>
  );
}
