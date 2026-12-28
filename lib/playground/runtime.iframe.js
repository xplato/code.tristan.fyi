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

  const MAX_DEPTH = 4
  const MAX_ENTRIES = 100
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

  /** Lists [key, value, isGetter] without ever calling user-defined getters. */
  function listEntries(value) {
    if (value instanceof Map) {
      return Array.from(value, ([key, item]) => [brief(key), item, false])
    }
    if (value instanceof Set) {
      return Array.from(value, (item, index) => [String(index), item, false])
    }
    return Object.keys(value).map((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      return descriptor?.get
        ? [key, undefined, true]
        : [key, descriptor?.value, false]
    })
  }

  function serializeObject(value, depth, ancestors) {
    const isList =
      Array.isArray(value) ||
      (ArrayBuffer.isView(value) && !(value instanceof DataView))
    const isCollection = value instanceof Map || value instanceof Set
    const all = listEntries(value)
    const name = typeName(value)

    const parts = all.slice(0, 5).map(([key, item, isGetter]) => {
      const text = isGetter ? "(…)" : brief(item)
      if (isList || value instanceof Set) return text
      return value instanceof Map ? `${key} => ${text}` : `${key}: ${text}`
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

    if (depth >= MAX_DEPTH || all.length === 0) return { kind: "object", text }

    const nested = [...ancestors, value]
    const entries = all
      .slice(0, MAX_ENTRIES)
      .map(([key, item, isGetter]) => [
        key,
        isGetter
          ? { kind: "keyword", text: "(…)" }
          : serialize(item, depth + 1, nested),
      ])
    if (all.length > MAX_ENTRIES) {
      entries.push([
        "…",
        { kind: "keyword", text: `${all.length - MAX_ENTRIES} more` },
      ])
    }
    return { kind: "object", text, entries }
  }

  function serialize(value, depth = 0, ancestors = []) {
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
      if (ancestors.includes(value)) {
        return { kind: "keyword", text: "[Circular]" }
      }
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
      return serializeObject(value, depth, ancestors)
    } catch {
      // Cross-origin windows and revoked proxies throw on any access.
      return { kind: "keyword", text: "[Inaccessible object]" }
    }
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

  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.shiftKey) return
    const mod = event.metaKey || event.ctrlKey
    const isShortcut = event.altKey
      ? !mod && /^Digit[1-3]$/.test(event.code)
      : mod && ["enter", "s", "j"].includes(event.key.toLowerCase())
    if (!isShortcut) return
    event.preventDefault()
    send({
      type: "shortcut",
      key: event.key,
      code: event.code,
      alt: event.altKey,
    })
  })

  // --- Lifecycle -------------------------------------------------------------

  const getStyle = () => document.querySelector("style[data-playground]")

  addEventListener("message", (event) => {
    if (event.source !== parent) return
    event.stopImmediatePropagation()
    if (event.data.type === "ping") send({ type: "pong" })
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
