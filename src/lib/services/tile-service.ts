import { isPersonal } from '@/lib/personal'
/**
 * Tile Service
 *
 * Service-layer functions for tile creation and management.
 * Handles URL ingest, image processing, storage, and database persistence.
 */

import { randomUUID, createHash } from 'crypto'
import { db } from '@/lib/db/client'
import { getStorageAdapter } from '@/lib/adapters'
import { fetchHtml, fetchImage, FetchError } from '@/lib/ingest/streaming-fetch'
import { validateImage, generateVariants, ValidationError as UploadValidationError } from '@/lib/ingest/upload-validation'
import { validateUrl } from '@/lib/ingest/url-validation'
import type { TilePreviewDto, TilePreviewImageDto } from '@/lib/dto/types'
import type { ImageSizes, TileModel } from '@/lib/dto/tile-serializers'

const STORAGE_BUCKET = 'tiles'
const MIN_IMAGE_DIMENSION = 100 // Minimum 100x100 for qualifying images
const MAX_MULTI_IMAGES = 20 // Cap images fetched per multi-tile ingest
// Keep signed URLs short-lived so access revocation (viewer removal,
// share-link revocation, visibility change) takes effect within ~1h.
// Cached URLs are reused (see getAssetSignedUrls) until close to expiry,
// so within an hour the storage backend is hit at most once per asset.
const SIGNED_URL_EXPIRY_SECONDS = 60 * 60 // 1 hour

async function verifyBoardOwnership(boardId: string, userId: string): Promise<void> {
  const board = await db.board.findUnique({
    where: { id: boardId },
    select: { owner_id: true, deleted_at: true },
  })
  if (!board || board.deleted_at) {
    throw new TileServiceError('Board not found', 'BOARD_NOT_FOUND', 404)
  }
  if (board.owner_id !== userId) {
    throw new TileServiceError('Board not found', 'BOARD_NOT_FOUND', 404)
  }
}

function computeImageHash(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export interface SignedUrls {
  thumbnail: string
  display?: string
  original: string
}

/**
 * Shape callers can pass to getTileSignedUrls. If `cover_media.asset` is
 * preloaded by the caller's Prisma query, no extra DB call is made; if
 * not, the function looks up the cover asset via `cover_media_id` (or
 * falls back to a tile lookup keyed by `id`).
 */
export interface TileForSignedUrls {
  id: string
  cover_media_id?: string | null
  cover_media?: {
    asset: {
      id: string
      signed_urls: unknown
      signed_urls_expire_at: Date | null
      image_sizes: unknown
    }
  } | null
}

/**
 * Resolve the cover asset for a tile. Cheap when callers preload via
 * `include: { cover_media: { include: { asset: true } } }`; otherwise
 * does a single keyed lookup by tile id.
 */
async function resolveCoverAsset(tile: TileForSignedUrls) {
  if (tile.cover_media?.asset) return tile.cover_media.asset

  const fetched = await db.tile.findUnique({
    where: { id: tile.id },
    select: {
      cover_media: {
        select: {
          asset: {
            select: {
              id: true,
              signed_urls: true,
              signed_urls_expire_at: true,
              image_sizes: true,
            },
          },
        },
      },
    },
  })
  return fetched?.cover_media?.asset ?? null
}

/**
 * Refresh the signed URLs for a tile by refreshing its cover asset.
 * Returns null if the tile has no cover (shouldn't happen for live data
 * but defends against half-deleted state).
 */
export async function refreshTileSignedUrls(tileId: string): Promise<SignedUrls | null> {
  const asset = await resolveCoverAsset({ id: tileId })
  if (!asset) return null
  return refreshAssetSignedUrls(asset.id, asset.image_sizes)
}

/**
 * Get signed URLs for a tile (specifically: its cover asset).
 * Returns null if URLs cannot be generated.
 */
export async function getTileSignedUrls(tile: TileForSignedUrls): Promise<SignedUrls | null> {
  const asset = await resolveCoverAsset(tile)
  if (!asset) return null
  return getAssetSignedUrls(asset)
}

export class TileServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 400,
    public suggestions?: { boards: BoardSuggestion[] }
  ) {
    super(message)
    this.name = 'TileServiceError'
  }
}

export interface CreateTileOptions {
  userId: string
  boardId?: string
  boardHint?: string
}

export interface CreateTileFromUrlOptions extends CreateTileOptions {
  url: string
  selectedImageUrl?: string
  multi?: boolean
}

export interface CreateTileFromUploadOptions extends CreateTileOptions {
  buffer: Buffer
  filename?: string
  contentType?: string
  title?: string
  caption?: string
  sourceUrl?: string
}

export interface TileMetadata {
  page_title?: string
  page_description?: string
  extracted_from?: string
}

export interface BoardSuggestion {
  id: string
  name: string
}

export interface CreateTileResult {
  tiles: TileModel[]
  matchedBoard?: { id: string; name: string }
  suggestions?: { boards: BoardSuggestion[] }
}

async function fuzzyMatchBoard(userId: string, hint: string): Promise<{ id: string; name: string } | null> {
  const normalizedHint = hint.toLowerCase().trim()
  if (!normalizedHint) return null

  const boards = await db.board.findMany({
    where: {
      owner_id: userId,
      deleted_at: null,
    },
    select: { id: true, name: true },
  })

  // Exact match first
  const exactMatch = boards.find((b) => b.name.toLowerCase() === normalizedHint)
  if (exactMatch) return exactMatch

  // Starts with match
  const startsWithMatch = boards.find((b) => b.name.toLowerCase().startsWith(normalizedHint))
  if (startsWithMatch) return startsWithMatch

  // Contains match
  const containsMatch = boards.find((b) => b.name.toLowerCase().includes(normalizedHint))
  if (containsMatch) return containsMatch

  return null
}

async function getUserBoards(userId: string): Promise<BoardSuggestion[]> {
  const boards = await db.board.findMany({
    where: {
      owner_id: userId,
      deleted_at: null,
    },
    select: { id: true, name: true },
    orderBy: { updated_at: 'desc' },
    take: 10,
  })
  return boards
}

interface ExtractedImage {
  src: string
  alt: string | null
  width: number | null
  height: number | null
  priority: number
}

/**
 * Decode the small set of HTML entities that commonly appear in URL
 * attributes (`&amp;` in query strings, numeric refs in escaped paths).
 * We intentionally don't pull in a full HTML entity table — these five
 * cover ~all real-world image-tag/meta-tag URLs.
 */
