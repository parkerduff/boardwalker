// Undefined means invalid input. Null explicitly clears a previously saved link.
export function productUrl(value: unknown): string | null | undefined {
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text) return null
  if (text.length > 2000 || !/^https?:\/\//i.test(text)) return undefined
  try {
    const url = new URL(text)
    if (url.username || url.password || url.href.length > 2000) return undefined
    return url.href
  } catch {
    return undefined
  }
}
