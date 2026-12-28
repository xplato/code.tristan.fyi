import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  devIndicators: false,
  output: "export",
  turbopack: {
    rules: {
      // Code that runs inside the preview iframe, imported as a string.
      "*.iframe.js": { type: "text" },
    },
  },
}

export default nextConfig