function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&(?:#x([0-9a-f]+)|#(\d+));/gi, (_, hex, dec) => {
      const code = hex ? parseInt(hex, 16) : parseInt(dec, 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ''
      try {
        return String.fromCodePoint(code)
      } catch {
        return ''
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
}

function extractImages(html: string, baseUrl: string): ExtractedImage[] {
  const images: ExtractedImage[] = []

  const normalizeUrl = (src: string): string | null => {
    try {
      // Decode entities first — meta og:image / <img src> often contain
      // `&amp;` (and occasionally numeric refs) and the URL parser will
      // happily accept them, leaving `&amp;` literals in the query string.
      const decoded = decodeHtmlEntities(src)
      if (decoded.startsWith('data:')) return null
      const normalized = new URL(decoded, baseUrl)
      if (normalized.protocol !== 'http:' && normalized.protocol !== 'https:') return null
      return normalized.toString()
    } catch {
      return null
    }
  }

  const ogImageMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
                       html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
  if (ogImageMatch) {
    const src = normalizeUrl(ogImageMatch[1])
    if (src) {
      images.push({ src, alt: null, width: null, height: null, priority: 0 })
    }
  }

  const twitterImageMatch = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
                            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i)
  if (twitterImageMatch) {
    const src = normalizeUrl(twitterImageMatch[1])
    if (src && !images.some(i => i.src === src)) {
      images.push({ src, alt: null, width: null, height: null, priority: 1 })
    }
  }

  const imgTagRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  let match
  while ((match = imgTagRegex.exec(html)) !== null) {
    const src = normalizeUrl(match[1])
    if (!src) continue
    if (images.some(i => i.src === src)) continue

    const altMatch = match[0].match(/alt=["']([^"']*)["']/i)
    const widthMatch = match[0].match(/width=["']?(\d+)["']?/i)
    const heightMatch = match[0].match(/height=["']?(\d+)["']?/i)

    images.push({
      src,
      alt: altMatch ? altMatch[1] : null,
      width: widthMatch ? parseInt(widthMatch[1], 10) : null,
      height: heightMatch ? parseInt(heightMatch[1], 10) : null,
      priority: 10,
    })
  }

  return images.sort((a, b) => a.priority - b.priority)
}

function extractPageTitle(html: string): string | null {
  const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
                       html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)
  if (ogTitleMatch) return ogTitleMatch[1]

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  if (titleMatch) return titleMatch[1].trim()

  return null
}

function extractPageDescription(html: string): string | null {
  const ogDescMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
                      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i)
  if (ogDescMatch) return ogDescMatch[1]

  const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
                        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)
  if (metaDescMatch) return metaDescMatch[1]

  return null
}

async function fetchAndValidateImage(imageUrl: string): Promise<{ buffer: Buffer; metadata: { width: number; height: number; format: string; animated: boolean; bytesOriginal: number } }> {
  try {
    const result = await fetchImage(imageUrl)
    const validated = await validateImage(result.buffer, result.contentType)
    return { buffer: validated.buffer, metadata: validated.metadata }
  } catch (error) {
    if (error instanceof FetchError) {
      throw new TileServiceError(error.message, error.code)
    }
    if (error instanceof UploadValidationError) {
      throw new TileServiceError(error.message, error.code)
    }
    throw error
  }
}

async function checkStorageQuota(userId: string, requiredBytes: bigint): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { storage_used: true },
  })
  if (!user) {
    throw new TileServiceError('User not found', 'USER_NOT_FOUND', 404)
  }

  const { STORAGE_LIMIT_BYTES } = await import('@/lib/env').then((m) => m.env)
  const available = STORAGE_LIMIT_BYTES - user.storage_used
  if (requiredBytes > available) {
    const usedGB = Number(user.storage_used) / (1024 * 1024 * 1024)
    const limitGB = Number(STORAGE_LIMIT_BYTES) / (1024 * 1024 * 1024)
    throw new TileServiceError(
      `Storage quota exceeded. Used: ${usedGB.toFixed(2)}GB / ${limitGB.toFixed(0)}GB`,
      'STORAGE_QUOTA_EXCEEDED',
      413
    )
  }
}

/**
 * Atomically check quota and increment storage_used inside a transaction.
 * Uses SELECT ... FOR UPDATE to prevent concurrent uploads from exceeding the limit.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function checkAndIncrementQuota(tx: any, userId: string, totalBytes: bigint): Promise<void> {
  const { STORAGE_LIMIT_BYTES } = await import('@/lib/env').then((m) => m.env)

  // Lock the user row and read current storage_used atomically
  const rows = await tx.$queryRaw`
    SELECT storage_used FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
  `
  const storageUsed = (rows as Array<{ storage_used: bigint }>)[0]?.storage_used ?? 0n
  const available = STORAGE_LIMIT_BYTES - storageUsed

  if (totalBytes > available) {
    const usedGB = Number(storageUsed) / (1024 * 1024 * 1024)
    const limitGB = Number(STORAGE_LIMIT_BYTES) / (1024 * 1024 * 1024)
    throw new TileServiceError(
      `Storage quota exceeded. Used: ${usedGB.toFixed(2)}GB / ${limitGB.toFixed(0)}GB`,
      'STORAGE_QUOTA_EXCEEDED',
      413
    )
  }

  await tx.user.update({
    where: { id: userId },
    data: { storage_used: { increment: totalBytes } },
  })
}

// ============================================================================
// MediaAsset + TileMedia primitives (multi-media tile model)
//
// A Tile is a container that has many TileMedia, each pointing at a
// MediaAsset. Assets are deduplicated per-user by image_hash so the same
// image saved to multiple tiles is stored once. Legacy single-image fields
// on Tile are dual-written from the cover asset for backward compatibility
// and will be dropped in a follow-up cleanup migration.
// ============================================================================

/**
 * Refresh signed URLs for a single MediaAsset. Caches them on the asset row.
 * Returns null on storage errors.
 */
export async function refreshAssetSignedUrls(
  assetId: string,
  existingImageSizes?: unknown
): Promise<SignedUrls | null> {
  const storage = getStorageAdapter()

  let imageSizes: ImageSizes
  if (existingImageSizes) {
    imageSizes = existingImageSizes as ImageSizes
  } else {
    const asset = await db.mediaAsset.findUnique({
      where: { id: assetId },
      select: { image_sizes: true },
    })
    if (!asset) return null
    imageSizes = asset.image_sizes as unknown as ImageSizes
  }

  try {
    const [thumbnailUrl, originalUrl] = await Promise.all([
      storage.getSignedUrl(STORAGE_BUCKET, imageSizes.thumbnail, SIGNED_URL_EXPIRY_SECONDS),
      storage.getSignedUrl(STORAGE_BUCKET, imageSizes.original, SIGNED_URL_EXPIRY_SECONDS),
    ])

    let displayUrl: string | undefined
    if (imageSizes.display) {
      displayUrl = await storage.getSignedUrl(STORAGE_BUCKET, imageSizes.display, SIGNED_URL_EXPIRY_SECONDS)
    }

    const signedUrls: SignedUrls = {
      thumbnail: thumbnailUrl,
      original: originalUrl,
      ...(displayUrl && { display: displayUrl }),
    }

    const expiresAt = new Date(Date.now() + SIGNED_URL_EXPIRY_SECONDS * 1000)

    await db.mediaAsset.update({
      where: { id: assetId },
      data: {
        signed_urls: signedUrls,
        signed_urls_expire_at: expiresAt,
      },
    })

    return signedUrls
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(
      `Failed to generate signed URLs for asset ${assetId}: ${msg} ` +
        `(bucket=${STORAGE_BUCKET}, paths=${JSON.stringify(imageSizes)})`
    )
    return null
  }
}

