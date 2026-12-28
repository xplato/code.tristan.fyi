import {
  BlocksIcon,
  CheckIcon,
  DownloadIcon,
  KeyboardIcon,
  MoonIcon,
  PlayIcon,
  Share2Icon,
  SparklesIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  session,
  type SessionCommand,
  type SessionState,
} from "@/lib/playground/session"
import { cn } from "@/lib/utils"

import { IconButton } from "./icon-button"
import { SiteName } from "./site-name"

export function Toolbar({
  state,
  isDark,
  isLinkCopied,
  onCommand,
}: {
  state: SessionState
  isDark: boolean
  isLinkCopied: boolean
  onCommand: (command: SessionCommand) => void
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-3">
      <SiteName />
      {state.saveFailed && (
        <p role="alert" className="truncate text-xs text-destructive">
          Your browser won&apos;t let this page save, so changes will be lost.
        </p>
      )}

      <div className="ml-auto flex items-center gap-2 max-sm:gap-0">
        <label className="mr-1 flex items-center gap-2 text-xs text-muted-foreground max-sm:hidden">
          Auto run
          <Switch
            size="sm"
            checked={state.autoRun}
            onCheckedChange={(checked) => session.setAutoRun(checked)}
          />
        </label>
        <Button
          variant="ghost"
          size="sm"
          className="max-sm:size-8 max-sm:p-0"
          onClick={() => onCommand("format")}
        >
          <SparklesIcon className="sm:hidden" />
          <span className="max-sm:sr-only">Format</span>
        </Button>
        <Button
          size="sm"
          className="max-sm:size-8 max-sm:p-0"
          onClick={() => onCommand("run")}
        >
          <PlayIcon data-icon="inline-start" className="fill-current" />
          <span className="max-sm:sr-only">Run</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="px-2 max-sm:size-8 max-sm:p-0"
          disabled={state.isEmpty}
          onClick={() => onCommand("share")}
        >
          {/* Both labels take up space, so the button doesn't change width. */}
          <span className="grid place-items-center *:flex *:items-center *:gap-1 *:[grid-area:1/1]">
            <span className={cn(isLinkCopied && "invisible")}>
              <Share2Icon />
              <span className="max-sm:sr-only">Share</span>
            </span>
            <span className={cn(!isLinkCopied && "invisible")}>
              <CheckIcon />
              <span className="max-sm:sr-only">Copied</span>
            </span>
          </span>
        </Button>
        <span role="status" className="sr-only">
          {isLinkCopied && "Share link copied"}
        </span>

        <div className="flex">
          <IconButton
            size="icon-sm"
            label={
              state.libraries.length > 0
                ? `Libraries (${state.libraries.length} on)`
                : "Libraries"
            }
            className="relative"
            onClick={() => onCommand("showLibraries")}
          >
            <BlocksIcon />
            {state.libraries.length > 0 && (
              <span className="absolute top-1 right-1 size-2 rounded-full bg-primary ring-2 ring-card" />
            )}
          </IconButton>
          <IconButton
            size="icon-sm"
            label="Download files"
            className="max-[379px]:hidden"
            disabled={state.isEmpty}
            onClick={() => void session.download()}
          >
            <DownloadIcon />
          </IconButton>
          <IconButton
            size="icon-sm"
            label="Clear all code"
            disabled={state.isEmpty}
            onClick={() => onCommand("clear")}
          >
            <Trash2Icon />
          </IconButton>
          <IconButton
            size="icon-sm"
            label="Keyboard shortcuts"
            className="max-sm:hidden"
            onClick={() => onCommand("showShortcuts")}
          >
            <KeyboardIcon />
          </IconButton>
          <IconButton
            size="icon-sm"
            label={isDark ? "Use light mode" : "Use dark mode"}
            onClick={() => onCommand("toggleTheme")}
          >
            {isDark ? <SunIcon /> : <MoonIcon />}
          </IconButton>
        </div>
      </div>
    </header>
  )
}
