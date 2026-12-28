import { XIcon } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { session } from "@/lib/playground/session"
import { hasSavedCode } from "@/lib/playground/workspace"

import { IconButton } from "./icon-button"

function Banner({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-3 border-b bg-muted/50 py-1.5 pr-3 pl-3 text-xs"
    >
      <p className="mr-auto text-pretty">{text}</p>
      {children}
    </div>
  )
}

/** Explains that the code on screen came from a link, or that it couldn't. */
export function SharedBanner({
  shared,
  onKeep,
}: {
  shared: "viewing" | "broken"
  onKeep: () => void
}) {
  const [hasOwnCode] = useState(hasSavedCode)

  if (shared === "broken") {
    return (
      <Banner text="That share link is incomplete or damaged, so its code couldn't be opened. Try copying the whole link again.">
        <IconButton label="Dismiss" onClick={() => session.dismissBrokenLink()}>
          <XIcon />
        </IconButton>
      </Banner>
    )
  }
  return (
    <Banner
      text={
        hasOwnCode
          ? "You're viewing shared code. Your own code is still saved, and changes here won't be unless you keep them."
          : "You're viewing shared code. Changes here won't be saved unless you keep them."
      }
    >
      <div className="flex shrink-0 gap-1 max-sm:flex-col-reverse">
        <Button size="xs" variant="ghost" onClick={() => session.leaveShared()}>
          {hasOwnCode ? "Back to my code" : "Start fresh"}
        </Button>
        <Button size="xs" variant="outline" onClick={onKeep}>
          Keep this code
        </Button>
      </div>
    </Banner>
  )
}
