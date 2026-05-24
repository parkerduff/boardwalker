/**
 * Board Tile API Routes
 *
 * DELETE /api/boards/:id/tiles/:tileId - Remove tile from board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { removeTileFromBoard, BoardServiceError } from '@/lib/services/board-service'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string; tileId: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: boardId, tileId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await removeTileFromBoard(boardId, tileId, user.id)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Remove tile from board error:', error)
    return internalError()
  }
}