/**
 * Get cached signed URLs for an asset, refreshing if expired or missing.
 */
export async function getAssetSignedUrls(asset: {
  id: string
  signed_urls?: unknown
  signed_urls_expire_at?: Date | null
  image_sizes?: unknown
}): Promise<SignedUrls | null> {
  const now = new Date()
  // Refresh ~5 min before expiry so callers always get URLs valid for at
  // least a few minutes of client-side rendering / download.
  const bufferMs = 5 * 60 * 1000

  if (
    asset.signed_urls &&
    asset.signed_urls_expire_at &&
    asset.signed_urls_expire_at.getTime() > now.getTime() + bufferMs
  ) {
    return asset.signed_urls as SignedUrls
  }

  return refreshAssetSignedUrls(asset.id, asset.image_sizes)
}

export interface MediaAssetRow {
  id: string
  owner_id: string
  kind: string
  image_hash: string | null
  image_sizes: unknown
  width: number
  height: number
  bytes_original: bigint
  bytes_thumbnail: bigint
  bytes_display: bigint | null
  signed_urls: unknown
  signed_urls_expire_at: Date | null
  purge_pending: boolean
  created_at: Date
}

async function verifyReusableAsset(asset: { id: string; image_sizes: unknown } | null) {
  const storage = getStorageAdapter()
  if (asset && storage.verifyFiles) {
    const { thumbnail, display, original } = asset.image_sizes as ImageSizes
    const paths = display ? [thumbnail, display, original] : [thumbnail, original]
    try {
      await storage.verifyFiles(STORAGE_BUCKET, paths)
      return
    } catch {
      throw new TileServiceError('The existing image is unavailable. Try again later.', 'ASSET_UNAVAILABLE', 409)
    }
  }
  if (!asset || !(await refreshAssetSignedUrls(asset.id, asset.image_sizes))) {
    throw new TileServiceError('The existing image is unavailable. Try again later.', 'ASSET_UNAVAILABLE', 409)
  }
}

/**
 * Idempotent asset creation: if a (owner_id, image_hash) match exists,
 * return it; otherwise validate, generate variants, upload to storage,
 * insert a new MediaAsset row, and increment the user's quota in a
 * single transaction. Re-saves of the same image incur no quota cost.
 */
async function getOrCreateAsset(
  userId: string,
  buffer: Buffer,
  providedHash?: string
): Promise<{ asset: MediaAssetRow; isNew: boolean }> {
  const hash = providedHash ?? computeImageHash(buffer)

  const existing = (await db.mediaAsset.findFirst({
    where: { owner_id: userId, image_hash: hash, purge_pending: false },
  })) as MediaAssetRow | null
  if (existing) {
    // Check storage before committing a new placement for a reused asset.
    await verifyReusableAsset(existing)
    return { asset: existing, isNew: false }
  }

  const storage = getStorageAdapter()
  const assetId = randomUUID()
  const basePath = `${userId}/${assetId}`

  const validated = await validateImage(buffer)
  const variants = await generateVariants(validated)

  const totalBytes =
    BigInt(variants.original.length) +
    BigInt(variants.thumbnail.length) +
    BigInt(variants.display?.length ?? 0)
  await checkStorageQuota(userId, totalBytes)

  // Derive the original's extension and MIME from the *actual* output format.
  // `generateVariants` converts AVIF/TIFF (and anything else hitting the default
  // branch) to WebP, so we must label the stored bytes as `image/webp` rather
  // than re-using `variants.metadata.format`. Computing extension first and
  // mapping back to MIME keeps path and Content-Type in sync.
  let originalExt: string
  if (variants.metadata.animated) {
    originalExt = variants.metadata.format === 'gif' ? 'gif' : 'webp'
  } else {
    originalExt = getOutputExtension(variants.metadata.format)
  }
  const originalMime = extensionToMime(originalExt)

  const imageSizes: ImageSizes = {
    thumbnail: `${basePath}/thumbnail.webp`,
    original: `${basePath}/original.${originalExt}`,
  }
  if (variants.display) {
    imageSizes.display = `${basePath}/display.webp`
  }

  const uploadedPaths: string[] = []
  try {
    await storage.upload(STORAGE_BUCKET, imageSizes.thumbnail, variants.thumbnail, 'image/webp')
    uploadedPaths.push(imageSizes.thumbnail)

    if (variants.display && imageSizes.display) {
      await storage.upload(STORAGE_BUCKET, imageSizes.display, variants.display, 'image/webp')
      uploadedPaths.push(imageSizes.display)
    }

    await storage.upload(STORAGE_BUCKET, imageSizes.original, variants.original, originalMime)
    uploadedPaths.push(imageSizes.original)

    const kind = variants.metadata.animated ? 'animated' : 'image'

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const asset = (await db.$transaction(async (tx: any) => {
      const created = await tx.mediaAsset.create({
        data: {
          id: assetId,
          owner_id: userId,
          kind,
          image_hash: hash,
          image_sizes: imageSizes,
          width: variants.metadata.width,
          height: variants.metadata.height,
          bytes_original: BigInt(variants.original.length),
          bytes_thumbnail: BigInt(variants.thumbnail.length),
          bytes_display: variants.display ? BigInt(variants.display.length) : null,
        },
      })
      await checkAndIncrementQuota(tx, userId, totalBytes)
      return created
    })) as MediaAssetRow

    refreshAssetSignedUrls(asset.id, asset.image_sizes).catch((err) => {
      console.error('Failed to pre-populate asset signed URLs:', err)
    })

    return { asset, isNew: true }
  } catch (error) {
    for (const path of uploadedPaths) {
      try {
        await storage.delete(STORAGE_BUCKET, [path])
      } catch {
        // Ignore cleanup errors
      }
    }
    // Concurrency: two requests can both miss the initial findFirst, both
    // upload, and both attempt to insert (owner_id, image_hash). The loser
    // hits the unique constraint (Prisma P2002). Reuse the winner instead
    // of failing the request — this matches the documented "idempotent
    // asset creation" contract for re-saves of the same image.
    if (error instanceof Error && 'code' in error && (error as { code?: string }).code === 'P2002') {
      const winner = (await db.mediaAsset.findFirst({
        where: { owner_id: userId, image_hash: hash, purge_pending: false },
      })) as MediaAssetRow | null
      if (winner) {
        return { asset: winner, isNew: false }
      }
    }
    throw error
  }
}

