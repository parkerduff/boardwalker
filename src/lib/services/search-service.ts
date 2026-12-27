import { isPersonal } from '@/lib/personal'
/**
 * Search Service
 *
 * Full-text search for tiles and boards using PostgreSQL tsvector.
 * Handles visibility rules: anonymous sees only public, authenticated sees owned + public + viewer access.
 */

import { db } from '@/lib/db/client'
import type { TileListItemDto, BoardListItemDto } from '@/lib/dto/types'
import { toTileListItemDto } from '@/lib/dto/tile-serializers'

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100

export interface SearchOptions {
  query: string
  userId?: string // null = anonymous
  pageSize?: number
  offset?: number // Use offset pagination for search
}

export interface BoardScopedSearchOptions {
  query: string
  boardId: string
  userId?: string
  shareToken?: string
  pageSize?: number
  offset?: number // Use offset pagination for search
}

export interface SearchTilesResult {
  tiles: TileListItemDto[]
  next_offset: number | null
}

export interface SearchBoardsResult {
  boards: BoardListItemDto[]
  next_offset: number | null
}

/**
 * Search tiles globally by title/caption.
 * Anonymous: only tiles on public boards.
 * Authenticated: owned tiles + tiles on public boards + tiles on boards where user is viewer.
 */
export async function searchTiles(options: SearchOptions): Promise<SearchTilesResult> {
  const { query, userId } = options
  const pageSize = Math.min(options.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const offset = options.offset ?? 0

  if (!query.trim()) {
    return { tiles: [], next_offset: null }
  }

  const tsQuery = formatTsQuery(query)

  // If query contained only punctuation/whitespace, return empty results
  if (!tsQuery) {
    return { tiles: [], next_offset: null }
  }

  // Build visibility condition
  let visibilityCondition: string
  if (isPersonal) {
    visibilityCondition = userId ? 't.owner_id = $2::uuid' : 'FALSE'
  } else if (userId) {
    // Authenticated: owned tiles OR public tiles OR tiles on public boards OR tiles on boards where user is viewer
    visibilityCondition = `
      (t.owner_id = $2::uuid OR t.visibility = 'public' OR EXISTS (
        SELECT 1 FROM "BoardTile" bt
        JOIN "Board" b ON bt.board_id = b.id
        WHERE bt.tile_id = t.id
        AND b.deleted_at IS NULL
        AND (
          b.visibility = 'public'
          OR b.owner_id = $2::uuid
          OR (b.visibility = 'private' AND EXISTS (
            SELECT 1 FROM "BoardViewer" bv WHERE bv.board_id = b.id AND bv.user_id = $2::uuid
          ))
        )
      ))
    `
  } else {
    // Anonymous: public tiles OR tiles on public boards
    visibilityCondition = `
      (t.visibility = 'public' OR EXISTS (
        SELECT 1 FROM "BoardTile" bt
        JOIN "Board" b ON bt.board_id = b.id
        WHERE bt.tile_id = t.id
        AND b.deleted_at IS NULL
        AND b.visibility = 'public'
      ))
    `
  }

  const params: (string | number)[] = [tsQuery]
  if (userId) params.push(userId)
  params.push(pageSize + 1) // fetch one extra to detect if there are more
  params.push(offset)

  // Explicitly list columns to avoid tsvector deserialization errors with Prisma.
  // Sort by recency rather than ts_rank: ranking requires Postgres to compute a
  // score for every match before applying LIMIT, which doesn't scale beyond a
  // few hundred thousand rows. Recency sort keeps results useful for a feed-style
  // product and lets the planner short-circuit on the LIMIT.
  const sql = `
    SELECT t.id, t.owner_id, t.source_url,
           t.title, t.caption, t.notes, t.metadata, t.visibility, t.deleted_at,
           t.purge_pending, t.created_at, t.updated_at, t.cover_media_id
    FROM "Tile" t
    WHERE t.deleted_at IS NULL
    AND t.search_vector @@ to_tsquery('english', $1)
    AND ${visibilityCondition}
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT $${userId ? '3' : '2'}
    OFFSET $${userId ? '4' : '3'}
  `

  type TileRow = {
    id: string
    owner_id: string
    source_url: string | null
    title: string | null
    caption: string | null
    notes: string | null
    metadata: unknown
    visibility: string
    deleted_at: Date | null
    purge_pending: boolean
    created_at: Date
    updated_at: Date
    cover_media_id: string | null
  }
  const tiles = (await db.$queryRawUnsafe(sql, ...params)) as TileRow[]

  const hasMore = tiles.length > pageSize
  const resultTiles = hasMore ? tiles.slice(0, pageSize) : tiles

  const tileDtosOrNull = await Promise.all(resultTiles.map(toTileListItemDto))
  const tileDtos = tileDtosOrNull.filter((t): t is TileListItemDto => t !== null)
  const nextOffset = hasMore ? offset + pageSize : null

  return { tiles: tileDtos, next_offset: nextOffset }
}

/**
 * Search boards globally by name/description.
 * Anonymous: only public boards.
 * Authenticated: owned boards + public boards + boards where user is viewer.
 * link_shared boards are excluded from global search for non-owners.
 */
export async function searchBoards(options: SearchOptions): Promise<SearchBoardsResult> {
  const { query, userId } = options
  const pageSize = Math.min(options.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const offset = options.offset ?? 0

  if (!query.trim()) {
    return { boards: [], next_offset: null }
  }

  const tsQuery = formatTsQuery(query)

  // If query contained only punctuation/whitespace, return empty results
  if (!tsQuery) {
    return { boards: [], next_offset: null }
  }

  // Build visibility condition
  let visibilityCondition: string
  if (isPersonal) {
    visibilityCondition = userId ? 'b.owner_id = $2::uuid' : 'FALSE'
  } else if (userId) {
    // Authenticated: owned OR public OR viewer (link_shared excluded for non-owners in global search)
    visibilityCondition = `
      (b.owner_id = $2::uuid
       OR b.visibility = 'public'
       OR (b.visibility = 'private' AND EXISTS (
         SELECT 1 FROM "BoardViewer" bv WHERE bv.board_id = b.id AND bv.user_id = $2::uuid
       )))
    `
  } else {
    // Anonymous: only public
    visibilityCondition = `b.visibility = 'public'`
  }

  const params: (string | number)[] = [tsQuery]
  if (userId) params.push(userId)
  params.push(pageSize + 1)
  params.push(offset)

  // See note in searchTiles: sort by recency rather than ts_rank to scale.
  // Boards use updated_at — active boards rank above stale ones.
  //
  // tile_count joins Tile to exclude soft-deleted rows. BoardTile rows are
  // preserved across tile soft-delete (so restore can recover placements),
  // so a raw COUNT(*) would inflate the visible count after deletions and
  // diverge from listUserBoards which already filters via Prisma _count.
  const sql = `
    SELECT b.id, b.owner_id, b.name, b.description, b.visibility, b.deleted_at,
           b.created_at, b.updated_at,
           (SELECT COUNT(*) FROM "BoardTile" bt
              JOIN "Tile" t ON bt.tile_id = t.id
              WHERE bt.board_id = b.id AND t.deleted_at IS NULL) as tile_count
    FROM "Board" b
    WHERE b.deleted_at IS NULL
    AND b.search_vector @@ to_tsquery('english', $1)
    AND ${visibilityCondition}
    ORDER BY b.updated_at DESC, b.id DESC
    LIMIT $${userId ? '3' : '2'}
    OFFSET $${userId ? '4' : '3'}
  `

  type BoardRow = {
    id: string
    owner_id: string
    name: string
    description: string | null
    visibility: string
    deleted_at: Date | null
    created_at: Date
    updated_at: Date
    tile_count: bigint
  }
  const boards = (await db.$queryRawUnsafe(sql, ...params)) as BoardRow[]

  const hasMore = boards.length > pageSize
  const resultBoards = hasMore ? boards.slice(0, pageSize) : boards

  const boardDtos = await Promise.all(
    resultBoards.map(async (board: BoardRow) => ({
      id: board.id,
      owner_id: board.owner_id,
      name: board.name,
      description: board.description,
      visibility: board.visibility as 'private' | 'public' | 'link_shared',
      tile_count: Number(board.tile_count),
      created_at: board.created_at.toISOString(),
      updated_at: board.updated_at.toISOString(),
    }))
  )

  const nextOffset = hasMore ? offset + pageSize : null

  return { boards: boardDtos, next_offset: nextOffset }
}

/**
 * Search tiles within a specific board.
 * Access must be validated via requireBoardAccess before calling.
 */
export async function searchBoardTiles(options: BoardScopedSearchOptions): Promise<SearchTilesResult> {
  const { query, boardId } = options
  const pageSize = Math.min(options.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const offset = options.offset ?? 0

  if (!query.trim()) {
    return { tiles: [], next_offset: null }
  }

  const tsQuery = formatTsQuery(query)

  // If query contained only punctuation/whitespace, return empty results
  if (!tsQuery) {
    return { tiles: [], next_offset: null }
  }

  const params: (string | number)[] = [tsQuery, boardId, pageSize + 1, offset]

  // See note in searchTiles: sort by recency rather than ts_rank to scale.
  const sql = `
    SELECT t.id, t.owner_id, t.source_url,
           t.title, t.caption, t.notes, t.metadata, t.visibility, t.deleted_at,
           t.purge_pending, t.created_at, t.updated_at, t.cover_media_id
    FROM "Tile" t
    JOIN "BoardTile" bt ON bt.tile_id = t.id
    WHERE bt.board_id = $2::uuid
    AND t.deleted_at IS NULL
    AND t.search_vector @@ to_tsquery('english', $1)
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT $3
    OFFSET $4
  `

  type TileRow = {
    id: string
    owner_id: string
    source_url: string | null
    title: string | null
    caption: string | null
    notes: string | null
    metadata: unknown
    visibility: string
    deleted_at: Date | null
    purge_pending: boolean
    created_at: Date
    updated_at: Date
    cover_media_id: string | null
  }
  const tiles = (await db.$queryRawUnsafe(sql, ...params)) as TileRow[]

  const hasMore = tiles.length > pageSize
  const resultTiles = hasMore ? tiles.slice(0, pageSize) : tiles

  const tileDtosOrNull = await Promise.all(resultTiles.map(toTileListItemDto))
  const tileDtos = tileDtosOrNull.filter((t): t is TileListItemDto => t !== null)
  const nextOffset = hasMore ? offset + pageSize : null

  return { tiles: tileDtos, next_offset: nextOffset }
}

/**
 * Minimum length for a single word to be eligible for prefix-matched search.
 * Words shorter than this match too many rows (e.g. "a:*" hits everything).
 */
export const MIN_SEARCH_WORD_LENGTH = 3

/**
 * Format user query for PostgreSQL tsquery.
 * - Escapes tsquery operators (`& | ! ( ) : * < > ' \`) per word, preserves
 *   Unicode letters/marks/numbers so `café`, `中文`, `привет` etc remain searchable.
 * - Drops words shorter than MIN_SEARCH_WORD_LENGTH (prevents unbounded scans)
 * - Words >= min length get prefix matching (`word:*`)
 * - Joined with AND (`&`)
 *
 * Returns empty string if no words qualify — callers must early-return in that case.
 */
function formatTsQuery(query: string): string {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    // Strip tsquery operators only; keep Unicode letters/marks/numbers/underscore.
    // \p{L} = letters, \p{M} = combining marks, \p{N} = numbers.
    .map((word) => word.replace(/[^\p{L}\p{M}\p{N}_]/gu, ''))
    .filter((word) => word.length >= MIN_SEARCH_WORD_LENGTH)
    .map((word) => `${word}:*`)
    .join(' & ')
}

/**
 * Browse public boards by a specific user.
 * Returns only public boards owned by that user.
 */
export async function listUserPublicBoards(
  targetUserId: string,
  options?: { pageSize?: number; offset?: number }
): Promise<SearchBoardsResult> {
  const pageSize = Math.min(options?.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const offset = options?.offset ?? 0

  const boards = await db.board.findMany({
    where: {
      owner_id: targetUserId,
      visibility: 'public',
      deleted_at: null,
    },
    include: {
      _count: {
        select: {
          board_tiles: {
            where: { tile: { deleted_at: null } },
          },
        },
      },
    },
    orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
    skip: offset,
    take: pageSize + 1,
  })

  const hasMore = boards.length > pageSize
  const resultBoards = hasMore ? boards.slice(0, pageSize) : boards

  const boardDtos: BoardListItemDto[] = resultBoards.map((board) => ({
    id: board.id,
    owner_id: board.owner_id,
    name: board.name,
    description: board.description,
    visibility: board.visibility as 'private' | 'public' | 'link_shared',
    tile_count: board._count.board_tiles,
    created_at: board.created_at.toISOString(),
    updated_at: board.updated_at.toISOString(),
  }))

  const nextOffset = hasMore ? offset + pageSize : null

  return { boards: boardDtos, next_offset: nextOffset }
}
