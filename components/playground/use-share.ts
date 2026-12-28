import { useEffect, useRef, useState } from "react"

import { session } from "@/lib/playground/session"

/** Past this many characters, some apps cut links off. */
const LONG_LINK = 8000

export type SharedLink = { url: string; isCopied: boolean }

/** Takes a promise because Safari only allows copying right as you click. */
async function copyText(text: Promise<string>) {
  try {
    const blob = text.then((value) => new Blob([value], { type: "text/plain" }))
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })])
    return true
  } catch {
    return false
  }
}

export function useShare() {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** Copies a link, and returns it if there's something to tell the user. */
  async function share(): Promise<SharedLink | null> {
    const link = session.createLink()
    const isCopied = await copyText(link)
    const url = await link
    if (isCopied) {
      setIsCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setIsCopied(false), 2000)
    }
    return isCopied && url.length <= LONG_LINK ? null : { url, isCopied }
  }

  return { isCopied, share }
}
