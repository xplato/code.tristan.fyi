import { Separator } from "react-resizable-panels"

import { cn } from "@/lib/utils"

export function ResizeHandle({ label }: { label: string }) {
  return (
    <Separator
      aria-label={label}
      className={cn(
        "relative z-10 bg-border transition-colors outline-none",
        "aria-[orientation=horizontal]:h-px aria-[orientation=vertical]:w-px",
        // Reaches past the line, because an iframe under the pointer would
        // swallow the press.
        "before:absolute before:-inset-1",
        // Thickens on hover without moving the panes.
        "after:absolute after:-inset-px after:bg-primary after:opacity-0 after:transition-opacity",
        "data-[separator=active]:after:opacity-100 data-[separator=focus]:after:opacity-100 data-[separator=hover]:after:opacity-100"
      )}
    />
  )
}
