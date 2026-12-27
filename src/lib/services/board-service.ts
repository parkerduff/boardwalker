import { isPersonal } from '@/lib/personal'
/**
 * Board Service
 *
 * Service-layer functions for board creation and management.
 * Handles board CRUD, listing, pagination, and soft-delete.
 */

import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { coverFromRow, type CoverRow } from './cover-row'
import { db } from '@/lib/db/client'
import type { Visibility } from '@/lib/dto/types'
import { validateCursor, createNextCursor, CursorError } from '@/lib/pagination'

export class BoardServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 400
  ) {
    super(message)
    this.name = 'BoardServiceError'
  }
}

export interface BoardModel {
  id: string
  owner_id: string
  name: string
  description: string | null
  visibility: string
  deleted_at: Date | null
  created_at: Date
  updated_at: Date
}

type DashboardBoard = Omit<BoardModel, 'deleted_at'> & {
  tile_count: bigint
  asset_id: string | null
  signed_urls: unknown
  signed_urls_expire_at: Date | null
  image_sizes: unknown
}

export function listDashboardBoards(userId: string) {
  // Prisma's nested take: 1 transfers every placement before trimming per board.
  // Count and rank only live tiles on the selected boards, then join the winning assets.
  return db.$queryRaw<DashboardBoard[]>`
    WITH recent AS (
      SELECT id, owner_id, name, description, visibility, created_at, updated_at
      FROM "Board" b
      WHERE deleted_at IS NULL AND (
        owner_id = ${userId}::uuid
        ${isPersonal ? Prisma.empty : Prisma.sql`OR (visibility = 'private' AND EXISTS (
          SELECT 1 FROM "BoardViewer" bv WHERE bv.board_id = b.id AND bv.user_id = ${userId}::uuid
        ))`}
      )
      ORDER BY updated_at DESC, id DESC
      LIMIT 50
    ), covers AS (
      SELECT DISTINCT ON (bt.board_id) bt.board_id, t.cover_media_id,
             count(*) OVER (PARTITION BY bt.board_id) AS tile_count
      FROM recent r
      JOIN "BoardTile" bt ON bt.board_id = r.id
      JOIN "Tile" t ON t.id = bt.tile_id AND t.deleted_at IS NULL
      ORDER BY bt.board_id, bt.is_cover DESC, bt.created_at, bt.tile_id
    )
    SELECT r.*, coalesce(c.tile_count, 0) AS tile_count,
           a.id AS asset_id, a.signed_urls, a.signed_urls_expire_at, a.image_sizes
    FROM recent r
    LEFT JOIN covers c ON c.board_id = r.id
    LEFT JOIN "TileMedia" m ON m.id = c.cover_media_id
    LEFT JOIN "MediaAsset" a ON a.id = m.asset_id
    ORDER BY r.updated_at DESC, r.id DESC
  `
}

export interface BoardWithTileCount extends BoardModel {
  _count?: {
    board_tiles: number
  }
}

export interface BoardWithOwner extends BoardModel {
  owner: {
    id: string
    username: string | null
  }
}

export interface BoardTileModel {
  tile_id: string
  created_at: Date
  tile: {
    id: string
    owner_id: string
    source_url: string | null
    title: string | null
    caption: string | null
    notes: string | null
    visibility: string
    created_at: Date
    updated_at: Date
    cover_media_id: string | null
    /**
     * Cover MediaAsset, included via Prisma when callers want preloaded
     * dimensions and signed URLs. The DTO serializer reads from this
     * shape; absence triggers a per-tile lookup.
     */
    cover_media?: {
      asset: {
        id: string
        width: number
        height: number
        bytes_display: bigint | null
        image_sizes: unknown
        signed_urls: unknown
        signed_urls_expire_at: Date | null
      }
    } | null
    /**
     * Number of TileMedia rows on the tile, surfaced via Prisma _count.
     */
    _count?: {
      media: number
    }
  }
}

