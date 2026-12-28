import {
  ChevronDownIcon,
  ChevronRightIcon,
  Maximize2Icon,
  Minimize2Icon,
} from "lucide-react"
import { useEffect, useRef } from "react"

import { session } from "@/lib/playground/session"
import type { PaneId, ScriptLanguage } from "@/lib/playground/workspace"
import { cn } from "@/lib/utils"

import { IconButton } from "./icon-button"
import { PaneHeader } from "./pane-header"

const LANGUAGES: { id: ScriptLanguage; label: string; name: string }[] = [
  { id: "typescript", label: "TS", name: "TypeScript" },
  { id: "javascript", label: "JS", name: "JavaScript" },
]

function LanguageToggle({ language }: { language: ScriptLanguage }) {
  return (
    <div
      role="group"
      aria-label="Script language"
      className="flex rounded-full bg-muted p-0.5"
    >
      {LANGUAGES.map(({ id, label, name }) => (
        <button
          key={id}
          type="button"
          aria-label={name}
          aria-pressed={id === language}
          onClick={() => session.setLanguage(id)}
          className={cn(
            "rounded-full px-2 leading-5 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            id === language && "bg-background text-foreground shadow-xs"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function EditorPane({
  pane,
  label,
  language,
  problems,
  formatError,
  isCollapsed,
  isMaximized,
  onToggleCollapsed,
  onToggleMaximized,
  onShow,
}: {
  pane: PaneId
  label: string
  /** Only for the script pane, which can switch between the two. */
  language?: ScriptLanguage
  problems: number
  formatError?: string
  isCollapsed: boolean
  isMaximized: boolean
  onToggleCollapsed: () => void
  onToggleMaximized: () => void
  onShow: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => session.attachEditor(pane, containerRef.current!), [pane])

  return (
    <section
      aria-label={label}
      data-pane={pane}
      className="flex h-full flex-col"
    >
      <PaneHeader
        className={cn(isCollapsed && "cursor-pointer")}
        onClick={onShow}
        onDoubleClick={onToggleMaximized}
      >
        <IconButton
          label={isCollapsed ? `Expand ${label}` : `Collapse ${label}`}
          aria-expanded={!isCollapsed}
          className="aria-expanded:not-hover:bg-transparent"
          // Something has to fill the column.
          disabled={isMaximized}
          onClick={onToggleCollapsed}
        >
          {isCollapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}
        </IconButton>
        <h2 className="font-medium">{label}</h2>
        {language && <LanguageToggle language={language} />}
        <div className="ml-auto flex min-w-0 items-center gap-1.5">
          {formatError ? (
            <span role="status" className="truncate text-destructive">
              Can&apos;t format: {formatError}
            </span>
          ) : (
            problems > 0 && (
              <span className="text-destructive tabular-nums">
                {problems} {problems === 1 ? "error" : "errors"}
              </span>
            )
          )}
          <IconButton
            label={isMaximized ? "Restore panes" : `Maximize ${label}`}
            onClick={onToggleMaximized}
          >
            {isMaximized ? <Minimize2Icon /> : <Maximize2Icon />}
          </IconButton>
        </div>
      </PaneHeader>
      <div ref={containerRef} className="min-h-0 flex-1 font-mono" />
    </section>
  )
}
