"use client"

import dynamic from "next/dynamic"

/** Holds the playground's shape while the editor downloads. */
function PlaygroundSkeleton() {
  const header = <div className="h-9 bg-card" />
  return (
    <div className="flex h-dvh flex-col" role="status" aria-label="Loading">
      <div className="flex h-12 shrink-0 items-center border-b bg-card px-3 font-mono text-sm font-medium">
        code<span className="text-muted-foreground">.tristan.fyi</span>
      </div>
      <div className="grid min-h-0 flex-1 divide-x max-md:grid-rows-2 max-md:divide-x-0 max-md:divide-y md:grid-cols-2">
        <div className="grid grid-rows-3 divide-y">
          <div>{header}</div>
          <div>{header}</div>
          <div>{header}</div>
        </div>
        <div>{header}</div>
      </div>
    </div>
  )
}

// Monaco reads `window` as soon as it's imported, so this can't be prerendered.
export const Playground = dynamic(() => import("./playground"), {
  ssr: false,
  loading: PlaygroundSkeleton,
})
