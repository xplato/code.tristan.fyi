import {
  ContrastIcon,
  Maximize2Icon,
  Minimize2Icon,
  RotateCwIcon,
} from "lucide-react"
import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"
import { session, type SessionState } from "@/lib/playground/session"
import { cn } from "@/lib/utils"

import { IconButton } from "./icon-button"
import { PaneHeader } from "./pane-header"

export function PreviewPane({
  state,
  isMaximized,
  onToggleMaximized,
}: {
  state: SessionState
  isMaximized: boolean
  onToggleMaximized: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const { matchTheme, paused, isResponsive, syntaxProblem } = state

  useEffect(() => session.attachPreview(containerRef.current!), [])

  return (
    <section
      aria-label="Preview"
      data-pane="preview"
      className="flex h-full flex-col"
    >
      <PaneHeader className="pl-3" onDoubleClick={onToggleMaximized}>
        <h2 className="font-medium">Preview</h2>
        {syntaxProblem && (
          <button
            type="button"
            title={syntaxProblem.message}
            onClick={() => session.reveal({ pane: "script", ...syntaxProblem })}
            className="truncate rounded-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Waiting for a syntax error on line {syntaxProblem.line} to be fixed
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label="Match the playground's theme"
            aria-pressed={matchTheme}
            className="not-aria-pressed:text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
            onClick={() => session.setMatchTheme(!matchTheme)}
          >
            <ContrastIcon />
          </IconButton>
          <IconButton label="Reload preview" onClick={() => void session.run()}>
            <RotateCwIcon />
          </IconButton>
          <IconButton
            label={isMaximized ? "Show editors" : "Maximize preview"}
            onClick={onToggleMaximized}
          >
            {isMaximized ? <Minimize2Icon /> : <Maximize2Icon />}
          </IconButton>
        </div>
      </PaneHeader>

      <div className="relative min-h-0 flex-1">
        {/* This shows through pages that don't set a background. Browsers only
            let it when the iframe and its page have the same color scheme. */}
        <div
          ref={containerRef}
          className={cn(
            "absolute inset-0 [&>iframe]:absolute [&>iframe]:size-full",
            matchTheme ? "bg-background" : "bg-white scheme-light"
          )}
        />

        {paused && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-background p-6 text-center text-sm">
            <p className="max-w-xs text-balance text-muted-foreground">
              {paused === "crashed"
                ? "The last run never finished, so your code hasn't been started. Check it for an endless loop."
                : "The preview was stopped."}
            </p>
            <Button size="sm" onClick={() => void session.run()}>
              Run
            </Button>
          </div>
        )}

        {!isResponsive && (
          <div
            role="alert"
            className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3 rounded-2xl bg-popover py-2 pr-2 pl-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10"
          >
            The preview isn&apos;t responding.
            <Button size="sm" variant="outline" onClick={() => session.stop()}>
              Stop
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
