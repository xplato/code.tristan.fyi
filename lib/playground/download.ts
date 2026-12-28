/** Saves each file separately, one after another. */
export async function downloadFiles(files: { name: string; text: string }[]) {
  for (const { name, text } of files) {
    const url = URL.createObjectURL(new Blob([text]))
    const link = document.createElement("a")
    link.href = url
    link.download = name
    link.click()
    // Safari drops downloads that start at the same moment.
    await new Promise((resolve) => setTimeout(resolve, 250))
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}
