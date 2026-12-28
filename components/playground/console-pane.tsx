import {
  BanIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleXIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { memo, useLayoutEffect, useRef, useState } from "react"

import type { SourceLocation } from "@/lib/playground/build-document"
import type { ConsoleLevel, ConsoleValue } from "@/lib/playground/protocol"
import { type ConsoleEntry, session } from "@/lib/playground/session"
import type { ScriptLanguage } from "@/lib/playground/workspace"
import { cn } from "@/lib/utils"

import { IconButton } from "./icon-button"
import { PaneHeader } from "./pane-header"

const VALUE_STYLES: Record<ConsoleValue["kind"], string> = {
  string: "text-amber-800 dark:text-amber-200",
  number: "text-orange-700 dark:text-orange-300",
  keyword: "text-lime-700 dark:text-lime-300",
  symbol: "text-orange-700 dark:text-orange-300",
  function: "text-sky-700 dark:text-sky-300",
  element: "text-sky-700 dark:text-sky-300",
  object: "",
  error: "",
}

const LEVEL_STYLES: Record<ConsoleLevel, string> = {
  debug: "text-muted-foreground",
  log: "",
  info: "",
  warn: "bg-amber-500/10",
  error: "bg-destructive/10 text-destructive",
}

function LevelIcon({ level }: { level: ConsoleLevel }) {
  const className = "mt-[3px] size-3.5 shrink-0"
  switch (level) {
    case "error":
      return <CircleXIcon aria-label="Error" className={className} />
    case "warn":
      return (
        <TriangleAlertIcon
          aria-label="Warning"
          className={cn(className, "text-amber-600 dark:text-amber-400")}
        />
      )
    case "info":
      return (
        <InfoIcon
          aria-label="Info"
          className={cn(className, "text-sky-600 dark:text-sky-400")}
        />
      )
    default:
      return <span className={className} />
  }
}

function Value({
  value: initialValue,
  name,
  isTopLevel = false,
}: {
  value: ConsoleValue
  name?: string
  isTopLevel?: boolean
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [fetchedValue, setFetchedValue] = useState<ConsoleValue | null>(null)
  const value = fetchedValue ?? initialValue

  async function toggle() {
    if (!value.entries && value.handle !== undefined) {
      const result = await session.expand(value.handle)
      setFetchedValue(result ?? { kind: "keyword", text: "[Gone]" })
    }
    setIsOpen(!isOpen)
  }

  const label = name !== undefined && (
    <span className="text-muted-foreground">{name}: </span>
  )
  // Like browsers do: a logged string is plain text, but quoted inside objects.
  const isPlainText = isTopLevel && value.kind === "string"
  const text = (
    <span className={isPlainText ? undefined : VALUE_STYLES[value.kind]}>
      {value.kind === "string" && !isPlainText
        ? JSON.stringify(value.text)
        : value.text}
    </span>
  )

  if (!value.entries && value.handle === undefined) {
    return (
      <span className={cn(name !== undefined && "block pl-4")}>
        {label}
        {text}
      </span>
    )
  }

  const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon
  return (
    <span className={cn((name !== undefined || isOpen) && "block")}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => void toggle()}
        className="rounded-sm text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Chevron className="mr-0.5 mb-0.5 inline size-3.5 text-muted-foreground" />
        {label}
        {text}
      </button>
      {isOpen && (
        <span className="block pl-4">
          {value.entries?.map(([key, item], index) => (
            <Value key={index} name={key} value={item} />
          ))}
        </span>
      )}
    </span>
  )
}

function formatLocation(
  { pane, line }: SourceLocation,
  language: ScriptLanguage
) {
  if (pane !== "script") return `${pane}:${line}`
  return `${language === "typescript" ? "ts" : "js"}:${line}`
}

const Entry = memo(function Entry({
  entry: { level, values, location, count },
  language,
}: {
  entry: ConsoleEntry
  language: ScriptLanguage
}) {
  return (
    <li
      className={cn(
        "flex items-start gap-2 border-b px-3 py-1 leading-5",
        LEVEL_STYLES[level]
      )}
    >
      <LevelIcon level={level} />
      {count > 1 && (
        <span className="mt-0.5 shrink-0 rounded-full bg-muted px-1.5 text-[0.6875rem] leading-4 text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-2 wrap-anywhere whitespace-pre-wrap">
        {values.map((value, index) => (
          <Value key={index} value={value} isTopLevel />
        ))}
      </div>
      {location && (
        <button
          type="button"
          onClick={() => session.reveal(location)}
          className="shrink-0 rounded-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {formatLocation(location, language)}
        </button>
      )}
    </li>
  )
})

export function ConsolePane({
  entries,
  language,
  isCollapsed,
  onToggleCollapsed,
}: {
  entries: ConsoleEntry[]
  language: ScriptLanguage
  isCollapsed: boolean
  onToggleCollapsed: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const isAtBottom = useRef(true)

  // Follow new messages, unless the user has scrolled up to read.
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element && isAtBottom.current) element.scrollTop = element.scrollHeight
  }, [entries])

  const total = entries.reduce((sum, { count }) => sum + count, 0)
  const errors = entries.reduce(
    (sum, { level, count }) => sum + (level === "error" ? count : 0),
    0
  )

  return (
    <section aria-label="Console" className="flex h-full flex-col">
      <PaneHeader
        className={cn(isCollapsed && "cursor-pointer")}
        onClick={isCollapsed ? onToggleCollapsed : undefined}
      >
        <IconButton
          label={isCollapsed ? "Expand console" : "Collapse console"}
          aria-expanded={!isCollapsed}
          className="aria-expanded:not-hover:bg-transparent"
          onClick={onToggleCollapsed}
        >
          {isCollapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}
        </IconButton>
        <h2 className="font-medium">Console</h2>
        {total > 0 && (
          <span className="text-muted-foreground tabular-nums">{total}</span>
        )}
        {errors > 0 && (
          <span className="text-destructive tabular-nums">
            {errors} {errors === 1 ? "error" : "errors"}
          </span>
        )}
        <IconButton
          label="Clear console"
          className="ml-auto"
          disabled={total === 0}
          onClick={() => session.clearConsole()}
        >
          <BanIcon />
        </IconButton>
      </PaneHeader>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto border-t font-mono text-xs"
        onScroll={({ currentTarget: element }) => {
          isAtBottom.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < 8
        }}
      >
        <ol>
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} language={language} />
          ))}
        </ol>
      </div>
    </section>
  )
}
