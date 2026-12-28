import { KeyboardIcon, MoonIcon, PlayIcon, SunIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { session, type SessionState } from "@/lib/playground/session"

import { IconButton } from "./icon-button"

const isMac = /mac|iphone|ipad/i.test(navigator.platform)
const MOD = isMac ? "⌘" : "Ctrl+"
const ALT = isMac ? "⌥" : "Alt+"

const SHORTCUTS: [keys: string, action: string][] = [
  [isMac ? "⌘↵" : "Ctrl+Enter", "Run"],
  [`${MOD}S`, "Format with Prettier"],
  [`${ALT}1`, "Focus HTML"],
  [`${ALT}2`, "Focus CSS"],
  [`${ALT}3`, "Focus script"],
  [`${MOD}J`, "Toggle console"],
  ["F1", "All commands"],
]

export function Toolbar({
  state,
  isDark,
  onRun,
  onFormat,
  onToggleTheme,
}: {
  state: SessionState
  isDark: boolean
  onRun: () => void
  onFormat: () => void
  onToggleTheme: () => void
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-3">
      <h1 className="font-mono text-sm font-medium">
        code<span className="text-muted-foreground">.tristan.fyi</span>
      </h1>
      {state.saveFailed && (
        <p role="alert" className="truncate text-xs text-destructive">
          Your browser won&apos;t let this page save, so changes will be lost.
        </p>
      )}

      <div className="ml-auto flex items-center gap-2">
        <label className="mr-1 flex items-center gap-2 text-xs text-muted-foreground max-sm:hidden">
          Auto run
          <Switch
            size="sm"
            checked={state.autoRun}
            onCheckedChange={(checked) => session.setAutoRun(checked)}
          />
        </label>
        <Button variant="ghost" size="sm" onClick={onFormat}>
          Format
        </Button>
        <Button size="sm" onClick={onRun}>
          <PlayIcon data-icon="inline-start" className="fill-current" />
          Run
        </Button>

        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Keyboard shortcuts"
              />
            }
          >
            <KeyboardIcon />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 gap-3">
            <PopoverTitle className="text-sm">Keyboard shortcuts</PopoverTitle>
            <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
              {SHORTCUTS.map(([keys, action]) => (
                <div key={keys} className="contents">
                  <dt className="text-muted-foreground">{action}</dt>
                  <dd>
                    <kbd className="font-mono text-xs">{keys}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </PopoverContent>
        </Popover>
        <IconButton
          size="icon-sm"
          label={isDark ? "Use light mode" : "Use dark mode"}
          onClick={onToggleTheme}
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </IconButton>
      </div>
    </header>
  )
}
