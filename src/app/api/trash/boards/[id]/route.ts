/**
 * Permanently Delete Board API Route
 *
 * DELETE /api/trash/boards/:id - Permanently delete one soft-deleted board
 *
 * NOTE: This is a security-sensitive operation and is NOT available via API keys.
 * Only session-authenticated users can permanently delete boards.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { permanentlyDeleteBoard, BoardServiceError } from '@/lib/services/board-service'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  let user
  try {
    // Permanent delete is session-only - API keys cannot perform this operation
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await permanentlyDeleteBoard(user.id, boardId)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      if (error.code === 'NOT_FOUND') {
        return notFound(error.message)
      }
      if (error.code === 'NOT_IN_TRASH') {
        return badRequest(error.message)
      }
    }
    console.error('Permanently delete board error:', error)
    return internalError()
  }
}
