import { useRef } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { withMod } from "./keys"
import type { SharedLink } from "./use-share"

/** Shown when copying a link didn't work, or the link might not. */
export function ShareDialog({
  link,
  isOpen,
  onOpenChange,
}: {
  link: SharedLink | null
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  if (!link) return null

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent initialFocus={inputRef}>
        <DialogHeader>
          <DialogTitle>
            {link.isCopied ? "Link copied, but it's long" : "Share link"}
          </DialogTitle>
          <DialogDescription>
            {link.isCopied
              ? `Your code is stored in the link itself, which makes this one ${link.url.length.toLocaleString()} characters. Some apps cut long links off, so try it once you've sent it.`
              : `Your browser didn't allow copying, so press ${withMod("C")} to copy the link yourself.`}
          </DialogDescription>
        </DialogHeader>
        <input
          ref={inputRef}
          readOnly
          aria-label="Share link"
          value={link.url}
          onFocus={(event) => event.target.select()}
          className="h-9 w-full min-w-0 rounded-3xl bg-input/50 px-3 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        />
      </DialogContent>
    </Dialog>
  )
}
