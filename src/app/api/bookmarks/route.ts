/**
 * Bookmarks API Routes
 *
 * GET /api/bookmarks - List all bookmarks (grouped by type)
 * POST /api/bookmarks - Add a bookmark
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import {
  addBookmark,
  listBookmarks,
  BookmarkError,
  BookmarkType,
} from '@/lib/services/bookmark-service'
import { badRequest, notFound, conflict, forbidden, internalError, handleAuthError } from '@/lib/api/errors'

export async function GET(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request)
    user = auth.user

    // The response includes tile, board, and user bookmarks in one payload.
    // For API-key callers we therefore require both read scopes so a
    // narrowly-scoped key can't read data outside its intended surface.
    if (auth.apiKeyAuth) {
      const scopes = auth.apiKeyAuth.scopes
      if (!scopes.includes('boards:read') || !scopes.includes('tiles:read')) {
        return forbidden('Insufficient scope: requires both boards:read and tiles:read')
      }
    }
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const bookmarks = await listBookmarks(user.id)
    return NextResponse.json({ data: bookmarks })
  } catch (error) {
    console.error('List bookmarks error:', error)
    return internalError()
  }
}

export async function POST(request: NextRequest) {
  let user
  let auth
  try {
    auth = await requireAuth(request)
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

  const { type, target_id } = body as { type?: unknown; target_id?: unknown }

  if (!type || typeof type !== 'string') {
    return badRequest('type is required and must be a string')
  }

  if (!['tile', 'board', 'user'].includes(type)) {
    return badRequest('type must be one of: tile, board, user')
  }

  // Check scope matches bookmark type. User bookmarks aren't tied to either
  // resource so we accept either write scope rather than forcing boards:write
  // for what is conceptually a user-following action.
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
      // type === 'user'
      if (!scopes.includes('tiles:write') && !scopes.includes('boards:write')) {
        return forbidden('Insufficient scope: requires tiles:write or boards:write')
      }
    }
  }

  if (!target_id || typeof target_id !== 'string') {
    return badRequest('target_id is required and must be a string')
  }

  // Validate UUID format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuidRegex.test(target_id)) {
    return badRequest('target_id must be a valid UUID')
  }

  try {
    const result = await addBookmark(user.id, type as BookmarkType, target_id)
    return NextResponse.json({ data: result }, { status: 201 })
  } catch (error) {
    if (error instanceof BookmarkError) {
      switch (error.code) {
        case 'NOT_FOUND':
          return notFound(error.message)
        case 'ALREADY_EXISTS':
          return conflict(error.message)
        case 'SELF_BOOKMARK':
          return badRequest(error.message)
        case 'FORBIDDEN':
          return notFound(error.message) // Don't leak existence
      }
    }
    console.error('Add bookmark error:', error)
    return internalError()
  }
}