interface CreateTileWithMediaOptions {
  userId: string
  assets: MediaAssetRow[]
  boardId?: string
  title?: string | null
  caption?: string | null
  sourceUrl?: string | null
  metadata?: TileMetadata | null
  notes?: string | null
}

async function lockActiveAssetsForTile(
  tx: {
    mediaAsset: {
      updateMany: (args: {
        where: { id: { in: string[] }; owner_id: string; purge_pending: boolean }
        data: { purge_pending: boolean }
      }) => Promise<{ count: number }>
    }
  },
  userId: string,
  assetIds: string[]
): Promise<void> {
  const uniqueAssetIds = Array.from(new Set(assetIds))
  const result = await tx.mediaAsset.updateMany({
    where: {
      id: { in: uniqueAssetIds },
      owner_id: userId,
      purge_pending: false,
    },
    data: { purge_pending: false },
  })

  if (result.count !== uniqueAssetIds.length) {
    throw new TileServiceError('Media asset is no longer available', 'ASSET_UNAVAILABLE', 409)
  }
}

/**
 * Lock a board row and re-check the tile cap inside the caller's
 * transaction. Mirrors board-service's helper but throws TileServiceError
 * so this module's existing error handling in API routes stays consistent.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function lockBoardAndAssertTileCapacity(tx: any, boardId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${boardId}::uuid FOR UPDATE`
  const currentCount = await tx.boardTile.count({ where: { board_id: boardId } })
  if (currentCount >= 50000) {
    throw new TileServiceError(
      'Board has reached the maximum of 50000 tiles',
      'BOARD_TILE_LIMIT',
      400
    )
  }
}

/**
 * Create a Tile that references the given assets in order. assets[0] is
 * the cover. Legacy single-image fields on the Tile are dual-written from
 * the cover so existing readers continue to work. image_hash is left NULL
 * on new tiles so the legacy `@@unique([owner_id, image_hash])` constraint
 * does not reject reuse of the same image across multiple tiles.
 */
async function createTileWithMedia(opts: CreateTileWithMediaOptions): Promise<TileModel> {
  const { userId, assets, boardId, title, caption, sourceUrl, metadata, notes } = opts
  if (assets.length === 0) {
    throw new TileServiceError('Cannot create a tile with no media', 'NO_MEDIA', 400)
  }

  const tileId = randomUUID()

  const tileMediaRows = assets.map((asset, position) => ({
    id: randomUUID(),
    asset_id: asset.id,
    position,
  }))
  const coverMediaId = tileMediaRows[0].id

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tile = await db.$transaction(async (tx: any) => {
    await lockActiveAssetsForTile(tx, userId, assets.map((asset) => asset.id))

    const newTile = await tx.tile.create({
      data: {
        id: tileId,
        owner_id: userId,
        source_url: sourceUrl ?? null,
        title: title ?? null,
        caption: caption ?? null,
        notes: notes ?? null,
        metadata: (metadata as object | null) ?? undefined,
      },
    })

    await tx.tileMedia.createMany({
      data: tileMediaRows.map((tm) => ({
        id: tm.id,
        tile_id: tileId,
        asset_id: tm.asset_id,
        position: tm.position,
      })),
    })

    await tx.tile.update({
      where: { id: tileId },
      data: { cover_media_id: coverMediaId },
    })

    if (boardId) {
      // Lock board + recheck cap to prevent concurrent inserts from exceeding the limit
      await lockBoardAndAssertTileCapacity(tx, boardId)
      await tx.boardTile.create({
        data: { board_id: boardId, tile_id: tileId },
      })
      await tx.board.update({
        where: { id: boardId },
        data: { updated_at: new Date() },
      })
    }

    return newTile
  })

  return tile
}

async function processAndStoreTile(
  userId: string,
  buffer: Buffer,
  options: {
    sourceUrl?: string
    metadata?: TileMetadata
    title?: string
    caption?: string
    boardId?: string
    imageHash?: string
  }
): Promise<TileModel> {
  const { asset, isNew } = await getOrCreateAsset(userId, buffer, options.imageHash)

  try {
    const tile = await createTileWithMedia({
      userId,
      assets: [asset],
      boardId: options.boardId,
      title: options.title,
      caption: options.caption,
      sourceUrl: options.sourceUrl,
      metadata: options.metadata,
    })

    refreshTileSignedUrls(tile.id).catch((err) => {
      console.error('Failed to pre-populate tile signed URLs:', err)
    })

    return tile
  } catch (error) {
    if (isNew) {
      await purgeOrphanAssets(userId, [asset.id])
    }
    throw error
  }
}

/**
 * Garbage-collect MediaAssets that no longer have any TileMedia references.
 * Deletes their storage files, decrements the owner's quota, and removes
 * the asset rows. Failures are recorded as purge_pending for the cron job
 * to retry. Called inline by tile delete paths so quota frees immediately;
 * the cron job (step 7) handles retries and any cross-cutoff strays.
 */
export async function purgeOrphanAssets(
  userId: string,
  candidateAssetIds: string[]
): Promise<{ purged: number; skipped: number; failed: number }> {
  const result = { purged: 0, skipped: 0, failed: 0 }
  const uniqueCandidateAssetIds = Array.from(new Set(candidateAssetIds))
  if (uniqueCandidateAssetIds.length === 0) return result

  const candidates = await db.mediaAsset.findMany({
    where: {
      id: { in: uniqueCandidateAssetIds },
      owner_id: userId,
    },
    select: {
      id: true,
      image_sizes: true,
      bytes_original: true,
      bytes_thumbnail: true,
      bytes_display: true,
    },
  })

  if (candidates.length === 0) return result

  const storage = getStorageAdapter()

  for (const asset of candidates) {
    try {
      const markedForPurge = await db.$transaction(async (tx) => {
        const marked = await tx.mediaAsset.updateMany({
          where: {
            id: asset.id,
            owner_id: userId,
            tile_media: { none: {} },
          },
          data: { purge_pending: true },
        })
        return marked.count === 1
      })

      if (!markedForPurge) {
        await db.mediaAsset
          .updateMany({
            where: {
              id: asset.id,
              owner_id: userId,
              purge_pending: true,
              tile_media: { some: {} },
            },
            data: { purge_pending: false },
          })
          .catch(() => {})
        result.skipped++
        continue
      }

      const imageSizes = asset.image_sizes as unknown as ImageSizes
      const paths = [imageSizes.thumbnail, imageSizes.original]
      if (imageSizes.display) paths.push(imageSizes.display)

      await storage.delete(STORAGE_BUCKET, paths)

      const bytesToFree =
        asset.bytes_original +
        asset.bytes_thumbnail +
        (asset.bytes_display ?? 0n)

      const deleted = await db.$transaction(async (tx) => {
        const refCount = await tx.tileMedia.count({ where: { asset_id: asset.id } })
        if (refCount > 0) {
          await tx.mediaAsset.update({
            where: { id: asset.id },
            data: { purge_pending: false },
          })
          return false
        }

        await tx.mediaAsset.delete({ where: { id: asset.id } })
        await tx.$executeRaw`
          UPDATE "User"
          SET storage_used = GREATEST(storage_used - ${bytesToFree}::bigint, 0)
          WHERE id = ${userId}::uuid
        `
        return true
      })

      if (deleted) {
        result.purged++
      } else {
        result.skipped++
      }
    } catch (err) {
      result.failed++
      console.error(`Failed to purge orphan asset ${asset.id}:`, err)
      await db.mediaAsset
        .update({
          where: { id: asset.id },
          data: { purge_pending: true },
        })
        .catch(() => {})
    }
  }

  return result
}

