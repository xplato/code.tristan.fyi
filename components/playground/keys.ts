const isMac = /mac|iphone|ipad/i.test(navigator.platform)

/** How to write a shortcut on this computer. */
export const withMod = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`)
export const withAlt = (key: string) => (isMac ? `⌥${key}` : `Alt+${key}`)
export const ENTER = isMac ? "↵" : "Enter"
