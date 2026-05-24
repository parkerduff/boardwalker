/**
 * Move Tile API Route
 *
 * POST /api/boards/:id/tiles/:tileId/move - Atomically move tile to another board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { moveTileBetweenBoards, BoardServiceError } from '@/lib/services/board-service'
import { notFound, badRequest, conflict, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string; tileId: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id: sourceBoardId, tileId } = await params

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

  const { destination_board_id } = body as { destination_board_id?: unknown }

  if (typeof destination_board_id !== 'string' || !destination_board_id.trim()) {
    return badRequest('destination_board_id is required and must be a non-empty string')
  }

  if (destination_board_id.trim() === sourceBoardId) {
    return badRequest('destination_board_id cannot be the same as the source board')
  }

  try {
    const boardTile = await moveTileBetweenBoards(
      sourceBoardId,
      destination_board_id.trim(),
      tileId,
      user.id
    )
    return NextResponse.json({
      data: {
        tile_id: boardTile.tile_id,
        source_board_id: sourceBoardId,
        destination_board_id: boardTile.board_id,
        created_at: boardTile.created_at.toISOString(),
      },
    })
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
    console.error('Move tile error:', error)
    return internalError()
  }
}
