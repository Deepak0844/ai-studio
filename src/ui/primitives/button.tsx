import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn, control, focusRing } from "../lib/cn";
import { Spinner } from "./spinner";

// shadcn new-york button, mapped to our tokens (spec 2026-11-12 §4.1): primary = solid text colour, secondary = bordered.
// Hover is clearly visible, a press shrinks it a little, and a busy button keeps its exact size (spinner over a faded label).
const variants = {
  primary: "bg-text text-page not-disabled:hover:bg-text/80",
  secondary: "border border-control bg-surface text-text not-disabled:hover:border-faint not-disabled:hover:bg-raised",
  ghost: "bg-transparent text-muted not-disabled:hover:bg-raised not-disabled:hover:text-text",
  destructive: "bg-negative text-page not-disabled:hover:bg-negative/80",
} as const;
const sizes = { sm: "h-8 px-3 text-small", md: "px-4 text-body" } as const;

/** Shared by Button and button-looking links: pointer, hover, press, keyboard ring. */
export const pressable =
  "cursor-pointer transition-[color,background-color,border-color,transform] duration-150 not-disabled:active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";

export type ButtonProps = React.ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  asChild?: boolean;
  /** Shows a spinner, disables the button and marks it busy. Its size does not change. */
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", asChild, loading = false, className, type, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : (type ?? "button")}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading ? true : undefined}
      className={cn(
        "relative inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress aria-busy:opacity-90",
        control,
        pressable,
        focusRing,
        sizes[size],
        variants[variant],
        className,
      )}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          <span className={cn("inline-flex items-center justify-center gap-2", loading && "opacity-0")}>{children}</span>
          {loading && <span className="absolute inset-0 grid place-items-center"><Spinner /></span>}
        </>
      )}
    </Comp>
  );
}