/**
 * Multi-image variant: create ONE tile that references N media in order.
 * Used by URL ingest with multi=true (Instagram-style carousel) and by
 * future multi-file uploads. Per-buffer fetch/process failures are
 * skipped silently to match existing multi-ingest behavior.
 */
async function processAndStoreMultiTile(
  userId: string,
  buffers: Buffer[],
  options: {
    sourceUrl?: string
    metadata?: TileMetadata
    title?: string
    caption?: string
    boardId?: string
  }
): Promise<TileModel> {
  if (buffers.length === 0) {
    throw new TileServiceError('No images to process', 'NO_VALID_IMAGES', 400)
  }

  const collected: MediaAssetRow[] = []
  const newAssetIds: string[] = []
  const seenAssetIds = new Set<string>()

  for (const buffer of buffers) {
    try {
      const { asset, isNew } = await getOrCreateAsset(userId, buffer)
      // Per-tile dedup: same asset cannot appear twice on one tile
      // (matches the (tile_id, asset_id) unique on TileMedia).
      if (seenAssetIds.has(asset.id)) continue
      seenAssetIds.add(asset.id)
      collected.push(asset)
      if (isNew) newAssetIds.push(asset.id)
    } catch (err) {
      console.error('Skipping image during multi-ingest:', err)
    }
  }

  if (collected.length === 0) {
    throw new TileServiceError('Could not process any images from the page', 'NO_VALID_IMAGES', 400)
  }

  try {
    const tile = await createTileWithMedia({
      userId,
      assets: collected,
      boardId: options.boardId,
      title: options.title,
      caption: options.caption,
      sourceUrl: options.sourceUrl,
      metadata: options.metadata,
    })

    refreshTileSignedUrls(tile.id).catch((err) => {
      console.error('Failed to pre-populate tile signed URLs:', err)
    })

    return tile
  } catch (error) {
    if (newAssetIds.length > 0) {
      await purgeOrphanAssets(userId, newAssetIds)
    }
    throw error
  }
}

function getOutputExtension(format: string): string {
  switch (format) {
    case 'jpeg':
      return 'jpg'
    case 'png':
      return 'png'
    case 'webp':
      return 'webp'
    default:
      return 'webp'
  }
}

/**
 * Map a stored original's file extension to its canonical MIME type.
 * Used for both new uploads and cross-user copies so Content-Type stays
 * consistent regardless of which path wrote the bytes.
 */
function extensionToMime(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'png':
      return 'image/png'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    default:
      return 'image/webp'
  }
}

export async function previewUrl(url: string): Promise<TilePreviewDto> {
  const urlValidation = validateUrl(url)
  if (!urlValidation.valid) {
    throw new TileServiceError(urlValidation.error || 'Invalid URL', 'INVALID_URL')
  }

  let html: string
  let finalUrl: string
  try {
    const result = await fetchHtml(url)
    html = result.html
    finalUrl = result.finalUrl
  } catch (error) {
    // Surface upstream fetch problems (SSRF, timeout, bad content type, HTTP
    // error, oversized response, …) as 4xx client errors instead of letting
    // them bubble up as a generic 500 in the route handler.
    if (error instanceof FetchError) {
      throw new TileServiceError(error.message, error.code)
    }
    throw error
  }

  const images = extractImages(html, finalUrl)
  const pageTitle = extractPageTitle(html)

  const qualifyingImages: TilePreviewImageDto[] = images
    .filter((img) => {
      if (img.width !== null && img.height !== null) {
        return img.width >= MIN_IMAGE_DIMENSION && img.height >= MIN_IMAGE_DIMENSION
      }
      return true
    })
    .map((img) => ({
      src: img.src,
      alt: img.alt,
      width: img.width,
      height: img.height,
    }))

  return {
    images: qualifyingImages,
    page_title: pageTitle,
    page_url: finalUrl,
  }
}

function isDirectImageUrl(url: string): boolean {
  const urlValidation = validateUrl(url)
  if (!urlValidation.valid || !urlValidation.url) return false

  const pathname = urlValidation.url.pathname.toLowerCase()
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif']

  return imageExtensions.some((ext) => pathname.endsWith(ext))
}

