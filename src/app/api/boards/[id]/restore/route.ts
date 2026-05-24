/**
 * Board Restore API Route
 *
 * POST /api/boards/:id/restore - Restore a soft-deleted board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { restoreBoard, BoardServiceError } from '@/lib/services/board-service'
import { toBoardListItemDto } from '@/lib/dto/board-serializers'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'
import { db } from '@/lib/db/client'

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

  try {
    const board = await restoreBoard(boardId, user.id)
    // BoardTile rows are preserved across soft-delete (see deleteBoard),
    // so the restored board may have tiles. Count non-deleted tiles to
    // stay consistent with getBoardDetail/listUserBoards.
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
    console.error('Restore board error:', error)
    return internalError()
  }
}
