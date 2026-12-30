/**
 * Tile DTO Serializers
 *
 * Pure functions mapping Prisma Tile models to canonical DTOs.
 * Handles:
 * - Signed URL generation (delegates to MediaAsset signed URLs)
 * - Notes omission for non-owners
 * - Animated asset fallback (display → original)
 * - Multi-media tiles (carousels): builds media[] from TileMedia + MediaAsset
 *
 * The serializer reads dimensions, animated flag, and signed URLs from
 * the cover MediaAsset (resolved via Tile.cover_media). Callers can
 * preload via `include: { cover_media: { include: { asset: true } } }`
 * to avoid the per-tile lookup; otherwise the serializer issues one
 * extra keyed query per tile.
 */

import { db } from '@/lib/db/client'
import { getAssetSignedUrls } from '@/lib/services/tile-service'
import { signAssets, type SignedUrls } from '@/lib/services/signed-urls'
import type {
  TileDetailDto,
  TileImageDto,
  TileListItemDto,
  TileMediaItemDto,
} from './types'

export interface ImageSizes {
  thumbnail: string
  display?: string | null
  original: string
}

interface CoverAssetForSerializer {
  id: string
  width: number
  height: number
  bytes_display: bigint | null
  image_sizes: unknown
  signed_urls: unknown
  signed_urls_expire_at: Date | null
}

export interface TileModel {
  id: string
  owner_id: string
  source_url: string | null
  product_url?: string | null
  title: string | null
  caption: string | null
  notes: string | null
  metadata: unknown
  visibility: string
  deleted_at: Date | null
  purge_pending: boolean
  created_at: Date
  updated_at: Date
  /**
   * Optional preloaded cover asset, saves a per-tile query when the
   * caller opted into `include: { cover_media: { include: { asset } } }`.
   */
  cover_media_id?: string | null
  cover_media?: {
    asset: CoverAssetForSerializer
  } | null
  /**
   * Optional Prisma `_count` shape. Callers opt in by including
   * `_count: { select: { media: true } }` in their query so the
   * serializer can populate `media_count` without an extra DB call.
   */
  _count?: {
    media?: number
  }
}

export type TileListModel = Pick<TileModel,
  'id' | 'owner_id' | 'title' | 'caption' | 'source_url' | 'product_url' | 'visibility' |
  'created_at' | 'updated_at' | 'cover_media' | '_count'
>

export interface TileWithBoards extends TileModel {
  board_tiles?: Array<{
    board: {
      id: string
      name: string
    }
    created_at: Date
  }>
}

function isAssetAnimated(asset: { image_sizes: unknown; bytes_display: bigint | null }): boolean {
  const sizes = asset.image_sizes as ImageSizes | null
  return !sizes?.display && asset.bytes_display === null
}

async function resolveCoverAssetForSerializer(
  tile: TileListModel
): Promise<CoverAssetForSerializer | null> {
  if (tile.cover_media?.asset) return tile.cover_media.asset

  const fetched = await db.tile.findUnique({
    where: { id: tile.id },
    select: {
      cover_media: {
        select: {
          asset: {
            select: {
              id: true,
              width: true,
              height: true,
              bytes_display: true,
              image_sizes: true,
              signed_urls: true,
              signed_urls_expire_at: true,
            },
          },
        },
      },
    },
  })
  return fetched?.cover_media?.asset ?? null
}

async function generateImageDto(tile: TileListModel, urls?: Map<string, SignedUrls>): Promise<TileImageDto | null> {
  const asset = await resolveCoverAssetForSerializer(tile)
  if (!asset) return null

  const signedUrls = urls ? urls.get(asset.id) : await getAssetSignedUrls(asset)
  if (!signedUrls) return null

  const animated = isAssetAnimated(asset)

  return {
    thumbnail_url: signedUrls.thumbnail,
    display_url: animated ? null : (signedUrls.display ?? null),
    original_url: signedUrls.original,
    width: asset.width,
    height: asset.height,
    animated,
  }
}