export interface BoardDetailResult extends BoardWithOwner {
  board_tiles: BoardTileModel[]
  nextCursor: string | null
  /**
   * Total non-deleted tiles on the board, independent of the current page.
   * `board_tiles.length` only reflects the current page (≤ pageSize), so
   * headers/UI that want a true count must read this field.
   */
  tile_count: number
}

export interface CreateBoardOptions {
  userId: string
  name: string
  description?: string
  visibility?: Visibility
}

export interface UpdateBoardOptions {
  name?: string
  description?: string | null
  visibility?: Visibility
}

export type BoardSortOrder = 'updated_at_desc' | 'created_at_desc' | 'name_asc' | 'name_desc'
export type BoardFilter = 'owned' | 'shared' | 'all'

export interface ListBoardsOptions {
  cursor?: string
  pageSize?: number
  sort?: BoardSortOrder
  filter?: BoardFilter
}

const MAX_NAME_LENGTH = 100
const MAX_DESCRIPTION_LENGTH = 2000
const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100

function validateName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) {
    throw new BoardServiceError('Board name is required', 'NAME_REQUIRED')
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new BoardServiceError(
      `Board name must be ${MAX_NAME_LENGTH} characters or less`,
      'NAME_TOO_LONG'
    )
  }
  return trimmed
}

function validateDescription(description?: string | null): string | null {
  if (!description) return null
  const trimmed = description.trim()
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw new BoardServiceError(
      `Board description must be ${MAX_DESCRIPTION_LENGTH} characters or less`,
      'DESCRIPTION_TOO_LONG'
    )
  }
  return trimmed || null
}

function validateVisibility(visibility?: string): Visibility {
  if (isPersonal && visibility && visibility !== 'private') {
    throw new BoardServiceError('Sharing is unavailable', 'INVALID_VISIBILITY')
  }
  if (!visibility) return 'private'
  const valid: Visibility[] = ['private', 'public', 'link_shared']
  if (!valid.includes(visibility as Visibility)) {
    throw new BoardServiceError(
      `Invalid visibility. Must be one of: ${valid.join(', ')}`,
      'INVALID_VISIBILITY'
    )
  }
  return visibility as Visibility
}

export async function createBoard(options: CreateBoardOptions): Promise<BoardModel> {
  const { userId } = options
  const name = validateName(options.name)
  const description = validateDescription(options.description)
  const visibility = validateVisibility(options.visibility)

  const board = await db.board.create({
    data: {
      id: randomUUID(),
      owner_id: userId,
      name,
      description,
      visibility,
    },
  })

  return board
}

const UNSORTED_BOARD_NAME = 'Unsorted'

/**
 * Get or create the user's "Unsorted" board.
 * This is the default board for tiles uploaded without a specific board.
 *
 * NOTE: Uses SERIALIZABLE isolation to prevent duplicate creation under concurrency.
 * For optimal performance, consider adding a partial unique index:
 *   CREATE UNIQUE INDEX board_owner_unsorted_unique ON "Board" (owner_id)
 *   WHERE name = 'Unsorted' AND deleted_at IS NULL;
 */
const UNSORTED_MAX_RETRIES = 3

export async function getOrCreateUnsortedBoard(userId: string): Promise<BoardModel> {
  for (let attempt = 0; attempt < UNSORTED_MAX_RETRIES; attempt++) {
    try {
      // Use SERIALIZABLE isolation to prevent race conditions creating duplicate Unsorted boards
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return await db.$transaction(async (tx: any) => {
        // Try to find existing Unsorted board
        const existing = await tx.board.findFirst({
          where: {
            owner_id: userId,
            name: UNSORTED_BOARD_NAME,
            deleted_at: null,
          },
        })

        if (existing) return existing

        // Create new Unsorted board within the transaction
        const id = randomUUID()
        return tx.board.create({
          data: {
            id,
            owner_id: userId,
            name: UNSORTED_BOARD_NAME,
            description: 'Default board for uploaded tiles',
            visibility: 'private',
          },
        })
      }, {
        isolationLevel: 'Serializable',
      })
    } catch (error: unknown) {
      // Retry on serialization failure (Prisma P2034 or PostgreSQL 40001)
      const isSerializationError =
        error instanceof Error &&
        (error.message?.includes('P2034') ||
         error.message?.includes('could not serialize access'))
      if (isSerializationError && attempt < UNSORTED_MAX_RETRIES - 1) {
        continue
      }
      throw error
    }
  }
  // Unreachable, but satisfies TypeScript
  throw new BoardServiceError('Failed to get or create Unsorted board after retries', 'INTERNAL', 500)
}

