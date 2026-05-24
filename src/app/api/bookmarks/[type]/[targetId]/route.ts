/**
 * Single Bookmark API Route
 *
 * DELETE /api/bookmarks/:type/:targetId - Remove a bookmark
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { removeBookmark, BookmarkError, BookmarkType } from '@/lib/services/bookmark-service'
import { badRequest, forbidden, notFound, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ type: string; targetId: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { type, targetId } = await params

  if (!['tile', 'board', 'user'].includes(type)) {
    return badRequest('type must be one of: tile, board, user')
  }

  let user
  let auth
  try {
    auth = await requireAuth(request)
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  // Match scope to bookmark type, consistent with POST /api/bookmarks.
  // User bookmarks aren't tied to either resource so we accept either write
  // scope rather than forcing boards:write.
  if (auth.apiKeyAuth) {
    const scopes = auth.apiKeyAuth.scopes
    if (type === 'tile') {
      if (!scopes.includes('tiles:write')) {
        return forbidden('Insufficient scope: requires tiles:write')
      }
    } else if (type === 'board') {
      if (!scopes.includes('boards:write')) {
        return forbidden('Insufficient scope: requires boards:write')
      }
    } else {
      if (!scopes.includes('tiles:write') && !scopes.includes('boards:write')) {
        return forbidden('Insufficient scope: requires tiles:write or boards:write')
      }
    }
  }

  // Validate UUID format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuidRegex.test(targetId)) {
    return badRequest('targetId must be a valid UUID')
  }

  try {
    await removeBookmark(user.id, type as BookmarkType, targetId)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof BookmarkError) {
      if (error.code === 'NOT_FOUND') {
        return notFound(error.message)
      }
    }
    console.error('Remove bookmark error:', error)
    return internalError()
  }
}
