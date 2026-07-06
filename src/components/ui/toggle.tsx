/* eslint-disable react-refresh/only-export-components -- shadcn/ui pattern: exports component + variants */
// Toggle — hand-added to match the shadcn/ui primitive set.
//
// NOTE ON THE IMPLEMENTATION: the canonical shadcn `toggle` wraps
// `@radix-ui/react-toggle`, which is NOT a dependency of this repo and cannot be
// installed here. This is a dependency-free equivalent built on a native
// <button> with `aria-pressed` (the correct ARIA for an on/off toggle). It keeps
// the same visual language, `toggleVariants` cva contract, and `data-state`
// hooks as the Radix version so it reads identically at call sites.
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors hover:bg-muted hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-input bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-9 px-3 min-w-9",
        sm: "h-8 px-2 min-w-8",
        lg: "h-10 px-3 min-w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ToggleProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange">,
    VariantProps<typeof toggleVariants> {
  /** Controlled pressed state. */
  pressed?: boolean
  /** Fires with the next pressed state on activation. */
  onPressedChange?: (pressed: boolean) => void
}

const Toggle = React.forwardRef<HTMLButtonElement, ToggleProps>(
  ({ className, variant, size, pressed = false, onPressedChange, onClick, type, ...props }, ref) => (
    <button
      ref={ref}
      // Native <button> defaults to type="submit" inside a <form>; force "button".
      type={type ?? "button"}
      aria-pressed={pressed}
      data-state={pressed ? "on" : "off"}
      className={cn(toggleVariants({ variant, size, className }))}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) onPressedChange?.(!pressed)
      }}
      {...props}
    />
  )
)
Toggle.displayName = "Toggle"

export { Toggle, toggleVariants }
