/**
 * Board Tiles API Routes
 *
 * POST /api/boards/:id/tiles - Add tile to board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { addTileToBoard, BoardServiceError } from '@/lib/services/board-service'
import { notFound, badRequest, conflict, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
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

  const { tile_id } = body as { tile_id?: unknown }

  if (typeof tile_id !== 'string' || !tile_id.trim()) {
    return badRequest('tile_id is required and must be a non-empty string')
  }

  try {
    const boardTile = await addTileToBoard(boardId, tile_id.trim(), user.id)
    return NextResponse.json({
      data: {
        board_id: boardTile.board_id,
        tile_id: boardTile.tile_id,
        created_at: boardTile.created_at.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      if (error.statusCode === 409) {
        return conflict(error.message, [{ code: error.code, message: error.message }])
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Add tile to board error:', error)
    return internalError()
  }
}
