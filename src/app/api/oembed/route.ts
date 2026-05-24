/**
 * oEmbed API Route
 *
 * GET /api/oembed - oEmbed endpoint for tiles (public, no auth)
 * Returns standards-compliant oEmbed JSON (no data envelope)
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db/client'
import { getStorageAdapter } from '@/lib/adapters'
import { notFound, badRequest } from '@/lib/api/errors'

const STORAGE_BUCKET = 'tiles'
const SIGNED_URL_EXPIRY = 3600
// Must match the thumbnail bounding box used by `generateVariants` in
// upload-validation.ts (400x400 `fit: inside`). The advertised oEmbed
// width/height has to describe the thumbnail we actually return.
const THUMBNAIL_MAX_DIMENSION = 400

interface ImageSizes {
  thumbnail: string
  display?: string | null
  original: string
}

function getAppOrigin(): string {
  // Use environment variable or default to localhost
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`
  }
  return 'http://localhost:3000'
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const url = searchParams.get('url')
  const maxWidth = searchParams.get('maxwidth')
  const maxHeight = searchParams.get('maxheight')

  if (!url) {
    return badRequest('url parameter is required')
  }

  // Parse and validate the URL
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    return notFound('Invalid URL')
  }

  // Validate origin matches app origin
  const appOrigin = getAppOrigin()
  let appOriginUrl: URL
  try {
    appOriginUrl = new URL(appOrigin)
  } catch {
    return notFound('Invalid URL')
  }

  // Check scheme and host match
  if (
    parsedUrl.protocol !== appOriginUrl.protocol ||
    parsedUrl.host !== appOriginUrl.host
  ) {
    return notFound('URL not found')
  }

  // Extract tile ID from path - only /tiles/:id is valid
  const pathMatch = parsedUrl.pathname.match(/^\/tiles\/([a-f0-9-]{36})$/i)
  if (!pathMatch) {
    return notFound('URL not found')
  }

  const tileId = pathMatch[1]

  // Fetch tile from database
  const tile = await db.tile.findUnique({
    where: { id: tileId },
    include: {
      cover_media: { include: { asset: true } },
      board_tiles: {
        include: {
          board: true,
        },
      },
    },
  })

  if (!tile || tile.deleted_at) {
    return notFound('URL not found')
  }

  // Check tile is accessible (tile is public OR on at least one public board)
  const isTilePublic = tile.visibility === 'public'
  const isOnPublicBoard = tile.board_tiles.some(
    (bt: { board: { visibility: string; deleted_at: Date | null } }) =>
      bt.board.visibility === 'public' && !bt.board.deleted_at
  )

  if (!isTilePublic && !isOnPublicBoard) {
    return notFound('URL not found')
  }

  const coverAsset = tile.cover_media?.asset
  if (!coverAsset) {
    return notFound('URL not found')
  }

  // Generate thumbnail URL
  const storage = getStorageAdapter()
  const sizes = coverAsset.image_sizes as unknown as ImageSizes
  const thumbnailUrl = await storage.getSignedUrl(
    STORAGE_BUCKET,
    sizes.thumbnail,
    SIGNED_URL_EXPIRY
  )

  // Compute the actual thumbnail dimensions. The stored thumbnail is bounded
  // by THUMBNAIL_MAX_DIMENSION on both axes (`fit: inside`, `withoutEnlargement`),
  // so advertise that — otherwise oEmbed clients render the 400px asset at
  // the original's much larger dimensions and upscale.
  const aspect = coverAsset.width > 0 && coverAsset.height > 0
    ? coverAsset.width / coverAsset.height
    : 1
  let width: number
  let height: number
  if (coverAsset.width <= THUMBNAIL_MAX_DIMENSION && coverAsset.height <= THUMBNAIL_MAX_DIMENSION) {
    // Sharp's withoutEnlargement keeps small images at their native size
    width = coverAsset.width
    height = coverAsset.height
  } else if (aspect >= 1) {
    width = THUMBNAIL_MAX_DIMENSION
    height = Math.max(1, Math.round(THUMBNAIL_MAX_DIMENSION / aspect))
  } else {
    height = THUMBNAIL_MAX_DIMENSION
    width = Math.max(1, Math.round(THUMBNAIL_MAX_DIMENSION * aspect))
  }

  if (maxWidth) {
    const mw = parseInt(maxWidth, 10)
    if (!isNaN(mw) && mw > 0 && width > mw) {
      const ratio = mw / width
      width = mw
      height = Math.max(1, Math.round(height * ratio))
    }
  }

  if (maxHeight) {
    const mh = parseInt(maxHeight, 10)
    if (!isNaN(mh) && mh > 0 && height > mh) {
      const ratio = mh / height
      height = mh
      width = Math.max(1, Math.round(width * ratio))
    }
  }

  // Build oEmbed response (photo type)
  const oembedResponse = {
    version: '1.0',
    type: 'photo',
    title: tile.title || 'Untitled',
    url: thumbnailUrl,
    width,
    height,
    provider_name: 'Boardwalker',
    provider_url: appOrigin,
  }

  // Return directly without data envelope (per oEmbed spec)
  return NextResponse.json(oembedResponse)
}
