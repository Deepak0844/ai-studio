import { Fragment } from "react";

// The few markdown marks an AI reply uses (**bold**, `code`, "- " bullets, blank-line paragraphs), drawn as real text.
// Builds React nodes only: nothing in the text is ever read as HTML.

function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
    : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? <code key={i} className="rounded bg-raised px-1 text-[0.92em]">{part.slice(1, -1)}</code>
    : <Fragment key={i}>{part}</Fragment>,
  );
}

const BULLET = /^\s*[-*•]\s+/;

export function MiniMarkdown({ text, className }: { text: string; className?: string }) {
  const blocks = text.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  return (
    <div className={className}>
      {blocks.map((block, b) => {
        const lines = block.split("\n");
        if (lines.every((l) => BULLET.test(l))) {
          return <ul key={b} className="m-0 mt-1 list-disc pl-5 first:mt-0">{lines.map((l, i) => <li key={i}>{inline(l.replace(BULLET, ""))}</li>)}</ul>;
        }
        return (
          <p key={b} className="m-0 mt-2 first:mt-0">
            {lines.map((l, i) => <Fragment key={i}>{i > 0 ? <br /> : null}{BULLET.test(l) ? <>• {inline(l.replace(BULLET, ""))}</> : inline(l)}</Fragment>)}
          </p>
        );
      })}
    </div>
  );
}
