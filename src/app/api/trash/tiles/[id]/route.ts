/**
 * Permanently Delete Tile API Route
 *
 * DELETE /api/trash/tiles/:id - Permanently delete one soft-deleted tile
 *
 * NOTE: This is a security-sensitive operation and is NOT available via API keys.
 * Only session-authenticated users can permanently delete tiles.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { permanentlyDeleteTile, TileServiceError } from '@/lib/services/tile-service'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: tileId } = await params

  let user
  try {
    // Permanent delete is session-only - API keys cannot perform this operation
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await permanentlyDeleteTile(user.id, tileId)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof TileServiceError) {
      if (error.code === 'NOT_FOUND') {
        return notFound(error.message)
      }
      if (error.code === 'NOT_IN_TRASH') {
        return badRequest(error.message)
      }
    }
    console.error('Permanently delete tile error:', error)
    return internalError()
  }
}