interface TileMediaWithAsset {
  id: string
  position: number
  asset: CoverAssetForSerializer
}

function toTileMediaItemDto(
  m: TileMediaWithAsset,
  signed?: SignedUrls
): TileMediaItemDto | null {
  if (!signed) return null

  const animated = isAssetAnimated(m.asset)

  return {
    id: m.id,
    position: m.position,
    thumbnail_url: signed.thumbnail,
    display_url: animated ? null : (signed.display ?? null),
    original_url: signed.original,
    width: m.asset.width,
    height: m.asset.height,
    animated,
  }
}

/**
 * Load TileMedia + MediaAsset rows for a tile, ordered by position,
 * returning the array shape the serializer expects.
 */
async function loadTileMedia(tileId: string): Promise<TileMediaWithAsset[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await (db.tileMedia as any).findMany({
    where: { tile_id: tileId },
    orderBy: { position: 'asc' },
    select: {
      id: true,
      position: true,
      asset: {
        select: {
          id: true,
          width: true,
          height: true,
          bytes_display: true,
          image_sizes: true,
          signed_urls: true,
          signed_urls_expire_at: true,
        },
      },
    },
  })
  return rows as TileMediaWithAsset[]
}


export async function getTileMediaItems(tileId: string) {
  const mediaRows = await loadTileMedia(tileId)
  const urls = await signAssets(mediaRows.map(row => row.asset))
  return mediaRows.map(row => toTileMediaItemDto(row, urls.get(row.asset.id))).filter((m): m is TileMediaItemDto => m !== null)
}

export async function toTileListItemDto(tile: TileListModel, urls?: Map<string, SignedUrls>): Promise<TileListItemDto | null> {
  const image = await generateImageDto(tile, urls)
  if (!image) return null

  const dto: TileListItemDto = {
    id: tile.id,
    owner_id: tile.owner_id,
    title: tile.title,
    caption: tile.caption,
    source_url: tile.source_url,
    product_url: tile.product_url ?? null,
    visibility: (tile.visibility || 'private') as 'private' | 'public' | 'link_shared',
    image,
    created_at: tile.created_at.toISOString(),
    updated_at: tile.updated_at.toISOString(),
  }

  if (typeof tile._count?.media === 'number') {
    dto.media_count = tile._count.media
  }

  return dto
}

export interface TileDetailOptions {
  isOwner: boolean
  accessibleBoards?: Array<{ id: string; name: string }>
}

export async function toTileDetailDto(
  tile: TileWithBoards,
  options: TileDetailOptions
): Promise<TileDetailDto | null> {
  const listItem = await toTileListItemDto(tile)
  if (!listItem) return null

  // Load full media list for the carousel-aware detail view.
  const mediaItems = await getTileMediaItems(tile.id)

  // Defensive: detail DTO requires at least one media. If signed-URL
  // generation failed for everything, refuse to serialize so callers
  // surface a useful error rather than rendering a half-broken tile.
  if (mediaItems.length === 0) return null

  const metadata = tile.metadata as {
    page_title?: string
    page_description?: string
    extracted_from?: string
    skipped_images?: number
  } | null

  const dto: TileDetailDto = {
    ...listItem,
    media: mediaItems,
    media_count: listItem.media_count ?? mediaItems.length,
    metadata,
    accessible_boards: options.accessibleBoards,
  }

  if (options.isOwner && tile.notes) {
    dto.notes = tile.notes
  }

  return dto
}

export async function toTileDetailDtoList(
  tiles: TileModel[],
  isOwner: boolean
): Promise<TileDetailDto[]> {
  const results = await Promise.all(
    tiles.map((tile) =>
      toTileDetailDto(tile, { isOwner, accessibleBoards: undefined })
    )
  )
  return results.filter((dto): dto is TileDetailDto => dto !== null)
}
