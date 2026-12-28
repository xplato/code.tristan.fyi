// Runs inside the sandboxed preview before any of the user's code. It is
// imported as text, so it can't use imports, and must never contain a closing
// script tag. The config placeholder is filled in with a RuntimeConfig (see
// protocol.ts), and must appear only once.
;(function () {
  const config = __CONFIG__
  const send = (message) => parent.postMessage(message, config.origin)

  document.currentScript.remove()
  send({ type: "boot" })

  // --- Script ----------------------------------------------------------------

  // A blob URL rather than an inline script, because Safari hides the details of
  // errors in those. Writing it to the page makes it deferred like any other: it
  // runs once the HTML is parsed, and DOMContentLoaded waits for it. The URL is
  // never revoked, because Safari would hide the details of any later errors.
  const scriptUrl = URL.createObjectURL(
    new Blob([config.script], { type: "text/javascript" })
  )
  const scriptKind = config.isModule ? 'type="module"' : "defer"
  document.write(
    `<script ${scriptKind} crossorigin src="${scriptUrl}"><\/script>`
  )
  const scriptElement = document.querySelector(`script[src="${scriptUrl}"]`)

  const renameScript = (text) => text?.replaceAll(scriptUrl, config.scriptName)

  // --- Console ---------------------------------------------------------------

  // Values are copied when they're logged, so later changes don't show up in the
  // console. Past these limits they're only read once somebody expands them.
  const SNAPSHOT_DEPTH = 3
  const SNAPSHOT_SIZE = 500
  const MAX_ENTRIES = 100
  const MAX_DEFERRED = 5_000
  const MAX_TEXT = 10_000
  const MAX_LOGS_PER_TASK = 1_000

  function clip(text, max) {
    return text.length > max ? text.slice(0, max) + "…" : text
  }

  function typeName(value) {
    const prototype = Object.getPrototypeOf(value)
    if (prototype === null) return "Object"
    return prototype.constructor?.name || "Object"
  }

  /** A short, single-line rendering used inside object previews. */
  function brief(value) {
    if (typeof value === "string") return JSON.stringify(clip(value, 60))
    if (typeof value === "function") return "ƒ"
    if (typeof value === "bigint") return value + "n"
    if (typeof value !== "object" || value === null) return String(value)
    if (Array.isArray(value)) return `Array(${value.length})`
    if (value instanceof Element) return `<${value.localName}>`
    const name = typeName(value)
    return name === "Object" ? "{…}" : name
  }

  function describeElement(element) {
    const html = element.cloneNode(false).outerHTML
    const closing = `</${element.localName}>`
    return element.childNodes.length && html.endsWith(closing)
      ? html.slice(0, -closing.length) + "…" + closing
      : html
  }

  const deferred = new Map()
  let lastHandle = 0

  /** Returns `node` with a handle for what `resolve` will replace it with. */
  function defer(node, resolve) {
    if (deferred.size >= MAX_DEFERRED) {
      deferred.delete(deferred.keys().next().value)
    }
    deferred.set(++lastHandle, resolve)
    return { ...node, handle: lastHandle }
  }

  function toEntry(key, { get, value }, owner) {
    if (!get) return { key, read: () => value }
    // The browser's own getters are safe to call. The user's might do anything.
    const isNative = /\[native code\]\s*\}$/.test(
      Function.prototype.toString.call(get)
    )
    return { key, read: () => get.call(owner), isUnread: !isNative }
  }

  function listEntries(value) {
    if (value instanceof Map) {
      return Array.from(value, ([key, item]) => ({
        key: brief(key),
        read: () => item,
      }))
    }
    if (value instanceof Set) {
      return Array.from(value, (item, index) => ({
        key: String(index),
        read: () => item,
      }))
    }
    const entries = Object.keys(value).map((key) =>
      toEntry(key, Object.getOwnPropertyDescriptor(value, key), value)
    )
    // DOM objects keep most of their properties in getters on their prototypes.
    const seen = new Set(entries.map(({ key }) => key))
    let prototype = Object.getPrototypeOf(value)
    while (prototype && prototype !== Object.prototype) {
      const descriptors = Object.getOwnPropertyDescriptors(prototype)
      for (const [key, descriptor] of Object.entries(descriptors)) {
        if (!descriptor.enumerable || !descriptor.get || seen.has(key)) continue
        seen.add(key)
        entries.push(toEntry(key, descriptor, value))
      }
      prototype = Object.getPrototypeOf(prototype)
    }
    return entries
  }

  function previewEntry({ read, isUnread }) {
    if (isUnread) return "(…)"
    try {
      return brief(read())
    } catch (error) {
      return `[${error.name}]`
    }
  }

  function serializeEntries(all, depth, budget) {
    const entries = all.slice(0, MAX_ENTRIES).map(({ key, read, isUnread }) => {
      if (isUnread) {
        const unread = { kind: "keyword", text: "(…)" }
        return [key, defer(unread, () => serialize(read()))]
      }
      try {
        return [key, serialize(read(), depth + 1, budget)]
      } catch (error) {
        return [key, { kind: "keyword", text: `[${error.name}]` }]
      }
    })
    const rest = all.slice(MAX_ENTRIES)
    if (rest.length > 0) {
      const node = { kind: "keyword", text: `${rest.length} more` }
      const resolve = () => ({
        ...node,
        entries: serializeEntries(rest, 0, { left: SNAPSHOT_SIZE }),
      })
      entries.push(["…", defer(node, resolve)])
    }
    return entries
  }

  function serializeObject(value, depth, budget) {
    const isList =
      Array.isArray(value) ||
      (ArrayBuffer.isView(value) && !(value instanceof DataView))
    const isCollection = value instanceof Map || value instanceof Set
    const all = listEntries(value)
    const name = typeName(value)

    const parts = all.slice(0, 5).map((entry) => {
      const text = previewEntry(entry)
      if (isList || value instanceof Set) return text
      return value instanceof Map
        ? `${entry.key} => ${text}`
        : `${entry.key}: ${text}`
    })
    if (all.length > parts.length) parts.push("…")

    let text
    if (isList) {
      const prefix = name === "Array" ? "" : name
      text = `${prefix}(${value.length}) [${parts.join(", ")}]`
    } else {
      const prefix = isCollection
        ? `${name}(${value.size}) `
        : name === "Object"
          ? ""
          : `${name} `
      text = `${prefix}{${parts.join(", ")}}`
    }

    const node = { kind: "object", text }
    if (all.length === 0) return node
    if (depth >= SNAPSHOT_DEPTH || budget.left <= 0) {
      return defer(node, () => serialize(value))
    }
    return { ...node, entries: serializeEntries(all, depth, budget) }
  }

  function serialize(value, depth = 0, budget = { left: SNAPSHOT_SIZE }) {
    budget.left -= 1
    try {
      switch (typeof value) {
        case "string":
          return { kind: "string", text: clip(value, MAX_TEXT) }
        case "number":
          return {
            kind: "number",
            text: Object.is(value, -0) ? "-0" : `${value}`,
          }
        case "bigint":
          return { kind: "number", text: value + "n" }
        case "boolean":
        case "undefined":
          return { kind: "keyword", text: String(value) }
        case "symbol":
          return { kind: "symbol", text: String(value) }
        case "function": {
          const isClass = /^class\b/.test(
            Function.prototype.toString.call(value)
          )
          const name = value.name || "(anonymous)"
          return {
            kind: "function",
            text: isClass ? `class ${name}` : `ƒ ${name}()`,
          }
        }
      }
      if (value === null) return { kind: "keyword", text: "null" }
      if (value instanceof Error || value instanceof DOMException) {
        return {
          kind: "error",
          text: clip(`${value.name}: ${value.message}`, MAX_TEXT),
        }
      }
      if (value instanceof Element) {
        return { kind: "element", text: clip(describeElement(value), 500) }
      }
      if (value instanceof Date || value instanceof RegExp) {
        return { kind: "object", text: String(value) }
      }
      return serializeObject(value, depth, budget)
    } catch {
      // Cross-origin windows and revoked proxies throw on any access.
      return { kind: "keyword", text: "[Inaccessible object]" }
    }
  }

  function expand(handle) {
    const resolve = deferred.get(handle)
    let value = null
    try {
      if (resolve) value = resolve()
    } catch (error) {
      value = serialize(error)
    }
    send({ type: "expanded", handle, value })
  }

  /** Applies %s-style placeholders. %c styles are dropped. */
  function formatArguments(args) {
    if (typeof args[0] !== "string" || !args[0].includes("%")) return args
    const rest = args.slice(1)
    const text = args[0].replace(/%([sdifoOc%])/g, (match, type) => {
      if (type === "%") return "%"
      if (rest.length === 0) return match
      const value = rest.shift()
      if (type === "c") return ""
      if (type === "d" || type === "i") return String(Math.trunc(Number(value)))
      if (type === "f") return String(Number(value))
      return typeof value === "object" ? serialize(value).text : String(value)
    })
    return [text, ...rest]
  }

  let logsThisTask = 0

  function report(level, values, location) {
    if (logsThisTask === 0) setTimeout(() => (logsThisTask = 0))
    logsThisTask += 1
    if (logsThisTask > MAX_LOGS_PER_TASK) return
    if (logsThisTask === MAX_LOGS_PER_TASK) {
      level = "warn"
      values = ["Too many messages at once. The rest were skipped."]
    }
    send({
      type: "console",
      level,
      values: values.map((value) => serialize(value)),
      location,
    })
  }

  for (const level of ["debug", "log", "info", "warn", "error"]) {
    const original = console[level]
    console[level] = function (...args) {
      // Advice for real sites, which would repeat on every run.
      if (/^The browser build of Tailwind CSS/.test(args[0])) return
      report(level, formatArguments(args), {
        stack: renameScript(new Error().stack),
      })
      original.apply(console, args)
    }
  }
  console.dir = (value) => console.log(value)
  console.table = (value) => console.log(value)
  console.assert = (condition, ...args) => {
    if (!condition) console.error("Assertion failed:", ...args)
  }
  const clear = console.clear
  console.clear = () => {
    deferred.clear()
    send({ type: "clear" })
    clear.call(console)
  }

  // --- Errors ----------------------------------------------------------------

  function reportUncaught(prefix, error, fallback, location) {
    const value = serialize(error ?? fallback)
    send({
      type: "console",
      level: "error",
      values: [{ kind: "error", text: `${prefix} ${value.text}` }],
      location: { stack: renameScript(error?.stack), ...location },
    })
  }

  addEventListener(
    "error",
    (event) => {
      if (event instanceof ErrorEvent) {
        if (!event.error && event.message === "Script error.") {
          report(
            "error",
            ["A script in the HTML failed. Safari hides why."],
            {}
          )
          return
        }
        reportUncaught("Uncaught", event.error, event.message, {
          file: renameScript(event.filename),
          line: event.lineno,
          column: event.colno,
        })
        return
      }
      const element = event.target
      if (element === scriptElement) {
        const names = config.imports.join(", ")
        report("error", [`Couldn't load an import. Check: ${names}`], {})
      } else if (element instanceof Element) {
        const url = element.getAttribute("src") ?? element.getAttribute("href")
        if (url) {
          report("error", [`Couldn't load <${element.localName}>: ${url}`], {})
        }
      }
    },
    true
  )

  addEventListener("unhandledrejection", (event) => {
    reportUncaught("Uncaught (in promise)", event.reason, "undefined", {})
  })

  // --- Storage ---------------------------------------------------------------

  // The sandbox gives this page an opaque origin, where touching the real
  // storage throws. The playground keeps this copy alive between runs.
  function createStorage(area) {
    const items = new Map(Object.entries(config.storage[area]))
    const sync = () =>
      send({ type: "storage", area, data: Object.fromEntries(items) })
    const methods = {
      getItem: (key) => items.get(String(key)) ?? null,
      setItem: (key, value) => {
        items.set(String(key), String(value))
        sync()
      },
      removeItem: (key) => {
        if (items.delete(String(key))) sync()
      },
      clear: () => {
        items.clear()
        sync()
      },
      key: (index) => [...items.keys()][index] ?? null,
    }
    return new Proxy(
      {},
      {
        get: (_, key) =>
          key === "length" ? items.size : (methods[key] ?? items.get(key)),
        set: (_, key, value) => {
          methods.setItem(key, value)
          return true
        },
        has: (_, key) => key in methods || items.has(key),
        deleteProperty: (_, key) => {
          methods.removeItem(key)
          return true
        },
        ownKeys: () => [...items.keys()],
        getOwnPropertyDescriptor: (_, key) =>
          items.has(key)
            ? {
                value: items.get(key),
                writable: true,
                enumerable: true,
                configurable: true,
              }
            : undefined,
      }
    )
  }

  for (const area of ["local", "session"]) {
    Object.defineProperty(window, `${area}Storage`, {
      value: createStorage(area),
      configurable: true,
    })
  }

  // --- Color scheme ----------------------------------------------------------

  // The CSS and HTML are rewritten the same way before they get here.
  if (config.colorScheme) {
    const matchMedia = window.matchMedia
    window.matchMedia = (query) =>
      matchMedia.call(
        window,
        String(query).replace(
          /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/gi,
          (_, scheme) =>
            scheme.toLowerCase() === config.colorScheme
              ? "(min-width: 0)"
              : "(max-width: 0)"
        )
      )
  }

  // --- Navigation ------------------------------------------------------------

  // Relative URLs resolve against the playground, so following one would load
  // the playground inside its own preview.
  addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest("a")
    if (!link || event.defaultPrevented || !link.hasAttribute("href")) return
    const href = link.getAttribute("href")
    if (href.startsWith("#")) {
      event.preventDefault()
      location.hash = href
    } else if (/^https?:$/.test(link.protocol)) {
      if (link.origin === config.origin) {
        event.preventDefault()
        report("info", [`Link to ${href} (the preview has only one page)`], {})
      } else {
        link.target = "_blank"
      }
    }
  })

  addEventListener("submit", (event) => {
    const form = event.target
    const method = event.submitter?.formMethod || form.method
    const action = event.submitter?.formAction || form.action
    if (event.defaultPrevented || method === "dialog") return
    if (/^https?:/.test(action) && !action.startsWith(config.origin)) return
    event.preventDefault()
    const data = Object.fromEntries(new FormData(form, event.submitter))
    report("info", ["Form submitted:", data], {})
  })

  // Has to match getShortcut in session.ts, which decides what each one does.
  function isShortcut({ key, code, altKey, ctrlKey, metaKey, target }) {
    const mod = ctrlKey || metaKey
    if (key === "F1") return true
    if (key === "?") {
      const typing = "input, textarea, select, [contenteditable]"
      return !mod && !altKey && !target.closest?.(typing)
    }
    return altKey
      ? !mod && /^Digit[1-3]$/.test(code)
      : mod && ["enter", "s", "j", "p"].includes(key.toLowerCase())
  }

  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || !isShortcut(event)) return
    event.preventDefault()
    const { key, code, altKey, ctrlKey, metaKey, shiftKey } = event
    send({
      type: "shortcut",
      keys: { key, code, altKey, ctrlKey, metaKey, shiftKey },
    })
  })

  // --- Lifecycle -------------------------------------------------------------

  const getStyle = () => document.querySelector("style[data-playground]")

  addEventListener("message", (event) => {
    if (event.source !== parent) return
    event.stopImmediatePropagation()
    if (event.data.type === "ping") send({ type: "pong" })
    if (event.data.type === "expand") expand(event.data.handle)
    if (event.data.type === "css") {
      const style = getStyle()
      if (style) style.textContent = event.data.css
    }
  })

  // Last in <head>, so the CSS pane wins over stylesheets linked in the HTML.
  // The document becomes "interactive" just before deferred scripts run.
  document.addEventListener(
    "readystatechange",
    () => {
      const style = getStyle()
      if (style) document.head.append(style)
    },
    { once: true }
  )

  document.addEventListener("DOMContentLoaded", () => {
    scriptElement.remove()
    // After the user's own DOMContentLoaded handlers.
    setTimeout(() => send({ type: "ready" }))
  })
})()
