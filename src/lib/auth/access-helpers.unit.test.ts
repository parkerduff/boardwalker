import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHmac } from 'crypto'

vi.mock('@/lib/db/client', () => ({
  db: {
    board: {
      findUnique: vi.fn(),
    },
    boardViewer: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    boardShareLink: {
      findMany: vi.fn(),
    },
    tile: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/lib/env', () => ({
  env: {
    SHARE_TOKEN_PEPPER: 'test-share-pepper',
  },
}))

import { db } from '@/lib/db/client'
import {
  requireBoardAccess,
  requireTileAccess,
  NotFoundError,
} from './helpers'

function hashWithPepper(value: string, pepper: string): string {
  return createHmac('sha256', pepper).update(value).digest('hex')
}

describe('requireBoardAccess', () => {
  const mockBoard = {
    id: 'board-1',
    owner_id: 'user-1',
    name: 'Test Board',
    description: null,
    visibility: 'private',
    deleted_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('throws 404 when board not found', async () => {
    vi.mocked(db.board.findUnique).mockResolvedValue(null)

    await expect(requireBoardAccess('nonexistent')).rejects.toThrow(NotFoundError)
  })

  it('throws 404 when board is deleted', async () => {
    vi.mocked(db.board.findUnique).mockResolvedValue({
      ...mockBoard,
      deleted_at: new Date(),
    })

    await expect(requireBoardAccess(mockBoard.id)).rejects.toThrow(NotFoundError)
  })

  it('allows owner access to private board', async () => {
    vi.mocked(db.board.findUnique).mockResolvedValue(mockBoard)

    const result = await requireBoardAccess(mockBoard.id, { userId: 'user-1' })
    expect(result).toEqual(mockBoard)
  })

  it('allows anyone to access public board', async () => {
    const publicBoard = { ...mockBoard, visibility: 'public' }
    vi.mocked(db.board.findUnique).mockResolvedValue(publicBoard)

    const result = await requireBoardAccess(publicBoard.id)
    expect(result).toEqual(publicBoard)
  })

  it('allows viewer access to private board', async () => {
    vi.mocked(db.board.findUnique).mockResolvedValue(mockBoard)
    vi.mocked(db.boardViewer.findUnique).mockResolvedValue({
      board_id: mockBoard.id,
      user_id: 'viewer-1',
      invited_by: 'user-1',
      invited_at: new Date(),
      can_add: false,
    })

    const result = await requireBoardAccess(mockBoard.id, { userId: 'viewer-1' })
    expect(result).toEqual(mockBoard)
  })

  it.each([[true, 'allows'], [false, 'denies']])('with can_add %s, %s an invited person on a link_shared board', async (can_add) => {
    const linkShared = { ...mockBoard, visibility: 'link_shared' }
    vi.mocked(db.board.findUnique).mockResolvedValue(linkShared)
    vi.mocked(db.boardViewer.findUnique).mockResolvedValue({
      board_id: mockBoard.id, user_id: 'viewer-1', invited_by: 'user-1', invited_at: new Date(), can_add,
    })

    const access = requireBoardAccess(mockBoard.id, { userId: 'viewer-1' })
    if (can_add) await expect(access).resolves.toEqual(linkShared)
    else await expect(access).rejects.toThrow(NotFoundError)
  })

  it('denies non-viewer access to private board', async () => {
    vi.mocked(db.board.findUnique).mockResolvedValue(mockBoard)
    vi.mocked(db.boardViewer.findUnique).mockResolvedValue(null)

    await expect(
      requireBoardAccess(mockBoard.id, { userId: 'random-user' })
    ).rejects.toThrow(NotFoundError)
  })

  it('allows share token access to link_shared board', async () => {
    const linkSharedBoard = { ...mockBoard, visibility: 'link_shared' }
    const shareToken = 'bws_test_share_token_123456'
    const tokenHash = hashWithPepper(shareToken, 'test-share-pepper')

    vi.mocked(db.board.findUnique).mockResolvedValue(linkSharedBoard)
    vi.mocked(db.boardShareLink.findMany).mockResolvedValue([
      {
        id: 'link-1',
        board_id: mockBoard.id,
        owner_id: 'user-1',
        name: null,
        token_prefix: 'bws_test_sha',
        token_hash: tokenHash,
        created_at: new Date(),
        revoked_at: null,
      },
    ])

    const result = await requireBoardAccess(linkSharedBoard.id, { shareToken })
    expect(result).toEqual(linkSharedBoard)
  })

  it('denies access to link_shared board without token', async () => {
    const linkSharedBoard = { ...mockBoard, visibility: 'link_shared' }
    vi.mocked(db.board.findUnique).mockResolvedValue(linkSharedBoard)

    await expect(requireBoardAccess(linkSharedBoard.id)).rejects.toThrow(NotFoundError)
  })
})

describe('requireTileAccess', () => {
  const mockTile = {
    id: 'tile-1',
    owner_id: 'user-1',
    image_sizes: {},
    image_width: 100,
    image_height: 100,
    bytes_original: BigInt(1000),
    bytes_thumbnail: BigInt(500),
    bytes_display: BigInt(800),
    source_url: null,
    title: 'Test Tile',
    caption: null,
    notes: null,
    metadata: null,
    deleted_at: null,
    purge_pending: false,
    created_at: new Date(),
    updated_at: new Date(),
  }

  const mockPublicBoard = {
    id: 'board-1',
    owner_id: 'user-1',
    name: 'Public Board',
    description: null,
    visibility: 'public',
    deleted_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('throws 404 when tile not found', async () => {
    vi.mocked(db.tile.findUnique).mockResolvedValue(null)

    await expect(requireTileAccess('nonexistent')).rejects.toThrow(NotFoundError)
  })

  it('throws 404 when tile is deleted', async () => {
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      deleted_at: new Date(),
      board_tiles: [],
    } as never)

    await expect(requireTileAccess(mockTile.id)).rejects.toThrow(NotFoundError)
  })

  it('allows owner access to their tile', async () => {
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      board_tiles: [],
    } as never)

    const result = await requireTileAccess(mockTile.id, 'user-1')
    expect(result.tile.id).toBe(mockTile.id)
    expect(result.accessibleBoards).toEqual([])
  })

  it('allows access via public board', async () => {
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      board_tiles: [
        {
          board_id: mockPublicBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: mockPublicBoard,
        },
      ],
    } as never)

    const result = await requireTileAccess(mockTile.id)
    expect(result.tile.id).toBe(mockTile.id)
    expect(result.accessibleBoards).toHaveLength(1)
    expect(result.accessibleBoards[0].id).toBe(mockPublicBoard.id)
  })

  it('denies access when tile only on private boards', async () => {
    const privateBoard = { ...mockPublicBoard, visibility: 'private' }
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      visibility: 'private',
      board_tiles: [
        {
          board_id: privateBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: privateBoard,
        },
      ],
    } as never)

    vi.mocked(db.boardViewer.findMany).mockResolvedValue([])

    await expect(requireTileAccess(mockTile.id)).rejects.toThrow(NotFoundError)
  })

  it('allows access when tile.visibility is public (even on private boards only)', async () => {
    const privateBoard = { ...mockPublicBoard, visibility: 'private' }
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      visibility: 'public',
      board_tiles: [
        {
          board_id: privateBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: privateBoard,
        },
      ],
    } as never)

    const result = await requireTileAccess(mockTile.id)
    expect(result.tile.id).toBe(mockTile.id)
    expect(result.accessibleBoards).toHaveLength(0)
  })

  it('includes private boards for public tiles only when the user is a viewer', async () => {
    const privateBoard = { ...mockPublicBoard, visibility: 'private' }
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      visibility: 'public',
      board_tiles: [
        {
          board_id: privateBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: privateBoard,
        },
      ],
    } as never)
    vi.mocked(db.boardViewer.findMany).mockResolvedValue([{ board_id: privateBoard.id }] as never)

    const result = await requireTileAccess(mockTile.id, 'viewer-user')
    expect(result.accessibleBoards).toHaveLength(1)
    expect(result.accessibleBoards[0].id).toBe(privateBoard.id)
  })

  it('denies access when tile.visibility is link_shared (no share token mechanism for tiles)', async () => {
    // Unlike boards, tiles do not support share tokens, so link_shared does not grant anonymous access
    const privateBoard = { ...mockPublicBoard, visibility: 'private' }
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      visibility: 'link_shared',
      board_tiles: [
        {
          board_id: privateBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: privateBoard,
        },
      ],
    } as never)

    vi.mocked(db.boardViewer.findMany).mockResolvedValue([])

    await expect(requireTileAccess(mockTile.id)).rejects.toThrow(NotFoundError)
  })

  it('denies access when tile.visibility is private and only on private boards', async () => {
    const privateBoard = { ...mockPublicBoard, visibility: 'private' }
    vi.mocked(db.tile.findUnique).mockResolvedValue({
      ...mockTile,
      owner_id: 'other-user',
      visibility: 'private',
      board_tiles: [
        {
          board_id: privateBoard.id,
          tile_id: mockTile.id,
          created_at: new Date(),
          board: privateBoard,
        },
      ],
    } as never)

    vi.mocked(db.boardViewer.findMany).mockResolvedValue([])

    await expect(requireTileAccess(mockTile.id)).rejects.toThrow(NotFoundError)
  })
})