export async function createTileFromUrl(options: CreateTileFromUrlOptions): Promise<CreateTileResult> {
  const { url, userId, selectedImageUrl, multi, boardId, boardHint } = options

  // Validate URL early, before any side effects (e.g. board creation).
  const urlValidation = validateUrl(url)
  if (!urlValidation.valid) {
    throw new TileServiceError(urlValidation.error || 'Invalid URL', 'INVALID_URL')
  }

  let matchedBoard: { id: string; name: string } | undefined
  let suggestions: { boards: BoardSuggestion[] } | undefined

  // Verify board ownership if explicit boardId provided
  if (boardId) {
    await verifyBoardOwnership(boardId, userId)
  }

  // Resolve target board
  let targetBoardId = boardId
  
  if (boardHint && !boardId) {
    // Try fuzzy matching
    const matched = await fuzzyMatchBoard(userId, boardHint)
    if (matched) {
      targetBoardId = matched.id
      matchedBoard = matched
    } else {
      // No match - include available boards in suggestions
      const availableBoards = await getUserBoards(userId)
      throw new TileServiceError(
        `board_hint "${boardHint}" matched no boards. Available: ${availableBoards.map(b => b.name).join(', ') || 'none'}`,
        'BOARD_HINT_NO_MATCH',
        400,
        { boards: availableBoards }
      )
    }
  }
  
  if (!targetBoardId) {
    // Get or create Unsorted board
    const { getOrCreateUnsortedBoard } = await import('./board-service')
    const unsortedBoard = await getOrCreateUnsortedBoard(userId)
    targetBoardId = unsortedBoard.id
    
    // Include suggestions when no board specified
    if (!boardId && !boardHint) {
      const availableBoards = await getUserBoards(userId)
      suggestions = { boards: availableBoards }
    }
  }

  if (isDirectImageUrl(url)) {
    if (multi) {
      throw new TileServiceError('multi=true is only valid for page URLs, not direct image URLs', 'INVALID_MULTI')
    }
    const { buffer } = await fetchAndValidateImage(url)
    const tile = await processAndStoreTile(userId, buffer, {
      sourceUrl: url,
      boardId: targetBoardId,
    })
    return { tiles: [tile], matchedBoard, suggestions }
  }

  let html: string
  let finalUrl: string

  try {
    const result = await fetchHtml(url)
    html = result.html
    finalUrl = result.finalUrl
  } catch (error) {
    if (error instanceof FetchError && error.code === 'INVALID_CONTENT_TYPE') {
      const { buffer } = await fetchAndValidateImage(url)
      const tile = await processAndStoreTile(userId, buffer, {
        sourceUrl: url,
        boardId: targetBoardId,
      })
      return { tiles: [tile], matchedBoard, suggestions }
    }
    // Other upstream fetch failures (SSRF block, timeout, HTTP error, oversize,
    // …) are user/source problems, not bugs. Surface them as 4xx via
    // TileServiceError so the route returns badRequest instead of 500.
    if (error instanceof FetchError) {
      throw new TileServiceError(error.message, error.code)
    }
    throw error
  }

  const images = extractImages(html, finalUrl)
  const pageTitle = extractPageTitle(html)
  const pageDescription = extractPageDescription(html)

  if (images.length === 0) {
    throw new TileServiceError('No images found on the page', 'NO_IMAGES_FOUND')
  }

  const metadata: TileMetadata = {
    page_title: pageTitle ?? undefined,
    page_description: pageDescription ?? undefined,
  }

  if (multi) {
    const qualifyingImages = images.filter((img) => {
      if (img.width !== null && img.height !== null) {
        return img.width >= MIN_IMAGE_DIMENSION && img.height >= MIN_IMAGE_DIMENSION
      }
      return true
    })

    // Fetch qualifying images sequentially (be polite to source), capped
    // at MAX_MULTI_IMAGES to bound outbound requests and memory usage.
    const capped = qualifyingImages.slice(0, MAX_MULTI_IMAGES)
    const buffers: Buffer[] = []
    let coverImg: ExtractedImage | null = null
    for (const img of capped) {
      try {
        const { buffer } = await fetchAndValidateImage(img.src)
        buffers.push(buffer)
        if (!coverImg) coverImg = img
      } catch {
        // Skip individual fetch failures in multi-mode
      }
    }

    if (buffers.length === 0) {
      throw new TileServiceError('Could not process any images from the page', 'NO_VALID_IMAGES')
    }

    // Instagram-style carousel: ONE tile that references N media in order.
    const tile = await processAndStoreMultiTile(userId, buffers, {
      sourceUrl: finalUrl,
      metadata: { ...metadata, extracted_from: coverImg?.src ?? finalUrl },
      title: coverImg?.alt ?? undefined,
      boardId: targetBoardId,
    })

    return { tiles: [tile], matchedBoard, suggestions }
  }

  const targetImageUrl = selectedImageUrl || images[0].src
  const targetImage = images.find((i) => i.src === targetImageUrl) || images[0]

  const { buffer } = await fetchAndValidateImage(targetImage.src)

  const tile = await processAndStoreTile(userId, buffer, {
    sourceUrl: finalUrl,
    metadata: { ...metadata, extracted_from: targetImage.src },
    title: targetImage.alt ?? undefined,
    boardId: targetBoardId,
  })

  return { tiles: [tile], matchedBoard, suggestions }
}

export interface DuplicateCheckResult {
  isDuplicate: boolean
  existingTile?: TileModel
  imageHash: string
}

export async function checkForDuplicate(buffer: Buffer, userId: string): Promise<DuplicateCheckResult> {
  const imageHash = computeImageHash(buffer)

  // Look up the asset (covers backfilled legacy tiles + new uploads).
  const asset = await db.mediaAsset.findFirst({
    where: { owner_id: userId, image_hash: imageHash, purge_pending: false },
    select: { id: true },
  })

  if (!asset) {
    return { isDuplicate: false, imageHash }
  }

  // Find the most recent non-deleted tile that uses this asset.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tileMedia = await (db.tileMedia as any).findFirst({
    where: {
      asset_id: asset.id,
      tile: { deleted_at: null },
    },
    orderBy: { created_at: 'desc' },
    include: { tile: true },
  })

  return {
    isDuplicate: !!tileMedia,
    existingTile: tileMedia?.tile || undefined,
    imageHash,
  }
}