export async function getBoardById(boardId: string): Promise<BoardModel | null> {
  const board = await db.board.findUnique({
    where: { id: boardId },
  })
  return board
}

export async function getBoardDetail(
  boardId: string,
  options?: { cursor?: string; pageSize?: number }
): Promise<BoardDetailResult | null> {
  const pageSize = Math.min(options?.pageSize ?? 50, MAX_PAGE_SIZE)

  // Parse and validate signed cursor if provided
  let cursorTileId: string | undefined
  let cursorCreatedAt: Date | undefined
  if (options?.cursor) {
    try {
      const parsed = validateCursor(options.cursor, 'board_tiles', boardId)
      if (parsed) {
        cursorTileId = parsed.itemId
        cursorCreatedAt = new Date(parsed.sortKey)
      }
    } catch (err) {
      if (err instanceof CursorError) {
        throw new BoardServiceError(err.message, 'INVALID_CURSOR', 400)
      }
      throw err
    }
  }

  const beforeCursor = cursorCreatedAt && cursorTileId
    ? Prisma.sql`AND (bt.created_at, bt.tile_id) < (${cursorCreatedAt.toISOString()}::timestamp, ${cursorTileId}::uuid)`
    : Prisma.empty

  type BoardTileRow = Omit<BoardTileModel['tile'], 'cover_media' | '_count'> & CoverRow & {
    placed_at: Date
    media_count: number
  }

  // Limit placements before loading assets and counting media. Prisma's nested
  // _count aggregates the entire TileMedia table even for a ten-tile board.
  const [board, rows] = await Promise.all([
    db.board.findUnique({
      where: { id: boardId },
      include: {
        owner: { select: { id: true, username: true } },
        _count: { select: { board_tiles: { where: { tile: { deleted_at: null } } } } },
      },
    }),
    db.$queryRaw<BoardTileRow[]>`
      SELECT page.*, a.id AS asset_id, a.width, a.height, a.bytes_display,
             a.image_sizes, a.signed_urls, a.signed_urls_expire_at,
             (SELECT count(*)::int FROM "TileMedia" WHERE tile_id = page.id) AS media_count
      FROM (
        SELECT bt.created_at AS placed_at, t.id, t.owner_id, t.source_url, t.title,
               t.caption, t.notes, t.visibility, t.created_at, t.updated_at, t.cover_media_id
        FROM "BoardTile" bt
        JOIN "Tile" t ON t.id = bt.tile_id AND t.deleted_at IS NULL
        WHERE bt.board_id = ${boardId}::uuid ${beforeCursor}
        ORDER BY bt.created_at DESC, bt.tile_id DESC
        LIMIT ${pageSize + 1}
      ) page
      LEFT JOIN "TileMedia" m ON m.id = page.cover_media_id
      LEFT JOIN "MediaAsset" a ON a.id = m.asset_id
      ORDER BY page.placed_at DESC, page.id DESC
    `,
  ])

  if (!board) return null

  const hasMore = rows.length > pageSize
  const tiles = rows.slice(0, pageSize).map((row) => ({
    tile_id: row.id,
    created_at: row.placed_at,
    tile: { ...row, cover_media: coverFromRow(row), _count: { media: row.media_count } },
  }))

  // Generate signed next cursor
  const nextCursor = createNextCursor(tiles, {
    resourceType: 'board_tiles',
    resourceId: boardId,
    sortKeyName: 'created_at',
    sortKeyExtractor: (bt) => bt.created_at.toISOString(),
    itemIdExtractor: (bt) => bt.tile_id,
    pageSize,
    hasMore,
  })

  return {
    ...board,
    board_tiles: tiles,
    nextCursor,
    tile_count: board._count.board_tiles,
  }
}

