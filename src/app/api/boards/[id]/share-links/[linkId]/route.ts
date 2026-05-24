/**
 * Single Share Link API Routes
 *
 * DELETE /api/boards/:id/share-links/:linkId - Revoke a share link (owner-only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { revokeShareLink, SharingServiceError } from '@/lib/services/sharing-service'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string; linkId: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: boardId, linkId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const revoked = await revokeShareLink(boardId, linkId, user.id)

    return NextResponse.json({
      data: {
        id: revoked.id,
        name: revoked.name,
        created_at: revoked.created_at.toISOString(),
        revoked_at: revoked.revoked_at?.toISOString() ?? null,
      },
    })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Revoke share link error:', error)
    return internalError()
  }
}
