"use client"

import { useTheme } from "next-themes"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { Group, Panel, useGroupRef, usePanelRef } from "react-resizable-panels"

import { TooltipProvider } from "@/components/ui/tooltip"
import {
  getShortcut,
  session,
  type SessionCommand,
} from "@/lib/playground/session"
import { hasSavedCode, PANES, type PaneId } from "@/lib/playground/workspace"

import { ClearDialog } from "./clear-dialog"
import { ConsolePane } from "./console-pane"
import { EditorPane } from "./editor-pane"
import { KeepDialog } from "./keep-dialog"
import { LibrariesDialog } from "./libraries-dialog"
import { PreviewPane } from "./preview-pane"
import { ResizeHandle } from "./resize-handle"
import { ShareDialog } from "./share-dialog"
import { SharedBanner } from "./shared-banner"
import { ShortcutsDialog } from "./shortcuts-dialog"
import { Toolbar } from "./toolbar"
import { HEADER_HEIGHT, useEditorStack } from "./use-editor-stack"
import { type SharedLink, useShare } from "./use-share"

const PANE_LABELS: Record<PaneId, string> = {
  html: "HTML",
  css: "CSS",
  script: "Script",
}
const MIN_PANE_HEIGHT = 96
/** Low enough for all three editors to stay open on a small phone. */
const MIN_NARROW_EDITOR_HEIGHT = 72

const narrowScreen = window.matchMedia("(max-width: 767px)")

function useIsNarrow() {
  return useSyncExternalStore(
    (onChange) => {
      narrowScreen.addEventListener("change", onChange)
      return () => narrowScreen.removeEventListener("change", onChange)
    },
    () => narrowScreen.matches
  )
}

/** Whether a plain character would be typed into something. */
function isTyping(event: KeyboardEvent) {
  const target = event.target as Element
  return Boolean(
    target.closest?.(
      "input, textarea, select, [contenteditable], .monaco-editor"
    )
  )
}

