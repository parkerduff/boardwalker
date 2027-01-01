/** Read one web link from pasted text. Apps often share a link inside a sentence. */
export function readLink(text: string): string | null {
  const links = text.match(/https?:\/\/\S+/gi)
  if (links && links.length > 1) return null
  const trimmed = text.trim()
  const link = links?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed) ? 'https://' + trimmed : null)
  return link && URL.canParse(link) ? link : null
}

interface LinkSave {
  url: string
  board_id: string
  caption?: string
  product_url?: string
}

/** Save a post, page or image by its link. Returns what to tell the person. */
export async function saveLink(body: LinkSave, key: string): Promise<string> {
  let response: Response
  try {
    response = await fetch('/api/tiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not confirm the save. Please try again.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok) throw new Error(result?.error?.message || 'Failed to create tile')
  const photos = result?.data?.[0]?.media_count ?? 1
  return [`Saved ${photos} ${photos === 1 ? 'photo' : 'photos'}`, ...(result?.warnings ?? [])].join('. ')
}
