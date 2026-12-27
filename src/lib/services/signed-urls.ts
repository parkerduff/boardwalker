import { getStorageAdapter } from '@/lib/adapters'
import { db } from '@/lib/db/client'
import type { ImageSizes } from '@/lib/dto/tile-serializers'

const lifetime = 3600
const refreshBuffer = 5 * 60 * 1000

export interface SignedUrls {
  thumbnail: string
  display?: string
  original: string
}

export interface SignableAsset {
  id: string
  image_sizes?: unknown
  signed_urls?: unknown
  signed_urls_expire_at?: Date | null
}

export function cachedUrls(asset: SignableAsset) {
  const urls = asset.signed_urls as SignedUrls | null
  const sizes = asset.image_sizes as ImageSizes | null
  if (!asset.signed_urls_expire_at || asset.signed_urls_expire_at.getTime() <= Date.now() + refreshBuffer ||
      !urls?.thumbnail || !urls.original || (sizes?.display && !urls.display)) return null
  return urls
}

async function signPaths(paths: string[]) {
  const storage = getStorageAdapter()
  if (storage.getSignedUrls) return storage.getSignedUrls('tiles', paths, lifetime)

  // Local and in-memory storage have no bulk API.
  const urls = new Map<string, string>()
  for (const path of paths) {
    try {
      urls.set(path, await storage.getSignedUrl('tiles', path, lifetime))
    } catch {
      // Missing files affect only the assets that use them.
    }
  }
  return urls
}

async function refreshBatch(misses: Map<string, ImageSizes>, results: Map<string, SignedUrls>) {
  const paths = new Set<string>()
  for (const { thumbnail, display, original } of misses.values()) {
    paths.add(thumbnail)
    if (display) paths.add(display)
    paths.add(original)
  }

  const expiresAt = new Date(Date.now() + lifetime * 1000)
  let urls
  try {
    urls = await signPaths([...paths])
  } catch {
    console.error('Unable to sign media batch')
    return
  }

  const rows = []
  for (const [id, sizes] of misses) {
    const thumbnail = urls.get(sizes.thumbnail)
    const original = urls.get(sizes.original)
    const display = sizes.display && urls.get(sizes.display)
    if (!thumbnail || !original || (sizes.display && !display)) continue
    const bundle = { thumbnail, original, ...(display && { display }) }
    results.set(id, bundle)
    rows.push({ id, bundle })
  }

  if (!rows.length) return
  try {
    await db.$executeRaw`
      UPDATE "MediaAsset" AS a
      SET signed_urls = r.bundle, signed_urls_expire_at = ${expiresAt}
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(id uuid, bundle jsonb)
      WHERE a.id = r.id
    `
  } catch {
    // A failed cache write must not discard usable URLs or log signed tokens.
    console.error('Unable to cache signed media URLs')
  }
}

export async function signAssets(assets: SignableAsset[]) {
  const results = new Map<string, SignedUrls>()
  const misses = new Map<string, ImageSizes>()
  for (const asset of assets) {
    const cached = cachedUrls(asset)
    const sizes = asset.image_sizes as ImageSizes | null
    if (cached) results.set(asset.id, cached)
    else if (sizes?.thumbnail && sizes.original) misses.set(asset.id, sizes)
  }
  for (const id of results.keys()) misses.delete(id)

  // Keep larger API lists bounded even when the entire cache is cold.
  const entries = [...misses]
  for (let i = 0; i < entries.length; i += 50) {
    await refreshBatch(new Map(entries.slice(i, i + 50)), results)
  }
  return results
}
