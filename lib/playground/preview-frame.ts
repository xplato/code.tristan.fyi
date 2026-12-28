import type { PreviewCommand, PreviewMessage } from "./protocol"

const SANDBOX = [
  "allow-downloads",
  "allow-forms",
  "allow-modals",
  "allow-pointer-lock",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-scripts",
  // Never add allow-same-origin: it would hand the code in the preview full
  // access to the playground's page and storage.
].join(" ")

/** How long the old preview may cover for one that's still loading. */
const SWAP_TIMEOUT = 600
const PING_INTERVAL = 1_000
const PING_TIMEOUT = 3_000

/**
 * Owns the preview iframe. Each run gets a new iframe, loaded underneath the
 * old one and revealed once it's ready, so reloads don't flash white.
 */
export class PreviewFrame {
  private visible: HTMLIFrameElement | null = null
  private loading: HTMLIFrameElement | null = null
  private swapTimer = 0
  private pingSentAt: number | null = null
  private isResponsive = true
  private readonly pingTimer: number

  constructor(
    private readonly container: HTMLElement,
    private readonly onMessage: (message: PreviewMessage) => void,
    private readonly onResponsiveChange: (isResponsive: boolean) => void
  ) {
    window.addEventListener("message", this.handleMessage)
    this.pingTimer = window.setInterval(this.checkResponsive, PING_INTERVAL)
  }

  load(source: string) {
    // A hung page can block a new one in the same process, so drop it first.
    if (this.isResponsive) this.loading?.remove()
    else this.clear()
    window.clearTimeout(this.swapTimer)

    const frame = document.createElement("iframe")
    frame.title = "Preview"
    frame.setAttribute("sandbox", SANDBOX)
    frame.allow = "autoplay; clipboard-write; fullscreen"
    frame.srcdoc = source

    this.setResponsive()
    // Counts as the first ping, answered by the runtime's boot message. A script
    // that never yields keeps even that from being delivered.
    this.pingSentAt = performance.now()
    this.loading = frame
    this.container.prepend(frame)
    this.swapTimer = window.setTimeout(this.reveal, SWAP_TIMEOUT)
  }

  post(command: PreviewCommand) {
    // The preview's origin is opaque, so "*" is the only target that matches.
    this.current?.contentWindow?.postMessage(command, "*")
  }

  clear() {
    window.clearTimeout(this.swapTimer)
    this.visible?.remove()
    this.loading?.remove()
    this.visible = null
    this.loading = null
    this.setResponsive()
  }

  dispose() {
    this.clear()
    window.clearInterval(this.pingTimer)
    window.removeEventListener("message", this.handleMessage)
  }

  private get current() {
    return this.loading ?? this.visible
  }

  private reveal = () => {
    if (!this.loading) return
    window.clearTimeout(this.swapTimer)
    this.visible?.remove()
    this.visible = this.loading
    this.loading = null
  }

  private handleMessage = (event: MessageEvent<PreviewMessage>) => {
    if (!this.current || event.source !== this.current.contentWindow) return
    this.setResponsive()
    if (event.data.type === "ready") this.reveal()
    this.onMessage(event.data)
  }

  private checkResponsive = () => {
    if (!this.current || document.visibilityState === "hidden") {
      this.pingSentAt = null
    } else if (this.pingSentAt === null) {
      this.pingSentAt = performance.now()
      this.post({ type: "ping" })
    } else if (
      this.isResponsive &&
      performance.now() - this.pingSentAt > PING_TIMEOUT
    ) {
      this.isResponsive = false
      this.onResponsiveChange(false)
    }
  }

  private setResponsive() {
    this.pingSentAt = null
    if (this.isResponsive) return
    this.isResponsive = true
    this.onResponsiveChange(true)
  }
}
