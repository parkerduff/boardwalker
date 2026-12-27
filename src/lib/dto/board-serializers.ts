/**
 * Board DTO Serializers
 *
 * Pure functions mapping Prisma Board models to canonical DTOs.
 * Handles:
 * - Board list items with tile counts
 * - Board detail with paginated tiles
 * - Tile image URL generation
 */

import { signAssets, type SignedUrls } from '@/lib/services/signed-urls'
import type {
  BoardListItemDto,
  BoardDetailDto,
  BoardTileDto,
  Visibility,
} from './types'
import type {
  BoardWithTileCount,
  BoardDetailResult,
  BoardTileModel,
} from '@/lib/services/board-service'

export async function toBoardListItemDto(
  board: BoardWithTileCount
): Promise<BoardListItemDto> {
  return {
    id: board.id,
    owner_id: board.owner_id,
    name: board.name,
    description: board.description,
    visibility: board.visibility as Visibility,
    tile_count: board._count?.board_tiles ?? 0,
    created_at: board.created_at.toISOString(),
    updated_at: board.updated_at.toISOString(),
  }
}

export async function toBoardListItemDtoList(
  boards: BoardWithTileCount[]
): Promise<BoardListItemDto[]> {
  return Promise.all(boards.map(toBoardListItemDto))
}

function toBoardTileDto(boardTile: BoardTileModel, urls: Map<string, SignedUrls>): BoardTileDto | null {
  const tile = boardTile.tile

  const coverAsset = tile.cover_media?.asset
  if (!coverAsset) return null
  const signedUrls = urls.get(coverAsset.id)
  if (!signedUrls) return null

  const animated = !coverAsset.bytes_display

  return {
    id: tile.id,
    owner_id: tile.owner_id,
    title: tile.title,
    caption: tile.caption,
    source_url: tile.source_url,
    product_url: tile.product_url ?? null,
    visibility: (tile.visibility || 'private') as 'private' | 'public' | 'link_shared',
    image: {
      thumbnail_url: signedUrls.thumbnail,
      display_url: animated ? null : (signedUrls.display ?? null),
      original_url: signedUrls.original,
      width: coverAsset.width,
      height: coverAsset.height,
      animated,
    },
    media_count: tile._count?.media,
    created_at: tile.created_at.toISOString(),
    updated_at: tile.updated_at.toISOString(),
    board_tile_created_at: boardTile.created_at.toISOString(),
  }
}

export async function toBoardDetailDto(
  board: BoardDetailResult
): Promise<BoardDetailDto> {
  const urls = await signAssets(board.board_tiles.flatMap(({ tile }) =>
    tile.cover_media ? [tile.cover_media.asset] : []
  ))
  const tilesOrNull = board.board_tiles.map(row => toBoardTileDto(row, urls))
  const tiles = tilesOrNull.filter((t): t is BoardTileDto => t !== null)

  return {
    id: board.id,
    owner_id: board.owner_id,
    name: board.name,
    description: board.description,
    visibility: board.visibility as Visibility,
    owner: {
      id: board.owner.id,
      username: board.owner.username,
    },
    tiles,
    tile_count: board.tile_count,
    next_cursor: board.nextCursor,
    created_at: board.created_at.toISOString(),
    updated_at: board.updated_at.toISOString(),
  }
}
