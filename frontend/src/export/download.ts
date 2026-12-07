export function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export function safeFilename(name: string): string {
  return (name.trim() || 'untitled').replace(/[^\w\d-]+/g, '-').slice(0, 60)
}
