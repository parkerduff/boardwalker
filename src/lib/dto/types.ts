/**
 * Canonical DTO Types
 *
 * Wire contracts used consistently across Server Actions and Route Handlers.
 * All IDs are UUID strings. All timestamps are ISO-8601 strings.
 */

export type UUID = string
export type IsoDateTime = string
export type Visibility = 'private' | 'public' | 'link_shared'

export type PaginatedListResponseDto<T> = {
  data: T[]
  next_cursor: string | null
}

export type TileImageDto = {
  thumbnail_url: string
  display_url: string | null
  original_url: string
  width: number
  height: number
  animated: boolean
}

/**
 * Per-image entry in a multi-media (carousel) tile. The `image` field on
 * the parent DTO mirrors the cover (position 0) for backward compatibility.
 */
export type TileMediaItemDto = {
  id: UUID // TileMedia row id; stable handle for reordering/removal
  position: number
  thumbnail_url: string
  display_url: string | null
  original_url: string
  width: number
  height: number
  animated: boolean
}

export type TileListItemDto = {
  id: UUID
  owner_id: UUID
  title: string | null
  caption: string | null
  source_url: string | null
  product_url?: string | null
  visibility: Visibility
  image: TileImageDto
  /**
   * Total number of media on this tile. Optional: present when callers
   * opt in by including `_count: { select: { media: true } }` in their
   * Prisma query. UIs should treat absence as "unknown / single".
   */
  media_count?: number
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

export type TileDetailDto = TileListItemDto & {
  /**
   * Ordered list of all media on the tile (length >= 1). The first
   * entry is the cover and matches the legacy `image` field.
   */
  media: TileMediaItemDto[]
  metadata: {
    page_title?: string
    page_description?: string
    extracted_from?: string
    /** Photos in the source that could not be saved. */
    skipped_images?: number
  } | null
  notes?: string | null
  accessible_boards?: Array<{ id: UUID; name: string }>
}

export type BoardPlacementSuggestionDto = {
  id: UUID
  name: string
  description: string | null
  visibility: Visibility
}

export type BoardListItemDto = {
  id: UUID
  owner_id: UUID
  name: string
  description: string | null
  visibility: Visibility
  tile_count: number
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

export type BoardTileDto = TileListItemDto & {
  board_tile_created_at: IsoDateTime
}


export type BoardDetailDto = {
  id: UUID
  owner_id: UUID
  name: string
  description: string | null
  visibility: Visibility
  owner: { id: UUID; username: string | null }
  tiles: BoardTileDto[]
  tile_count: number
  next_cursor: string | null
  created_at: IsoDateTime
  updated_at: IsoDateTime
}

export type TilePreviewImageDto = {
  src: string
  alt: string | null
  width: number | null
  height: number | null
}

export type TilePreviewDto = {
  images: TilePreviewImageDto[]
  page_title: string | null
  page_url: string
}

export type ShareLinkListItemDto = {
  id: UUID
  name: string | null
  created_at: IsoDateTime
  revoked_at: IsoDateTime | null
}

export type ShareLinkCreatedDto = ShareLinkListItemDto & {
  share_token: string
  share_url: string
}

export type ViewerListItemDto = {
  user_id: UUID
  email: string
  username: string | null
  invited_at: IsoDateTime
}

export type BookmarkGroupsDto = {
  tiles: TileListItemDto[]
  boards: BoardListItemDto[]
  users: Array<{ id: UUID; username: string | null; created_at: IsoDateTime }>
}

export type TrashItemDto =
  | ({ type: 'tile'; deleted_at: IsoDateTime } & TileListItemDto)
  | ({ type: 'board'; deleted_at: IsoDateTime } & BoardListItemDto)

export type ApiKeyScope =
  | 'boards:read'
  | 'boards:write'
  | 'boards:delete'
  | 'tiles:read'
  | 'tiles:write'
  | 'tiles:delete'
  | 'search:read'

export const DEFAULT_API_KEY_SCOPES: ApiKeyScope[] = [
  'boards:read',
  'boards:write',
  'tiles:read',
  'tiles:write',
  'search:read',
]

export type ApiKeyListItemDto = {
  id: UUID
  name: string
  scopes: ApiKeyScope[]
  key_prefix: string
  last_used_at: IsoDateTime | null
  revoked_at: IsoDateTime | null
  created_at: IsoDateTime
}

export type ApiKeyCreatedDto = ApiKeyListItemDto & {
  key: string
}

export type SuccessDto = {
  success: true
}

export type BoardTilePlacementDto = {
  board_id: UUID
  tile_id: UUID
}

export type BoardTileMoveDto = {
  tile_id: UUID
  source_board_id: UUID
  destination_board_id: UUID
}

export type BookmarkCreatedDto = {
  type: 'tile' | 'board' | 'user'
  target_id: UUID
}

export type MeDto = {
  id: UUID
  email: string
  username: string | null
  storage_used: number
  storage_limit: number
  created_at: IsoDateTime
}