export async function updateBoard(
  boardId: string,
  userId: string,
  updates: UpdateBoardOptions
): Promise<BoardModel> {
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  const data: {
    name?: string
    description?: string | null
    visibility?: string
    updated_at?: Date
  } = {}

  if (updates.name !== undefined) {
    data.name = validateName(updates.name)
  }

  if (updates.description !== undefined) {
    data.description = validateDescription(updates.description)
  }

  const oldVisibility = board.visibility
  let newVisibility: Visibility | undefined

  if (updates.visibility !== undefined) {
    newVisibility = validateVisibility(updates.visibility)
    data.visibility = newVisibility
  }

  if (Object.keys(data).length === 0) {
    return board
  }

  data.updated_at = new Date()

  // Handle visibility change side-effects
  // Any transition → private auto-revokes all active BoardShareLinks
  if (newVisibility === 'private' && oldVisibility !== 'private') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await db.$transaction(async (tx: any) => {
      await tx.boardShareLink.updateMany({
        where: {
          board_id: boardId,
          revoked_at: null,
        },
        data: {
          revoked_at: new Date(),
        },
      })

      return tx.board.update({
        where: { id: boardId },
        data,
      })
    })
  }

  const updated = await db.board.update({
    where: { id: boardId },
    data,
  })

  return updated
}

export async function deleteBoard(boardId: string, userId: string): Promise<BoardModel> {
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.deleted_at) {
    throw new BoardServiceError('Board is already deleted', 'ALREADY_DELETED', 400)
  }

  // Soft-delete: keep BoardTile rows so restore can recover tile memberships.
  // Queries already filter by board.deleted_at, and permanent delete cascades via FK.
  const deleted = await db.board.update({
    where: { id: boardId },
    data: { deleted_at: new Date() },
  })

  return deleted
}

export async function restoreBoard(boardId: string, userId: string): Promise<BoardModel> {
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (!board.deleted_at) {
    throw new BoardServiceError('Board is not deleted', 'NOT_DELETED', 400)
  }

  const restored = await db.board.update({
    where: { id: boardId },
    data: { deleted_at: null },
  })

  return restored
}

