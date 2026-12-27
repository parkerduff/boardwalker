import { isPersonal } from '@/lib/personal'
/**
 * Search Service
 *
 * Full-text search for tiles and boards using PostgreSQL tsvector.
 * Handles visibility rules: anonymous sees only public, authenticated sees owned + public + viewer access.
 */

import { createHash } from 'node:crypto'
import { createNextCursor, validateCursor } from '@/lib/pagination'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db/client'
import { signAssets } from './signed-urls'
import { coverFromRow, type CoverRow } from './cover-row'
import type { TileListItemDto, BoardListItemDto } from '@/lib/dto/types'
import { toTileListItemDto, type TileListModel } from '@/lib/dto/tile-serializers'

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100

export interface SearchOptions {
  query: string
  userId?: string // null = anonymous
  pageSize?: number
  cursor?: string
  offset?: number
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
  next_cursor?: string | null
}

export interface SearchBoardsResult {
  boards: BoardListItemDto[]
  next_offset: number | null
  next_cursor?: string | null
}

function searchPage(options: SearchOptions, group: 'boards' | 'tiles', tsQuery: string) {
  const pageSize = Math.min(options.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const offset = options.cursor ? 0 : options.offset ?? 0
  const scope = [group, options.userId ?? 'anonymous', createHash('sha256').update(tsQuery).digest('hex')].join(':')
  const after = validateCursor(options.cursor, 'search', scope)
  const date = group === 'tiles' ? Prisma.sql`t.created_at` : Prisma.sql`t.updated_at`
  const boundary = after
    ? Prisma.sql`AND (${date}, t.id) < (${after.sortKey}::timestamp, ${after.itemId}::uuid)`
    : Prisma.empty

  function next<T extends { id: string; created_at: Date; updated_at: Date }>(rows: T[]) {
    return createNextCursor(rows.slice(0, pageSize), {
      resourceType: 'search', resourceId: scope, pageSize, hasMore: rows.length > pageSize,
      sortKeyName: group === 'tiles' ? 'created_at' : 'updated_at',
      sortKeyExtractor: row => (group === 'tiles' ? row.created_at : row.updated_at).toISOString(),
      itemIdExtractor: row => row.id,
    })
  }
  return { pageSize, offset, boundary, next }
}

function matchingIds(
  group: 'tiles' | 'boards',
  tsQuery: string,
  visibilityCondition: Prisma.Sql,
  { pageSize, offset, boundary }: ReturnType<typeof searchPage>
) {
  // A recency scan stops early for common terms but can walk the whole table
  // for missing terms. Sample recent text first. For sparse terms, use GIN to
  // collect a bounded candidate set. If it fills, fall back to the complete
  // ordered scan. The sample only selects a plan, never which rows are visible.
  const table = group === 'tiles' ? Prisma.sql`"Tile"` : Prisma.sql`"Board"`
  const date = group === 'tiles' ? Prisma.sql`t.created_at` : Prisma.sql`t.updated_at`
  const match = Prisma.sql`t.search_vector @@ to_tsquery('english', ${tsQuery})`
  const eligible = Prisma.sql`t.deleted_at IS NULL ${boundary}`
  const limit = Prisma.sql`ORDER BY ${date} DESC, t.id DESC LIMIT ${pageSize + 1} OFFSET ${offset}`
  // Tile candidates require placement lookups, board visibility is cheaper.
  const candidateLimit = group === 'tiles' ? 1280 : 5000
  return Prisma.sql`
    WITH candidates AS MATERIALIZED (
      SELECT t.id, ${date}, t.owner_id, t.visibility FROM ${table} t
      WHERE ${eligible} AND ${match} LIMIT ${candidateLimit}
    ), plan AS MATERIALIZED (
      SELECT CASE WHEN EXISTS (
        SELECT 1 FROM (
          SELECT t.search_vector FROM ${table} t WHERE ${eligible}
          ORDER BY ${date} DESC, t.id DESC LIMIT 1024
        ) t WHERE ${match} OFFSET 7
      ) THEN true ELSE (SELECT count(*) FROM candidates) = ${candidateLimit} END AS broad
    )
      (SELECT t.id FROM ${table} t
       WHERE (SELECT broad FROM plan) AND ${eligible} AND ${match} AND ${visibilityCondition}
       ${limit})
      UNION ALL
      (SELECT t.id FROM candidates t
       WHERE NOT (SELECT broad FROM plan) AND ${visibilityCondition}
       ${limit})
  `
}

type TileResult = TileListModel & CoverRow

// Apply visibility and pagination before loading covers. Keep missing covers in the
// page boundary so the next offset is independent of serialization failures.
async function loadTileResults(
  pageSql: Prisma.Sql,
  pageSize: number,
  offset: number,
  pagination?: ReturnType<typeof searchPage>
): Promise<SearchTilesResult> {
  const rows = await db.$queryRaw<TileResult[]>`
    SELECT page.*, a.id AS asset_id, a.width, a.height, a.bytes_display,
           a.image_sizes, a.signed_urls, a.signed_urls_expire_at
    FROM (${pageSql}) page
    LEFT JOIN "TileMedia" m ON m.id = page.cover_media_id
    LEFT JOIN "MediaAsset" a ON a.id = m.asset_id
    ORDER BY page.created_at DESC, page.id DESC
  `

  const page = rows.slice(0, pageSize).flatMap(row => {
    const cover_media = coverFromRow(row)
    return cover_media ? [{ ...row, cover_media }] : []
  })
  const urls = await signAssets(page.map(tile => tile.cover_media.asset))
  const tiles = await Promise.all(page.map(tile => toTileListItemDto(tile, urls)))
  return {
    tiles: tiles.filter((tile) => tile !== null),
    next_cursor: pagination?.next(rows),
    next_offset: rows.length > pageSize ? offset + pageSize : null,
  }
}

/**
 * Search tiles globally by title/caption.
 * Anonymous: only tiles on public boards.
 * Authenticated: owned tiles + tiles on public boards + tiles on boards where user is viewer.
 */
export async function searchTiles(options: SearchOptions): Promise<SearchTilesResult> {
  const { query, userId } = options
  const tsQuery = formatTsQuery(query)
  if (!tsQuery) return { tiles: [], next_offset: null, next_cursor: null }
  const pagination = searchPage(options, 'tiles', tsQuery)
  const { pageSize, offset } = pagination

  // Build visibility condition
  let visibilityCondition: Prisma.Sql
  if (isPersonal) {
    visibilityCondition = userId ? Prisma.sql`t.owner_id = ${userId}::uuid` : Prisma.sql`FALSE`
  } else if (userId) {
    // Authenticated: owned tiles OR public tiles OR tiles on public boards OR tiles on boards where user is viewer
    visibilityCondition = Prisma.sql`
      (t.owner_id = ${userId}::uuid OR t.visibility = 'public' OR EXISTS (
        SELECT 1 FROM "BoardTile" bt
        JOIN "Board" b ON bt.board_id = b.id
        WHERE bt.tile_id = t.id
        AND b.deleted_at IS NULL
        AND (
          b.visibility = 'public'
          OR b.owner_id = ${userId}::uuid
          OR (b.visibility = 'private' AND EXISTS (
            SELECT 1 FROM "BoardViewer" bv WHERE bv.board_id = b.id AND bv.user_id = ${userId}::uuid
          ))
        )
      ))
    `
  } else {
    // Anonymous: public tiles OR tiles on public boards
    visibilityCondition = Prisma.sql`
      (t.visibility = 'public' OR EXISTS (
        SELECT 1 FROM "BoardTile" bt
        JOIN "Board" b ON bt.board_id = b.id
        WHERE bt.tile_id = t.id
        AND b.deleted_at IS NULL
        AND b.visibility = 'public'
      ))
    `
  }

  const ids = matchingIds('tiles', tsQuery, visibilityCondition, pagination)
  const sql = Prisma.sql`
    WITH page AS MATERIALIZED (${ids})
    SELECT t.id, t.owner_id, t.source_url, t.product_url, t.title, t.caption, t.visibility,
           t.created_at, t.updated_at, t.cover_media_id
    FROM page JOIN "Tile" t ON t.id = page.id
  `

  return loadTileResults(sql, pageSize, offset, pagination)
}

/**
 * Search boards globally by name/description.
 * Anonymous: only public boards.
 * Authenticated: owned boards + public boards + boards where user is viewer.
 * link_shared boards are excluded from global search for non-owners.
 */
export async function searchBoards(options: SearchOptions): Promise<SearchBoardsResult> {
  const { query, userId } = options
  const tsQuery = formatTsQuery(query)
  if (!tsQuery) return { boards: [], next_offset: null, next_cursor: null }
  const pagination = searchPage(options, 'boards', tsQuery)
  const { pageSize, offset } = pagination

  let visibility = Prisma.sql`t.visibility = 'public'`
  if (isPersonal) {
    visibility = userId ? Prisma.sql`t.owner_id = ${userId}::uuid` : Prisma.sql`FALSE`
  } else if (userId) {
    visibility = Prisma.sql`(t.owner_id = ${userId}::uuid OR t.visibility = 'public'
      OR (t.visibility = 'private' AND EXISTS (
        SELECT 1 FROM "BoardViewer" bv WHERE bv.board_id = t.id AND bv.user_id = ${userId}::uuid
      )))`
  }

  // Apply pagination before counting live placements.
  const ids = matchingIds('boards', tsQuery, visibility, pagination)
  const sql = Prisma.sql`
    WITH page AS MATERIALIZED (${ids})
    SELECT b.id, b.owner_id, b.name, b.description, b.visibility, b.created_at, b.updated_at,
      (SELECT COUNT(*) FROM "BoardTile" bt JOIN "Tile" t ON bt.tile_id = t.id
       WHERE bt.board_id = b.id AND t.deleted_at IS NULL) AS tile_count
    FROM page JOIN "Board" b ON b.id = page.id ORDER BY b.updated_at DESC, b.id DESC
  `

  type BoardRow = {
    id: string
    owner_id: string
    name: string
    description: string | null
    visibility: string
    created_at: Date
    updated_at: Date
    tile_count: bigint
  }
  const boards = await db.$queryRaw<BoardRow[]>(sql)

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

  return { boards: boardDtos, next_offset: nextOffset, next_cursor: pagination.next(boards) }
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

  // See note in searchTiles: sort by recency rather than ts_rank to scale.
  const sql = Prisma.sql`
    SELECT t.id, t.owner_id, t.source_url, t.product_url,
           t.title, t.caption, t.visibility, t.created_at, t.updated_at, t.cover_media_id
    FROM "Tile" t
    JOIN "BoardTile" bt ON bt.tile_id = t.id
    WHERE bt.board_id = ${boardId}::uuid
    AND t.deleted_at IS NULL
    AND t.search_vector @@ to_tsquery('english', ${tsQuery})
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT ${pageSize + 1}
    OFFSET ${offset}
  `

  return loadTileResults(sql, pageSize, offset)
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