export async function reuseExistingTile(tileId: string, boardId: string, userId: string): Promise<TileModel> {
  // Verify user owns the target board
  await verifyBoardOwnership(boardId, userId)

  const tile = await db.tile.findUnique({ where: { id: tileId } })
  if (!tile || tile.deleted_at) {
    throw new TileServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  // User must own the tile to reuse it on another board
  if (tile.owner_id !== userId) {
    throw new TileServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  await verifyReusableAsset(await resolveCoverAsset(tile))

  const existingBoardTile = await db.boardTile.findUnique({
    where: {
      board_id_tile_id: {
        board_id: boardId,
        tile_id: tileId,
      },
    },
  })

  if (!existingBoardTile) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await db.$transaction(async (tx: any) => {
      // Lock board + recheck cap to prevent concurrent inserts from exceeding the limit
      await lockBoardAndAssertTileCapacity(tx, boardId)

      await tx.boardTile.create({
        data: {
          board_id: boardId,
          tile_id: tileId,
        },
      })

      // Bump board's updated_at
      await tx.board.update({
        where: { id: boardId },
        data: { updated_at: new Date() },
      })
    })
  }

  return tile
}

/**
 * Copy an accessible tile to a user's board (for non-owners).
 * Creates a full duplicate of the tile with new ownership.
 * The source tile must be accessible (on a public board).
 *
 * Asset semantics: each source media's bytes are copied into the new
 * owner's namespace as a fresh MediaAsset (assets are owned per-user).
 * If the new owner already has an asset with the same image_hash, that
 * asset is reused and bytes are not re-copied.
 */
export async function copyAccessibleTile(
  sourceTileId: string,
  targetBoardId: string,
  userId: string,
  shareToken?: string
): Promise<TileModel> {
  await verifyBoardOwnership(targetBoardId, userId)

  const sourceTile = await db.tile.findUnique({
    where: { id: sourceTileId },
    include: {
      media: {
        include: { asset: true },
        orderBy: { position: 'asc' },
      },
      board_tiles: {
        include: {
          board: {
            select: { id: true, visibility: true, deleted_at: true },
          },
        },
      },
    },
  })

  if (!sourceTile || sourceTile.deleted_at) {
    throw new TileServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  if (sourceTile.owner_id === userId) {
    return reuseExistingTile(sourceTileId, targetBoardId, userId)
  }

  if (isPersonal) throw new TileServiceError('Tile not found', 'TILE_NOT_FOUND', 404)

  // Check public access first
  let hasAccess = sourceTile.visibility === 'public' || sourceTile.board_tiles.some(
    (bt) => bt.board.visibility === 'public' && !bt.board.deleted_at
  )

  if (!hasAccess) {
    const privateBoards = sourceTile.board_tiles
      .filter(({ board }) => board.visibility === 'private' && !board.deleted_at)
      .map(({ board }) => board.id)
    if (privateBoards.length) {
      hasAccess = !!await db.boardViewer.findFirst({
        where: { user_id: userId, board_id: { in: privateBoards } },
      })
    }
  }

  // If not publicly accessible, check share token for link_shared boards
  if (!hasAccess && shareToken) {
    const { getBoardByShareToken } = await import('./sharing-service')
    const tokenResult = await getBoardByShareToken(shareToken)
    if (tokenResult) {
      hasAccess = sourceTile.board_tiles.some(
        (bt) => bt.board.id === tokenResult.board.id && !bt.board.deleted_at
      )
    }
  }

  if (!hasAccess) {
    throw new TileServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sourceMedia = (sourceTile as any).media as Array<{ asset: MediaAssetRow }>
  if (sourceMedia.length === 0) {
    throw new TileServiceError('Source tile has no media to copy', 'NO_MEDIA', 500)
  }

  // Resolve dedup hits up front so the quota preflight only charges for
  // assets the destination user doesn't already have. Without this, a user
  // who already owns the same images is falsely blocked at quota when their
  // available space < worst-case bytes, even though the copy wouldn't
  // actually store any new bytes.
  const dedupCache = new Map<string, MediaAssetRow | null>()
  let bytesToCopy = 0n
  for (const m of sourceMedia) {
    if (dedupCache.has(m.asset.id)) continue
    let existing: MediaAssetRow | null = null
    if (m.asset.image_hash) {
      existing = (await db.mediaAsset.findFirst({
        where: {
          owner_id: userId,
          image_hash: m.asset.image_hash,
          purge_pending: false,
        },
      })) as MediaAssetRow | null
    }
    dedupCache.set(m.asset.id, existing)
    if (existing) continue
    bytesToCopy +=
      m.asset.bytes_original +
      m.asset.bytes_thumbnail +
      (m.asset.bytes_display ?? 0n)
  }
  if (bytesToCopy > 0n) {
    await checkStorageQuota(userId, bytesToCopy)
  }

  const storage = getStorageAdapter()
  const allCopiedPaths: string[] = []
  const newAssetIds: string[] = []
  const newAssets: MediaAssetRow[] = []

  try {
    for (const m of sourceMedia) {
      // Reuse the dedup result computed above. We don't redo the lookup so
      // the quota math stays consistent with what we actually copy.
      const cached = dedupCache.get(m.asset.id)
      if (cached) {
        newAssets.push(cached)
        continue
      }

      // Otherwise copy bytes into the new owner's namespace as a fresh asset.
      const newAssetId = randomUUID()
      const basePath = `${userId}/${newAssetId}`
      const sourceImageSizes = m.asset.image_sizes as unknown as ImageSizes
      const newImageSizes: ImageSizes = {
        thumbnail: `${basePath}/thumbnail.webp`,
        original: `${basePath}/${sourceImageSizes.original.split('/').pop()}`,
      }
      if (sourceImageSizes.display) {
        newImageSizes.display = `${basePath}/display.webp`
      }

      const thumbnailBuffer = await storage.download(STORAGE_BUCKET, sourceImageSizes.thumbnail)
      await storage.upload(STORAGE_BUCKET, newImageSizes.thumbnail, thumbnailBuffer, 'image/webp')
      allCopiedPaths.push(newImageSizes.thumbnail)

      if (sourceImageSizes.display && newImageSizes.display) {
        const displayBuffer = await storage.download(STORAGE_BUCKET, sourceImageSizes.display)
        await storage.upload(STORAGE_BUCKET, newImageSizes.display, displayBuffer, 'image/webp')
        allCopiedPaths.push(newImageSizes.display)
      }

      const originalExt = sourceImageSizes.original.split('.').pop() || 'webp'
      const originalMime = extensionToMime(originalExt)
      const originalBuffer = await storage.download(STORAGE_BUCKET, sourceImageSizes.original)
      await storage.upload(STORAGE_BUCKET, newImageSizes.original, originalBuffer, originalMime)
      allCopiedPaths.push(newImageSizes.original)

      const assetBytes =
        m.asset.bytes_original +
        m.asset.bytes_thumbnail +
        (m.asset.bytes_display ?? 0n)

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const newAsset = (await db.$transaction(async (tx: any) => {
        const created = await tx.mediaAsset.create({
          data: {
            id: newAssetId,
            owner_id: userId,
            kind: m.asset.kind,
            image_hash: m.asset.image_hash,
            image_sizes: newImageSizes,
            width: m.asset.width,
            height: m.asset.height,
            bytes_original: m.asset.bytes_original,
            bytes_thumbnail: m.asset.bytes_thumbnail,
            bytes_display: m.asset.bytes_display,
          },
        })
        await checkAndIncrementQuota(tx, userId, assetBytes)
        return created
      })) as MediaAssetRow

      newAssets.push(newAsset)
      newAssetIds.push(newAsset.id)
    }

    const newTile = await createTileWithMedia({
      userId,
      assets: newAssets,
      boardId: targetBoardId,
      title: sourceTile.title, // No "(copy)" suffix for cross-user saves
      caption: sourceTile.caption,
      sourceUrl: sourceTile.source_url,
      // notes intentionally NOT copied (owner-private)
      metadata: sourceTile.metadata as TileMetadata | null,
    })

    refreshTileSignedUrls(newTile.id).catch((err) => {
      console.error('Failed to pre-populate signed URLs:', err)
    })

    return newTile
  } catch (error) {
    if (newAssetIds.length > 0) {
      await purgeOrphanAssets(userId, newAssetIds)
    }
    for (const path of allCopiedPaths) {
      try {
        await storage.delete(STORAGE_BUCKET, [path])
      } catch {
        // Ignore cleanup errors
      }
    }
    throw error
  }
}

export async function createTileFromUpload(options: CreateTileFromUploadOptions & { imageHash?: string }): Promise<TileModel> {
  const { buffer, userId, filename, boardId, title, caption, sourceUrl } = options

  // Always compute hash server-side for integrity (ignore client-provided hash)
  const hash = computeImageHash(buffer)

  // Get the target board - use provided boardId or get/create Unsorted board
  let targetBoardId = boardId
  if (targetBoardId) {
    // Verify user owns the target board
    await verifyBoardOwnership(targetBoardId, userId)
  } else {
    const { getOrCreateUnsortedBoard } = await import('./board-service')
    const unsortedBoard = await getOrCreateUnsortedBoard(userId)
    targetBoardId = unsortedBoard.id
  }

  try {
    const tile = await processAndStoreTile(userId, buffer, {
      title: title || filename?.replace(/\.[^/.]+$/, '') || undefined,
      caption,
      sourceUrl,
      boardId: targetBoardId,
      imageHash: hash,
    })
    return tile
  } catch (error) {
    if (error instanceof UploadValidationError) {
      throw new TileServiceError(error.message, error.code)
    }
    throw error
  }
}

export async function getTileById(tileId: string): Promise<TileModel | null> {
  const tile = await db.tile.findUnique({
    where: { id: tileId },
  })
  return tile
}

export async function listUserTiles(
  userId: string,
  options?: { cursor?: string; pageSize?: number }
): Promise<{ tiles: TileModel[]; nextCursor: string | null }> {
  const pageSize = options?.pageSize ?? 20

  const tiles = await db.tile.findMany({
    where: {
      owner_id: userId,
      deleted_at: null,
    },
    orderBy: { created_at: 'desc' },
    take: pageSize + 1,
    ...(options?.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
  })

  const hasMore = tiles.length > pageSize
  if (hasMore) tiles.pop()

  return {
    tiles,
    nextCursor: hasMore && tiles.length > 0 ? tiles[tiles.length - 1].id : null,
  }
}

/**
 * Duplicate a user's own tile. Same owner shares MediaAssets directly:
 * no storage copy, no quota cost. The new tile has its own TileMedia
 * rows pointing at the same assets in the same order.
 */
export async function duplicateTile(
  tileId: string,
  userId: string
): Promise<TileModel> {
  const sourceTile = await db.tile.findUnique({
    where: { id: tileId },
    include: {
      media: {
        include: { asset: true },
        orderBy: { position: 'asc' },
      },
    },
  })

  if (!sourceTile || sourceTile.deleted_at) {
    throw new TileServiceError('Tile not found', 'NOT_FOUND', 404)
  }

  if (sourceTile.owner_id !== userId) {
    throw new TileServiceError('Tile not found', 'NOT_FOUND', 404)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assets = ((sourceTile as any).media as Array<{ asset: MediaAssetRow }>)
    .map((m) => m.asset)

  if (assets.length === 0) {
    throw new TileServiceError('Source tile has no media to duplicate', 'NO_MEDIA', 500)
  }

  const newTile = await createTileWithMedia({
    userId,
    assets,
    title: sourceTile.title ? `${sourceTile.title} (copy)` : null,
    caption: sourceTile.caption,
    sourceUrl: sourceTile.source_url,
    notes: sourceTile.notes,
    metadata: sourceTile.metadata as TileMetadata | null,
  })

  refreshTileSignedUrls(newTile.id).catch((err) => {
    console.error('Failed to pre-populate signed URLs:', err)
  })

  return newTile
}

export async function restoreTile(
  tileId: string,
  userId: string
): Promise<TileModel> {
  const tile = await db.tile.findUnique({
    where: { id: tileId },
  })

  if (!tile) {
    throw new TileServiceError('Tile not found', 'NOT_FOUND', 404)
  }

  if (tile.owner_id !== userId) {
    throw new TileServiceError('Tile not found', 'NOT_FOUND', 404)
  }

  if (!tile.deleted_at) {
    throw new TileServiceError('Tile is not deleted', 'NOT_DELETED', 400)
  }

  const restored = await db.tile.update({
    where: { id: tileId },
    data: { deleted_at: null },
  })

  return restored
}

export interface DeletedTileItem {
  id: string
  type: 'tile'
  title: string | null
  deleted_at: Date
  thumbnail_url: string | null
}

export async function listDeletedTiles(
  userId: string,
  options?: { cursor?: string; pageSize?: number }
): Promise<{ items: DeletedTileItem[]; nextCursor: string | null }> {
  const pageSize = options?.pageSize ?? 20
  const storage = getStorageAdapter()

  const tiles = await db.tile.findMany({
    where: {
      owner_id: userId,
      deleted_at: { not: null },
      purge_pending: false,
    },
    orderBy: [{ deleted_at: 'desc' }, { id: 'asc' }],
    take: pageSize + 1,
    ...(options?.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
    select: {
      id: true,
      title: true,
      deleted_at: true,
      cover_media: {
        select: { asset: { select: { image_sizes: true } } },
      },
    },
  })

  const hasMore = tiles.length > pageSize
  if (hasMore) tiles.pop()

  const items: DeletedTileItem[] = await Promise.all(
    tiles.map(async (tile) => {
      const imageSizes = tile.cover_media?.asset.image_sizes as unknown as ImageSizes | null
      let thumbnailUrl: string | null = null
      if (imageSizes?.thumbnail) {
        try {
          thumbnailUrl = await storage.getSignedUrl(STORAGE_BUCKET, imageSizes.thumbnail, 3600)
        } catch {
          // Best-effort: trash view degrades gracefully without thumbnails.
        }
      }
      return {
        id: tile.id,
        type: 'tile' as const,
        title: tile.title,
        deleted_at: tile.deleted_at!,
        thumbnail_url: thumbnailUrl,
      }
    })
  )

  return {
    items,
    nextCursor: hasMore && tiles.length > 0 ? tiles[tiles.length - 1].id : null,
  }
}

/**
 * Permanently delete a soft-deleted tile.
 * Deletes the tile (which cascades TileMedia rows) and then garbage
 * collects any MediaAssets that no longer have any TileMedia references,
 * freeing their storage and quota. Assets shared with other tiles are
 * preserved.
 */
export async function permanentlyDeleteTile(
  userId: string,
  tileId: string
): Promise<void> {
  const tile = await db.tile.findUnique({
    where: { id: tileId },
    include: { media: { select: { asset_id: true } } },
  })

  if (!tile || tile.owner_id !== userId) {
    throw new TileServiceError('Tile not found', 'NOT_FOUND')
  }

  if (!tile.deleted_at) {
    throw new TileServiceError('Tile is not in trash', 'NOT_IN_TRASH')
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const candidateAssetIds = ((tile as any).media as Array<{ asset_id: string }>).map(
    (m) => m.asset_id
  )

  // Cascade-delete the Tile (drops TileMedia rows via FK on delete cascade).
  await db.tile.delete({ where: { id: tileId } })

  // Best-effort inline GC of orphaned assets. Failures here mark assets
  // purge_pending so the cron job (step 7) can finish the job later.
  if (candidateAssetIds.length > 0) {
    await purgeOrphanAssets(userId, candidateAssetIds)
  }
}

/**
 * Permanently delete all soft-deleted tiles for a user.
 */
export async function permanentlyDeleteAllTiles(userId: string): Promise<number> {
  const tiles = await db.tile.findMany({
    where: {
      owner_id: userId,
      deleted_at: { not: null },
    },
  })

  let deletedCount = 0
  for (const tile of tiles) {
    try {
      await permanentlyDeleteTile(userId, tile.id)
      deletedCount++
    } catch (error) {
      console.error(`Error permanently deleting tile ${tile.id}:`, error)
    }
  }

  return deletedCount
}
