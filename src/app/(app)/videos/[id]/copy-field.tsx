"use client";

import { useState } from "react";
import { Button } from "@/ui/primitives/button";

/** Copies one field to the clipboard. */
export function CopyField({ value, label, text = "Copy" }: { value: string; label: string; text?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }, () => {});
      }}
    >
      {done ? "Copied" : text}
    </Button>
  );
}
