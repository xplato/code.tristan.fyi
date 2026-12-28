import { useRef, useState } from "react"
import { useGroupRef } from "react-resizable-panels"

import { PANES, type PaneId, type PanelSizes } from "@/lib/playground/workspace"

export const HEADER_HEIGHT = 36

/**
 * Collapsing and maximizing for the stacked editors. A pane counts as
 * maximized when it's the only one open, however it got that way.
 */
export function useEditorStack() {
  const groupRef = useGroupRef()
  const elementRef = useRef<HTMLDivElement>(null)
  const [collapsed, setCollapsed] = useState<Record<PaneId, boolean>>({
    html: false,
    css: false,
    script: false,
  })
  /** Relative sizes to give panes when they open again. */
  const openSizes = useRef<PanelSizes>({})
  const beforeMaximize = useRef<PaneId[]>([...PANES])

  const open = PANES.filter((pane) => !collapsed[pane])
  const maximized = open.length === 1 ? open[0] : null

  function setOpen(panes: PaneId[]) {
    const height = elementRef.current?.clientHeight
    if (!height || !groupRef.current) return
    const header = (HEADER_HEIGHT / height) * 100
    const available = 100 - header * (PANES.length - panes.length)
    const weight = (pane: PaneId) => openSizes.current[pane] ?? 1
    const totalWeight = panes.reduce((sum, pane) => sum + weight(pane), 0)
    groupRef.current.setLayout(
      Object.fromEntries(
        PANES.map((pane) => [
          pane,
          panes.includes(pane)
            ? (available * weight(pane)) / totalWeight
            : header,
        ])
      )
    )
  }

  return {
    groupRef,
    elementRef,
    collapsed,
    maximized,

    onPaneResize(pane: PaneId, height: number) {
      const isCollapsed = height <= HEADER_HEIGHT + 1
      setCollapsed((current) =>
        current[pane] === isCollapsed
          ? current
          : { ...current, [pane]: isCollapsed }
      )
    },

    onLayoutChanged(sizes: PanelSizes) {
      // Sizes from a maximized layout wouldn't be useful to go back to.
      const height = elementRef.current?.clientHeight ?? 0
      const isOpen = (pane: PaneId) =>
        (sizes[pane] / 100) * height > HEADER_HEIGHT + 1
      if (PANES.filter(isOpen).length < 2) return
      for (const pane of PANES) {
        if (isOpen(pane)) openSizes.current[pane] = sizes[pane]
      }
    },

    toggleCollapsed(pane: PaneId) {
      setOpen(
        collapsed[pane]
          ? PANES.filter((item) => item === pane || !collapsed[item])
          : open.filter((item) => item !== pane)
      )
    },

    toggleMaximized(pane: PaneId) {
      if (maximized === pane) {
        const previous = beforeMaximize.current
        setOpen(previous.length > 1 ? previous : [...PANES])
      } else {
        if (!maximized) beforeMaximize.current = open
        setOpen([pane])
      }
    },

    /** Opens a pane, taking over from the maximized one like a tab would. */
    show(pane: PaneId) {
      if (!collapsed[pane]) return
      setOpen(
        maximized
          ? [pane]
          : PANES.filter((item) => item === pane || !collapsed[item])
      )
    },
  }
}
