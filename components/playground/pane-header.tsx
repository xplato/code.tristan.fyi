import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import { HEADER_HEIGHT } from "./use-editor-stack"

/** The bar at the top of every pane. Double-clicking its empty space maximizes. */
export function PaneHeader({
  children,
  className,
  onClick,
  onDoubleClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  onDoubleClick?: () => void
}) {
  const ignoringControls = (handler?: () => void) =>
    handler &&
    ((event: React.MouseEvent) => {
      const target = event.target as Element
      if (!target.closest("button, a, input, [role=radio]")) handler()
    })

  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1.5 bg-card pr-1.5 pl-2 text-xs select-none",
        className
      )}
      style={{ height: HEADER_HEIGHT }}
      onClick={ignoringControls(onClick)}
      onDoubleClick={ignoringControls(onDoubleClick)}
    >
      {children}
    </div>
  )
}
