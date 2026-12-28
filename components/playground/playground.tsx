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
import { monaco } from "@/lib/playground/monaco"
import {
  getShortcut,
  session,
  type SessionCommand,
} from "@/lib/playground/session"
import { PANES, type PaneId } from "@/lib/playground/workspace"

import { ConsolePane } from "./console-pane"
import { EditorPane } from "./editor-pane"
import { PreviewPane } from "./preview-pane"
import { ResizeHandle } from "./resize-handle"
import { Toolbar } from "./toolbar"
import { HEADER_HEIGHT, useEditorStack } from "./use-editor-stack"

const PANE_LABELS: Record<PaneId, string> = {
  html: "HTML",
  css: "CSS",
  script: "Script",
}
const MIN_PANE_HEIGHT = 96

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

  function setPreviewMaximized(isMaximized: boolean) {
    const editors = isMaximized ? 0 : editorsSize.current
    mainRef.current?.setLayout({ editors, output: 100 - editors })
  }

  function toggleConsole() {
    if (isConsoleCollapsed) consoleRef.current?.expand()
    else consoleRef.current?.collapse()
  }

  function runCommand(command: SessionCommand) {
    if (command === "run") void session.run()
    else if (command === "format") void session.format()
    else if (command === "toggleConsole") toggleConsole()
    else if (command === "toggleTheme") setTheme(isDark ? "light" : "dark")
    else {
      if (isPreviewMaximized) setPreviewMaximized(false)
      stack.show(command.focus)
      session.focusEditor(command.focus)
    }
  }

  const onCommand = useEffectEvent(runCommand)
  const onOpenPalette = useEffectEvent(() => {
    if (isPreviewMaximized) setPreviewMaximized(false)
    // Editors measure themselves after the layout change has been painted.
    requestAnimationFrame(() => session.openPalette())
  })

  useEffect(() => {
    session.onCommand = (command) => onCommand(command)

    // Capturing, so these win over the editor's own shortcuts.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "F1") {
        event.preventDefault()
        event.stopPropagation()
        onOpenPalette()
        return
      }
      const command = getShortcut(event)
      if (!command) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) onCommand(command)
    }
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true })
    }
  }, [])

  useEffect(() => {
    monaco.editor.setTheme(isDark ? "playground-dark" : "playground-light")
  }, [isDark])

  return (
    <TooltipProvider delay={500}>
      {/* The iframe would otherwise swallow the pointer partway through a drag. */}
      <div className="flex h-dvh flex-col overflow-hidden has-data-[separator=active]:[&_iframe]:pointer-events-none">
        <Toolbar
          state={state}
          isDark={isDark}
          onRun={() => runCommand("run")}
          onFormat={() => runCommand("format")}
          onToggleTheme={() => runCommand("toggleTheme")}
        />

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
                  minSize={MIN_PANE_HEIGHT}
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
    </TooltipProvider>
  )
}
