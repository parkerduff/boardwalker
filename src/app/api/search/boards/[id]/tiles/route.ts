/**
 * Board-Scoped Tile Search API Route
 *
 * GET /api/search/boards/:id/tiles - Search tiles within a specific board
 */

import { NextRequest, NextResponse } from 'next/server'
import { getOptionalAuth, requireBoardAccess, NotFoundError } from '@/lib/auth'
import { searchBoardTiles, MIN_SEARCH_WORD_LENGTH } from '@/lib/services/search-service'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'
import { checkRateLimit, getRateLimitKey, rateLimitResponse } from '@/lib/api/rate-limit'

const MAX_OFFSET = 200
const RATE_LIMIT_AUTHED_PER_SECOND = 10
const RATE_LIMIT_ANON_PER_SECOND = 3

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  // Optional auth - board may be accessible via share_token
  let user
  try {
    const auth = await getOptionalAuth(request, { scope: 'search:read' })
    user = auth?.user
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const query = searchParams.get('q')
  const offsetParam = searchParams.get('offset')
  const offset = offsetParam ? parseInt(offsetParam, 10) : undefined
  const pageSizeParam = searchParams.get('pageSize')
  const shareToken = searchParams.get('share_token') || undefined
  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined

  if (!query) {
    return badRequest('q parameter is required')
  }

  if (query.trim().length < MIN_SEARCH_WORD_LENGTH) {
    return badRequest(`q must be at least ${MIN_SEARCH_WORD_LENGTH} characters`)
  }

  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  if (offsetParam && (isNaN(offset!) || offset! < 0)) {
    return badRequest('offset must be a non-negative number')
  }

  // Cap pagination depth to prevent expensive deep scans
  const cappedOffset = offset != null ? Math.min(offset, MAX_OFFSET) : undefined

  // Rate limit: authed users get a higher budget; anonymous traffic (keyed by
  // IP) is throttled tighter since it scans the public corpus.
  const rl = checkRateLimit({
    key: getRateLimitKey(request, user?.id),
    limit: user ? RATE_LIMIT_AUTHED_PER_SECOND : RATE_LIMIT_ANON_PER_SECOND,
    windowMs: 1000,
  })
  if (!rl.allowed) return rateLimitResponse(rl)

  // Validate board access
  try {
    await requireBoardAccess(boardId, {
      userId: user?.id,
      shareToken,
    })
  } catch (error) {
    if (error instanceof NotFoundError) {
      return notFound('Board not found')
    }
    throw error
  }

  try {
    const result = await searchBoardTiles({
      query,
      boardId,
      userId: user?.id,
      shareToken,
      pageSize,
      offset: cappedOffset,
    })

    return NextResponse.json({
      data: result.tiles,
      next_offset: result.next_offset,
    })
  } catch (error) {
    console.error('Search board tiles error:', error)
    return internalError()
  }
}