export async function listUserBoards(
  userId: string,
  options?: ListBoardsOptions
): Promise<{ boards: BoardWithTileCount[]; nextCursor: string | null }> {
  const pageSize = Math.min(options?.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
  const sort = options?.sort ?? 'updated_at_desc'
  if (isPersonal && options?.filter === 'shared') return { boards: [], nextCursor: null }
  const filter = isPersonal ? 'owned' : options?.filter ?? 'owned'

  // Cursor is scoped to userId + sort + filter to prevent replay across different list modes
  const cursorScope = `${userId}:${sort}:${filter}`

  // Parse and validate signed cursor if provided
  let cursorBoardId: string | undefined
  let cursorSortKey: string | undefined
  if (options?.cursor) {
    try {
      const parsed = validateCursor(options.cursor, 'boards', cursorScope)
      if (parsed) {
        cursorBoardId = parsed.itemId
        cursorSortKey = parsed.sortKey
      }
    } catch (err) {
      if (err instanceof CursorError) {
        throw new BoardServiceError(err.message, 'INVALID_CURSOR', 400)
      }
      throw err
    }
  }

  // Build base where clause based on filter
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const baseWhere: any =
    filter === 'owned'
      ? { deleted_at: null, owner_id: userId }
      : filter === 'shared'
        ? { deleted_at: null, visibility: 'private', board_viewers: { some: { user_id: userId } } }
        : {
            deleted_at: null,
            OR: [
              { owner_id: userId },
              { visibility: 'private', board_viewers: { some: { user_id: userId } } },
            ],
          }

  // Build orderBy and keyset condition based on sort
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let orderBy: any[]
  let sortKeyName: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let sortKeyExtractor: (board: any) => string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let keysetCondition: any | undefined

  switch (sort) {
    case 'created_at_desc':
      orderBy = [{ created_at: 'desc' }, { id: 'asc' }]
      sortKeyName = 'created_at'
      sortKeyExtractor = (b) => b.created_at.toISOString()
      if (cursorSortKey && cursorBoardId) {
        const cursorDate = new Date(cursorSortKey)
        keysetCondition = {
          OR: [
            { created_at: { lt: cursorDate } },
            { created_at: cursorDate, id: { gt: cursorBoardId } },
          ],
        }
      }
      break
    case 'name_asc':
      orderBy = [{ name: 'asc' }, { id: 'asc' }]
      sortKeyName = 'name'
      sortKeyExtractor = (b) => b.name
      if (cursorSortKey && cursorBoardId) {
        keysetCondition = {
          OR: [
            { name: { gt: cursorSortKey } },
            { name: cursorSortKey, id: { gt: cursorBoardId } },
          ],
        }
      }
      break
    case 'name_desc':
      orderBy = [{ name: 'desc' }, { id: 'asc' }]
      sortKeyName = 'name'
      sortKeyExtractor = (b) => b.name
      if (cursorSortKey && cursorBoardId) {
        keysetCondition = {
          OR: [
            { name: { lt: cursorSortKey } },
            { name: cursorSortKey, id: { gt: cursorBoardId } },
          ],
        }
      }
      break
    case 'updated_at_desc':
    default:
      orderBy = [{ updated_at: 'desc' }, { id: 'asc' }]
      sortKeyName = 'updated_at'
      sortKeyExtractor = (b) => b.updated_at.toISOString()
      if (cursorSortKey && cursorBoardId) {
        const cursorDate = new Date(cursorSortKey)
        keysetCondition = {
          OR: [
            { updated_at: { lt: cursorDate } },
            { updated_at: cursorDate, id: { gt: cursorBoardId } },
          ],
        }
      }
      break
  }

  // Merge base where with keyset condition
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const whereClause: any = keysetCondition
    ? { AND: [baseWhere, keysetCondition] }
    : baseWhere

  const boards = await db.board.findMany({
    where: whereClause,
    orderBy,
    take: pageSize + 1,
    include: {
      _count: {
        select: {
          board_tiles: {
            where: {
              tile: {
                deleted_at: null,
              },
            },
          },
        },
      },
    },
  })

  const hasMore = boards.length > pageSize
  if (hasMore) boards.pop()

  // Generate signed next cursor scoped to userId + sort + filter
  const nextCursor = createNextCursor(boards, {
    resourceType: 'boards',
    resourceId: cursorScope,
    sortKeyName,
    sortKeyExtractor,
    itemIdExtractor: (b) => b.id,
    pageSize,
    hasMore,
  })

  return {
    boards,
    nextCursor,
  }
}

export interface DeletedBoardItem {
  id: string
  type: 'board'
  name: string
  deleted_at: Date
}

export async function listDeletedBoards(
  userId: string,
  options?: { cursor?: string; pageSize?: number }
): Promise<{ items: DeletedBoardItem[]; nextCursor: string | null }> {
  const pageSize = Math.min(options?.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)

  const boards = await db.board.findMany({
    where: {
      owner_id: userId,
      deleted_at: { not: null },
    },
    orderBy: [{ deleted_at: 'desc' }, { id: 'asc' }],
    take: pageSize + 1,
    ...(options?.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
  })

  const hasMore = boards.length > pageSize
  if (hasMore) boards.pop()

  const items: DeletedBoardItem[] = boards.map((board: BoardModel) => ({
    id: board.id,
    type: 'board' as const,
    name: board.name,
    deleted_at: board.deleted_at!,
  }))

  return {
    items,
    nextCursor: hasMore && boards.length > 0 ? boards[boards.length - 1].id : null,
  }
}

// ============================================================================
// Board-Tile Operations
// ============================================================================

const MAX_TILES_PER_BOARD = 50000

export interface BoardTilePlacement {
  board_id: string
  tile_id: string
  created_at: Date
}

/**
 * Lock a board row and re-check the tile cap inside the caller's
 * transaction. Prevents concurrent inserts from exceeding
 * MAX_TILES_PER_BOARD: every code path that adds a BoardTile must call
 * this first so per-board operations are serialized at the DB level.
 *
 * Throws BOARD_TILE_LIMIT (400) on overflow.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function lockBoardAndAssertTileCapacity(tx: any, boardId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${boardId}::uuid FOR UPDATE`
  const currentCount = await tx.boardTile.count({ where: { board_id: boardId } })
  if (currentCount >= MAX_TILES_PER_BOARD) {
    throw new BoardServiceError(
      `Board has reached the maximum of ${MAX_TILES_PER_BOARD} tiles`,
      'BOARD_TILE_LIMIT',
      400
    )
  }
}

export async function addTileToBoard(
  boardId: string,
  tileId: string,
  userId: string
): Promise<BoardTilePlacement> {
  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
    include: {
      _count: {
        select: { board_tiles: true },
      },
    },
  })

  if (!board || board.deleted_at) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Verify tile exists, not deleted, and owned by user
  const tile = await db.tile.findUnique({
    where: { id: tileId },
  })

  if (!tile || tile.deleted_at) {
    throw new BoardServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  if (tile.owner_id !== userId) {
    throw new BoardServiceError('Tile not found', 'TILE_NOT_FOUND', 404)
  }

  // Check if tile is already on the board
  const existing = await db.boardTile.findUnique({
    where: {
      board_id_tile_id: {
        board_id: boardId,
        tile_id: tileId,
      },
    },
  })

  if (existing) {
    throw new BoardServiceError('Tile is already on this board', 'ALREADY_ON_BOARD', 409)
  }

  // Fast-fail capacity check (authoritative check is in-tx below)
  if (board._count.board_tiles >= MAX_TILES_PER_BOARD) {
    throw new BoardServiceError(
      `Board has reached the maximum of ${MAX_TILES_PER_BOARD} tiles`,
      'BOARD_TILE_LIMIT',
      400
    )
  }

  // Add tile to board and bump board's updated_at
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const boardTile = await db.$transaction(async (tx: any) => {
    // Lock board + recheck cap to prevent concurrent inserts from exceeding the limit
    await lockBoardAndAssertTileCapacity(tx, boardId)

    const created = await tx.boardTile.create({
      data: {
        board_id: boardId,
        tile_id: tileId,
      },
    })

    await tx.board.update({
      where: { id: boardId },
      data: { updated_at: new Date() },
    })

    return created
  })

  return boardTile
}

export async function removeTileFromBoard(
  boardId: string,
  tileId: string,
  userId: string
): Promise<void> {
  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Check if tile is on the board
  const boardTile = await db.boardTile.findUnique({
    where: {
      board_id_tile_id: {
        board_id: boardId,
        tile_id: tileId,
      },
    },
  })

  if (!boardTile) {
    throw new BoardServiceError('Tile is not on this board', 'NOT_ON_BOARD', 404)
  }

  // Remove tile and bump board's updated_at
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await db.$transaction(async (tx: any) => {
    await tx.boardTile.delete({
      where: {
        board_id_tile_id: {
          board_id: boardId,
          tile_id: tileId,
        },
      },
    })

    await tx.board.update({
      where: { id: boardId },
      data: { updated_at: new Date() },
    })
  })
}

export async function moveTileBetweenBoards(
  sourceBoardId: string,
  destinationBoardId: string,
  tileId: string,
  userId: string
): Promise<BoardTilePlacement> {
  // Verify source board exists, not deleted, and owned by user
  const sourceBoard = await db.board.findUnique({
    where: { id: sourceBoardId },
  })

  if (!sourceBoard || sourceBoard.deleted_at) {
    throw new BoardServiceError('Source board not found', 'NOT_FOUND', 404)
  }

  if (sourceBoard.owner_id !== userId) {
    throw new BoardServiceError('Source board not found', 'NOT_FOUND', 404)
  }

  // Verify destination board exists, not deleted, and owned by user
  const destBoard = await db.board.findUnique({
    where: { id: destinationBoardId },
    include: {
      _count: {
        select: { board_tiles: true },
      },
    },
  })

  if (!destBoard || destBoard.deleted_at) {
    throw new BoardServiceError('Destination board not found', 'DEST_NOT_FOUND', 404)
  }

  if (destBoard.owner_id !== userId) {
    throw new BoardServiceError('Destination board not found', 'DEST_NOT_FOUND', 404)
  }

  // Verify tile is on source board
  const sourceBoardTile = await db.boardTile.findUnique({
    where: {
      board_id_tile_id: {
        board_id: sourceBoardId,
        tile_id: tileId,
      },
    },
  })

  if (!sourceBoardTile) {
    throw new BoardServiceError('Tile is not on the source board', 'NOT_ON_BOARD', 404)
  }

  // Check if tile is already on destination board
  const destBoardTile = await db.boardTile.findUnique({
    where: {
      board_id_tile_id: {
        board_id: destinationBoardId,
        tile_id: tileId,
      },
    },
  })

  if (destBoardTile) {
    throw new BoardServiceError('Tile is already on the destination board', 'ALREADY_ON_DEST', 409)
  }

  // Fast-fail destination cap check (authoritative check is in-tx below)
  if (destBoard._count.board_tiles >= MAX_TILES_PER_BOARD) {
    throw new BoardServiceError(
      `Destination board has reached the maximum of ${MAX_TILES_PER_BOARD} tiles`,
      'BOARD_TILE_LIMIT',
      400
    )
  }

  // Atomic move: delete from source, create on destination, bump both boards' updated_at
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const newBoardTile = await db.$transaction(async (tx: any) => {
    // Lock destination board + recheck cap under lock
    await lockBoardAndAssertTileCapacity(tx, destinationBoardId)

    await tx.boardTile.delete({
      where: {
        board_id_tile_id: {
          board_id: sourceBoardId,
          tile_id: tileId,
        },
      },
    })

    const created = await tx.boardTile.create({
      data: {
        board_id: destinationBoardId,
        tile_id: tileId,
      },
    })

    const now = new Date()
    await tx.board.update({
      where: { id: sourceBoardId },
      data: { updated_at: now },
    })
    await tx.board.update({
      where: { id: destinationBoardId },
      data: { updated_at: now },
    })

    return created
  })

  return newBoardTile
}

// ============================================================================
// Permanent Delete Operations
// ============================================================================

/**
 * Permanently delete a soft-deleted board.
 * Removes board and all board_tiles associations (not the tiles themselves).
 */
export async function permanentlyDeleteBoard(
  userId: string,
  boardId: string
): Promise<void> {
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.owner_id !== userId) {
    throw new BoardServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (!board.deleted_at) {
    throw new BoardServiceError('Board is not in trash', 'NOT_IN_TRASH', 400)
  }

  // Delete board (cascades to board_tiles, board_viewers, board_bookmarks, share_links)
  await db.board.delete({ where: { id: boardId } })
}

/**
 * Permanently delete all soft-deleted boards for a user.
 */
export async function permanentlyDeleteAllBoards(userId: string): Promise<number> {
  const boards = await db.board.findMany({
    where: {
      owner_id: userId,
      deleted_at: { not: null },
    },
  })

  let deletedCount = 0
  for (const board of boards) {
    try {
      await permanentlyDeleteBoard(userId, board.id)
      deletedCount++
    } catch (error) {
      console.error(`Error permanently deleting board ${board.id}:`, error)
    }
  }

  return deletedCount
}
