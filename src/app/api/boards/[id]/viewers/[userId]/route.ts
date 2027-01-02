/**
 * Single Viewer API Routes
 *
 * PATCH /api/boards/:id/viewers/:userId - Choose whether they can add tiles (owner-only)
 * DELETE /api/boards/:id/viewers/:userId - Revoke viewer access (owner-only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { revokeViewer, setViewerCanAdd, SharingServiceError } from '@/lib/services/sharing-service'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string; userId: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: boardId, userId: viewerUserId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await revokeViewer(boardId, viewerUserId, user.id)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Revoke viewer error:', error)
    return internalError()
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id: boardId, userId: viewerUserId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const body = await request.json().catch(() => null)
  if (typeof body?.can_add !== 'boolean') return badRequest('can_add must be true or false')

  try {
    await setViewerCanAdd(boardId, viewerUserId, user.id, body.can_add)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof SharingServiceError) return notFound(error.message)
    console.error('Update viewer error:', error)
    return internalError()
  }
}
