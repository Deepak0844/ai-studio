"use client";

import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "./button";
import { Spinner } from "./spinner";

/** A submit button for plain server-action forms: shows its own spinner while the form is sending. */
export function SubmitButton(props: Omit<ButtonProps, "type" | "loading">) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={pending} {...props} />;
}

/** Inside a plain submit button: swaps its icon for a spinner while the form is sending. */
export function PendingIcon({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return pending ? <Spinner /> : <>{children}</>;
}
