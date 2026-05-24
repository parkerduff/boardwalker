/**
 * Single Board API Routes
 *
 * GET /api/boards/:id - Get board details with tiles
 * PATCH /api/boards/:id - Update board metadata
 * DELETE /api/boards/:id - Soft-delete board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, getOptionalAuth, requireBoardAccess, NotFoundError } from '@/lib/auth'
import {
  getBoardDetail,
  updateBoard,
  deleteBoard,
  BoardServiceError,
} from '@/lib/services/board-service'
import { toBoardDetailDto, toBoardListItemDto } from '@/lib/dto/board-serializers'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'
import { db } from '@/lib/db/client'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  // Optional auth - board may be public or accessible via share_token
  let user
  try {
    const auth = await getOptionalAuth(request, { scope: 'boards:read' })
    user = auth?.user
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const cursor = searchParams.get('cursor') || undefined
  const pageSizeParam = searchParams.get('pageSize')
  const shareToken = searchParams.get('share_token') || undefined

  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined
  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  try {
    await requireBoardAccess(boardId, {
      userId: user?.id,
      shareToken,
    })
  } catch (error) {
    if (error instanceof NotFoundError) {
      return notFound('Board not found')
    }
    throw error
  }

  try {
    const board = await getBoardDetail(boardId, { cursor, pageSize: pageSize ?? 50 })
    if (!board) {
      return notFound('Board not found')
    }

    const dto = await toBoardDetailDto(board)
    return NextResponse.json({ data: dto })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.statusCode === 400) {
        return badRequest(error.message)
      }
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
    }
    console.error('Get board error:', error)
    return internalError()
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest('Invalid JSON body')
  }

  if (!body || typeof body !== 'object') {
    return badRequest('Request body must be an object')
  }

  const { name, description, visibility } = body as {
    name?: unknown
    description?: unknown
    visibility?: unknown
  }

  const updates: {
    name?: string
    description?: string | null
    visibility?: 'private' | 'public' | 'link_shared'
  } = {}

  if (name !== undefined) {
    if (typeof name !== 'string') {
      return badRequest('name must be a string')
    }
    updates.name = name
  }

  if (description !== undefined) {
    if (description !== null && typeof description !== 'string') {
      return badRequest('description must be a string or null')
    }
    updates.description = description
  }

  if (visibility !== undefined) {
    if (typeof visibility !== 'string') {
      return badRequest('visibility must be a string')
    }
    updates.visibility = visibility as 'private' | 'public' | 'link_shared'
  }

  if (Object.keys(updates).length === 0) {
    return badRequest('At least one field must be provided to update')
  }

  try {
    const board = await updateBoard(boardId, user.id, updates)
    // Count only non-deleted tiles to match getBoardDetail/listUserBoards.
    const tileCount = await db.boardTile.count({
      where: { board_id: boardId, tile: { deleted_at: null } },
    })
    const dto = await toBoardListItemDto({ ...board, _count: { board_tiles: tileCount } })
    return NextResponse.json({ data: dto })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Update board error:', error)
    return internalError()
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:delete' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await deleteBoard(boardId, user.id)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Delete board error:', error)
    return internalError()
  }
}