export default function Playground() {
  const state = useSyncExternalStore(session.subscribe, session.getState)
  const isNarrow = useIsNarrow()
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === "dark"

  const mainRef = useGroupRef()
  const consoleRef = usePanelRef()
  const stack = useEditorStack()
  const [isConsoleCollapsed, setIsConsoleCollapsed] = useState(false)
  const [isPreviewMaximized, setIsPreviewMaximized] = useState(false)
  const editorsSize = useRef(50)
  const [dialog, setDialog] = useState<
    "shortcuts" | "libraries" | "clear" | "keep" | "share" | null
  >(null)
  const { isCopied, share } = useShare()
  const [sharedLink, setSharedLink] = useState<SharedLink | null>(null)
  const isPaletteNext = useRef(false)

  function setPreviewMaximized(isMaximized: boolean) {
    const editors = isMaximized ? 0 : editorsSize.current
    mainRef.current?.setLayout({ editors, output: 100 - editors })
  }

  function toggleConsole() {
    if (isConsoleCollapsed) consoleRef.current?.expand()
    else consoleRef.current?.collapse()
  }

  /** Undoes whatever is maximized, or maximizes the pane with focus. */
  function toggleMaximized() {
    const focused =
      document.activeElement?.closest<HTMLElement>("[data-pane]")?.dataset.pane
    if (isPreviewMaximized || (focused === "preview" && !stack.maximized)) {
      setPreviewMaximized(!isPreviewMaximized)
    } else {
      stack.toggleMaximized(
        stack.maximized ??
          PANES.find((pane) => pane === focused) ??
          session.focusedPane
      )
    }
  }

  function openPalette() {
    if (dialog) {
      // Wait for the dialog to give focus back, or it would close the palette.
      isPaletteNext.current = true
      setDialog(null)
      return
    }
    if (isPreviewMaximized) setPreviewMaximized(false)
    // Editors measure themselves after the layout change has been painted.
    requestAnimationFrame(() => session.openPalette())
  }

  async function shareCode() {
    const link = await share()
    if (!link) return
    setSharedLink(link)
    setDialog("share")
  }

  function runCommand(command: SessionCommand) {
    switch (command) {
      case "run":
        void session.run()
        break
      case "format":
        void session.format()
        break
      case "share":
        if (!state.isEmpty) void shareCode()
        break
      case "clear":
        if (!state.isEmpty) setDialog("clear")
        break
      case "toggleConsole":
        toggleConsole()
        break
      case "toggleMaximized":
        toggleMaximized()
        break
      case "toggleTheme":
        setTheme(isDark ? "light" : "dark")
        break
      case "openPalette":
        openPalette()
        break
      case "showLibraries":
        setDialog("libraries")
        break
      case "showShortcuts":
        setDialog("shortcuts")
        break
      default:
        if (isPreviewMaximized) setPreviewMaximized(false)
        stack.show(command.focus)
        session.focusEditor(command.focus)
    }
  }

  const onCommand = useEffectEvent(runCommand)
  const onShortcut = useEffectEvent((command: SessionCommand) => {
    // The page behind a dialog stays put, but the shortcuts dialog lists the
    // palette's key, so that one works.
    if (dialog && !(dialog === "shortcuts" && command === "openPalette")) return
    runCommand(command)
  })

  useEffect(() => {
    session.onCommand = (command) => onCommand(command)

    // Capturing, so these win over the editor's own shortcuts.
    function onKeyDown(event: KeyboardEvent) {
      const command = getShortcut(event)
      if (!command || (event.key === "?" && isTyping(event))) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) onShortcut(command)
    }
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true })
    }
  }, [])

  useEffect(() => {
    session.setTheme(isDark ? "dark" : "light")
  }, [isDark])

  return (
    <TooltipProvider delay={500}>
      {/* The iframe would otherwise swallow the pointer partway through a drag. */}
      <div className="flex h-dvh flex-col overflow-hidden has-data-[separator=active]:[&_iframe]:pointer-events-none">
        <Toolbar
          state={state}
          isDark={isDark}
          isLinkCopied={isCopied}
          onCommand={runCommand}
        />
        {state.shared && (
          <SharedBanner
            shared={state.shared}
            onKeep={() => {
              if (hasSavedCode()) setDialog("keep")
              else session.keepShared()
            }}
          />
        )}

        <Group
          id="main"
          groupRef={mainRef}
          orientation={isNarrow ? "vertical" : "horizontal"}
          defaultLayout={session.initialLayouts.main}
          onLayoutChanged={(sizes) => {
            if (sizes.editors > 0) editorsSize.current = sizes.editors
            session.saveLayout("main", sizes)
          }}
          className="min-h-0 flex-1"
        >
          <Panel
            id="editors"
            defaultSize="50%"
            minSize={isNarrow ? 160 : 280}
            collapsible
            onResize={({ asPercentage }) =>
              setIsPreviewMaximized(asPercentage === 0)
            }
          >
            <Group
              id="editor-stack"
              groupRef={stack.groupRef}
              elementRef={stack.elementRef}
              orientation="vertical"
              defaultLayout={session.initialLayouts.editors}
              onLayoutChanged={(sizes) => {
                stack.onLayoutChanged(sizes)
                session.saveLayout("editors", sizes)
              }}
            >
              {PANES.flatMap((pane, index) => [
                index > 0 && (
                  <ResizeHandle
                    key={`${pane}-handle`}
                    label={`Resize ${PANE_LABELS[pane]}`}
                  />
                ),
                <Panel
                  key={pane}
                  id={pane}
                  collapsible
                  collapsedSize={HEADER_HEIGHT}
                  minSize={
                    isNarrow ? MIN_NARROW_EDITOR_HEIGHT : MIN_PANE_HEIGHT
                  }
                  onResize={({ inPixels }) =>
                    stack.onPaneResize(pane, inPixels)
                  }
                >
                  <EditorPane
                    pane={pane}
                    label={PANE_LABELS[pane]}
                    language={pane === "script" ? state.language : undefined}
                    problems={state.problems[pane]}
                    formatError={state.formatErrors[pane]}
                    isCollapsed={stack.collapsed[pane]}
                    isMaximized={stack.maximized === pane}
                    onToggleCollapsed={() => stack.toggleCollapsed(pane)}
                    onToggleMaximized={() => stack.toggleMaximized(pane)}
                    onShow={() => {
                      if (stack.collapsed[pane]) runCommand({ focus: pane })
                    }}
                  />
                </Panel>,
              ])}
            </Group>
          </Panel>

          <ResizeHandle label="Resize editors" />

          <Panel id="output" defaultSize="50%" minSize={isNarrow ? 160 : 280}>
            <Group
              id="output-stack"
              orientation="vertical"
              defaultLayout={session.initialLayouts.output}
              onLayoutChanged={(sizes) => session.saveLayout("output", sizes)}
            >
              <Panel id="preview" defaultSize="72%" minSize={MIN_PANE_HEIGHT}>
                <PreviewPane
                  state={state}
                  isMaximized={isPreviewMaximized}
                  onToggleMaximized={() =>
                    setPreviewMaximized(!isPreviewMaximized)
                  }
                />
              </Panel>
              <ResizeHandle label="Resize console" />
              <Panel
                id="console"
                panelRef={consoleRef}
                defaultSize="28%"
                collapsible
                collapsedSize={HEADER_HEIGHT}
                minSize={MIN_PANE_HEIGHT}
                onResize={({ inPixels }) =>
                  setIsConsoleCollapsed(inPixels <= HEADER_HEIGHT + 1)
                }
              >
                <ConsolePane
                  entries={state.entries}
                  language={state.language}
                  isCollapsed={isConsoleCollapsed}
                  onToggleCollapsed={toggleConsole}
                />
              </Panel>
            </Group>
          </Panel>
        </Group>
      </div>

      <ShortcutsDialog
        isOpen={dialog === "shortcuts"}
        onOpenChange={(isOpen) => setDialog(isOpen ? "shortcuts" : null)}
        onClosed={() => {
          if (!isPaletteNext.current) return
          isPaletteNext.current = false
          openPalette()
        }}
      />
      <LibrariesDialog
        enabled={state.libraries}
        isOpen={dialog === "libraries"}
        onOpenChange={(isOpen) => setDialog(isOpen ? "libraries" : null)}
      />
      <ClearDialog
        isOpen={dialog === "clear"}
        onOpenChange={(isOpen) => setDialog(isOpen ? "clear" : null)}
        onConfirm={() => {
          session.clearCode()
          setDialog(null)
        }}
      />
      <KeepDialog
        isOpen={dialog === "keep"}
        onOpenChange={(isOpen) => setDialog(isOpen ? "keep" : null)}
        onConfirm={() => {
          session.keepShared()
          setDialog(null)
        }}
      />
      <ShareDialog
        link={sharedLink}
        isOpen={dialog === "share"}
        onOpenChange={(isOpen) => setDialog(isOpen ? "share" : null)}
      />
    </TooltipProvider>
  )
}
