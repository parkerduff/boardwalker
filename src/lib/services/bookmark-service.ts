/**
 * Bookmark Service
 *
 * Handles bookmark CRUD for tiles, boards, and users.
 * All bookmarks are private to the bookmarking user.
 */

import { db } from '@/lib/db/client'
import type {
  BookmarkGroupsDto,
  BookmarkCreatedDto,
  TileListItemDto,
  BoardListItemDto,
} from '@/lib/dto/types'
import { toTileListItemDto } from '@/lib/dto/tile-serializers'

export type BookmarkType = 'tile' | 'board' | 'user'

export class BookmarkError extends Error {
  constructor(
    message: string,
    public code: 'NOT_FOUND' | 'ALREADY_EXISTS' | 'SELF_BOOKMARK' | 'FORBIDDEN'
  ) {
    super(message)
    this.name = 'BookmarkError'
  }
}

/**
 * Add a bookmark.
 * - For tiles: Must be accessible (owned or on accessible board)
 * - For boards: Must be accessible (owned, public, or viewer)
 * - For users: Cannot bookmark yourself
 * - link_shared boards/tiles not bookmarkable by non-owners
 */
export async function addBookmark(
  userId: string,
  type: BookmarkType,
  targetId: string
): Promise<BookmarkCreatedDto> {
  switch (type) {
    case 'tile':
      return addTileBookmark(userId, targetId)
    case 'board':
      return addBoardBookmark(userId, targetId)
    case 'user':
      return addUserBookmark(userId, targetId)
  }
}

async function addTileBookmark(
  userId: string,
  tileId: string
): Promise<BookmarkCreatedDto> {
  // Check tile exists and is accessible
  const tile = await db.tile.findUnique({
    where: { id: tileId },
    include: {
      board_tiles: {
        include: {
          board: {
            include: {
              board_viewers: {
                where: { user_id: userId },
              },
            },
          },
        },
      },
    },
  })

  if (!tile || tile.deleted_at) {
    throw new BookmarkError('Tile not found', 'NOT_FOUND')
  }

  // Owner can always bookmark their own tiles
  const isOwner = tile.owner_id === userId

  if (!isOwner) {
    // Check if tile is public OR on an accessible board (public or viewer access)
    // link_shared boards are NOT bookmarkable without share-token context (which we don't have here)
    const isTilePublic = tile.visibility === 'public'
    const hasAccessViaBoard = tile.board_tiles.some((bt) => {
      const board = bt.board
      if (board.deleted_at) return false
      if (board.visibility === 'public') return true
      if (board.visibility === 'private' && board.board_viewers.length > 0) return true
      return false
    })

    if (!isTilePublic && !hasAccessViaBoard) {
      throw new BookmarkError('Tile not accessible', 'NOT_FOUND')
    }
  }

  // Check if already bookmarked
  const existing = await db.tileBookmark.findUnique({
    where: {
      user_id_tile_id: { user_id: userId, tile_id: tileId },
    },
  })

  if (existing) {
    throw new BookmarkError('Tile already bookmarked', 'ALREADY_EXISTS')
  }

  await db.tileBookmark.create({
    data: {
      user_id: userId,
      tile_id: tileId,
    },
  })

  return { type: 'tile', target_id: tileId }
}

async function addBoardBookmark(
  userId: string,
  boardId: string
): Promise<BookmarkCreatedDto> {
  const board = await db.board.findUnique({
    where: { id: boardId },
    include: {
      board_viewers: {
        where: { user_id: userId },
      },
    },
  })

  if (!board || board.deleted_at) {
    throw new BookmarkError('Board not found', 'NOT_FOUND')
  }

  const isOwner = board.owner_id === userId
  const isPublic = board.visibility === 'public'
  const isViewer = board.visibility === 'private' && board.board_viewers.length > 0

  // link_shared boards are NOT bookmarkable by non-owners
  if (!isOwner && !isPublic && !isViewer) {
    throw new BookmarkError('Board not accessible', 'NOT_FOUND')
  }

  // Check if already bookmarked
  const existing = await db.boardBookmark.findUnique({
    where: {
      user_id_board_id: { user_id: userId, board_id: boardId },
    },
  })

  if (existing) {
    throw new BookmarkError('Board already bookmarked', 'ALREADY_EXISTS')
  }

  await db.boardBookmark.create({
    data: {
      user_id: userId,
      board_id: boardId,
    },
  })

  return { type: 'board', target_id: boardId }
}

async function addUserBookmark(
  userId: string,
  targetUserId: string
): Promise<BookmarkCreatedDto> {
  // Cannot bookmark yourself
  if (userId === targetUserId) {
    throw new BookmarkError('Cannot bookmark yourself', 'SELF_BOOKMARK')
  }

  // Check target user exists
  const targetUser = await db.user.findUnique({
    where: { id: targetUserId },
  })

  if (!targetUser) {
    throw new BookmarkError('User not found', 'NOT_FOUND')
  }

  // Check if already bookmarked
  const existing = await db.userBookmark.findUnique({
    where: {
      user_id_bookmarked_user_id: {
        user_id: userId,
        bookmarked_user_id: targetUserId,
      },
    },
  })

  if (existing) {
    throw new BookmarkError('User already bookmarked', 'ALREADY_EXISTS')
  }

  await db.userBookmark.create({
    data: {
      user_id: userId,
      bookmarked_user_id: targetUserId,
    },
  })

  return { type: 'user', target_id: targetUserId }
}

