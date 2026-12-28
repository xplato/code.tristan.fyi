import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { ENTER, withAlt, withMod } from "./keys"

const SHORTCUTS: [keys: string, action: string][] = [
  [withMod(ENTER), "Run"],
  [withMod("S"), "Format with Prettier"],
  [withMod("P"), "Expand or restore the focused pane"],
  [withMod("J"), "Toggle console"],
  [withAlt("1"), "Focus HTML"],
  [withAlt("2"), "Focus CSS"],
  [withAlt("3"), "Focus script"],
  ["?", "All commands"],
  ["F1", "All commands, while typing"],
]

export function ShortcutsDialog({
  isOpen,
  onOpenChange,
  onClosed,
}: {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  /** Called once it's gone and focus is back where it was. */
  onClosed: () => void
}) {
  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isNowOpen) => {
        if (!isNowOpen) onClosed()
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-3">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys} className="contents">
              <dt className="text-muted-foreground">{action}</dt>
              <dd className="text-right">
                <kbd className="font-mono text-xs">{keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