/**
 * Remove a bookmark.
 */
export async function removeBookmark(
  userId: string,
  type: BookmarkType,
  targetId: string
): Promise<void> {
  switch (type) {
    case 'tile': {
      const result = await db.tileBookmark.deleteMany({
        where: { user_id: userId, tile_id: targetId },
      })
      if (result.count === 0) {
        throw new BookmarkError('Bookmark not found', 'NOT_FOUND')
      }
      break
    }
    case 'board': {
      const result = await db.boardBookmark.deleteMany({
        where: { user_id: userId, board_id: targetId },
      })
      if (result.count === 0) {
        throw new BookmarkError('Bookmark not found', 'NOT_FOUND')
      }
      break
    }
    case 'user': {
      const result = await db.userBookmark.deleteMany({
        where: { user_id: userId, bookmarked_user_id: targetId },
      })
      if (result.count === 0) {
        throw new BookmarkError('Bookmark not found', 'NOT_FOUND')
      }
      break
    }
  }
}

/**
 * List all bookmarks for a user, grouped by type.
 */
export async function listBookmarks(userId: string): Promise<BookmarkGroupsDto> {
  const [tileBookmarks, boardBookmarks, userBookmarks] = await Promise.all([
    db.tileBookmark.findMany({
      where: { user_id: userId },
      include: {
        tile: {
          include: {
            board_tiles: {
              include: {
                board: {
                  include: {
                    board_viewers: {
                      where: { user_id: userId },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    }),
    db.boardBookmark.findMany({
      where: { user_id: userId },
      include: {
        board: {
          include: {
            // Match getBoardDetail/listUserBoards: only count non-deleted tiles.
            _count: {
              select: {
                board_tiles: {
                  where: { tile: { deleted_at: null } },
                },
              },
            },
            board_viewers: {
              where: { user_id: userId },
              take: 1,
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    }),
    db.userBookmark.findMany({
      where: { user_id: userId },
      include: {
        bookmarked_user: true,
      },
      orderBy: { created_at: 'desc' },
    }),
  ])

  // Filter tiles: user must still have access (owner, public tile, or accessible via board)
  const accessibleTileBookmarks = tileBookmarks.filter((b) => {
    if (!b.tile || b.tile.deleted_at) return false
    // Owner always has access
    if (b.tile.owner_id === userId) return true
    // Public tile
    if (b.tile.visibility === 'public') return true
    // Check if tile is on an accessible board (public or viewer membership)
    return b.tile.board_tiles.some((bt) => {
      if (bt.board.deleted_at) return false
      if (bt.board.visibility === 'public') return true
      if (bt.board.visibility === 'private' && bt.board.board_viewers.length > 0) return true
      return false
    })
  })
  const tilesOrNull = await Promise.all(
    accessibleTileBookmarks.map((b) => toTileListItemDto(b.tile))
  )
  const tiles: TileListItemDto[] = tilesOrNull.filter((t): t is TileListItemDto => t !== null)

  // Filter boards: user must still have access (owner, public, or viewer)
  const accessibleBoardBookmarks = boardBookmarks.filter((b) => {
    if (!b.board || b.board.deleted_at) return false
    // Owner always has access
    if (b.board.owner_id === userId) return true
    // Public board
    if (b.board.visibility === 'public') return true
    // Private board with viewer membership
    if (b.board.visibility === 'private' && b.board.board_viewers.length > 0) return true
    // link_shared boards require token, so only accessible if owner (handled above)
    return false
  })
  const boards: BoardListItemDto[] = accessibleBoardBookmarks.map((b) => ({
    id: b.board.id,
    owner_id: b.board.owner_id,
    name: b.board.name,
    description: b.board.description,
    visibility: b.board.visibility as 'private' | 'public' | 'link_shared',
    tile_count: b.board._count.board_tiles,
    created_at: b.board.created_at.toISOString(),
    updated_at: b.board.updated_at.toISOString(),
  }))

  // Serialize users
  const users = userBookmarks.map((b) => ({
    id: b.bookmarked_user.id,
    username: b.bookmarked_user.username,
    created_at: b.created_at.toISOString(),
  }))

  return { tiles, boards, users }
}

/**
 * Check if a resource is bookmarked by a user.
 */
export async function isBookmarked(
  userId: string,
  type: BookmarkType,
  targetId: string
): Promise<boolean> {
  switch (type) {
    case 'tile': {
      const bookmark = await db.tileBookmark.findUnique({
        where: {
          user_id_tile_id: { user_id: userId, tile_id: targetId },
        },
      })
      return !!bookmark
    }
    case 'board': {
      const bookmark = await db.boardBookmark.findUnique({
        where: {
          user_id_board_id: { user_id: userId, board_id: targetId },
        },
      })
      return !!bookmark
    }
    case 'user': {
      const bookmark = await db.userBookmark.findUnique({
        where: {
          user_id_bookmarked_user_id: {
            user_id: userId,
            bookmarked_user_id: targetId,
          },
        },
      })
      return !!bookmark
    }
  }
}
