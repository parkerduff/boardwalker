/**
 * Search Tiles API Route
 *
 * GET /api/search/tiles - Search tiles by keyword (title, caption)
 */

import { CursorError } from '@/lib/pagination'
import { NextRequest, NextResponse } from 'next/server'
import { getOptionalAuth } from '@/lib/auth'
import { searchTiles, MIN_SEARCH_WORD_LENGTH } from '@/lib/services/search-service'
import { badRequest, internalError, handleAuthError } from '@/lib/api/errors'
import { checkRateLimit, getRateLimitKey, rateLimitResponse } from '@/lib/api/rate-limit'

const MAX_OFFSET = 200
const RATE_LIMIT_AUTHED_PER_SECOND = 10
const RATE_LIMIT_ANON_PER_SECOND = 3

export async function GET(request: NextRequest) {
  // Optional auth - search can include public tiles for anonymous users
  let user
  try {
    const auth = await getOptionalAuth(request, { scope: 'search:read' })
    user = auth?.user
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const query = searchParams.get('q')
  const cursor = searchParams.get('cursor') || undefined
  const offsetParam = searchParams.get('offset')
  const offset = offsetParam ? parseInt(offsetParam, 10) : undefined
  const pageSizeParam = searchParams.get('pageSize')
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

  if (cursor && offsetParam !== null) return badRequest('Choose cursor or offset')
  // Cap pagination depth to prevent expensive deep scans
  if (offset != null && offset > MAX_OFFSET) return badRequest('Use next_cursor for deeper pages')

  // Rate limit: authed users get a higher budget; anonymous traffic (keyed by
  // IP) is throttled tighter since it scans the public corpus.
  const rl = checkRateLimit({
    key: getRateLimitKey(request, user?.id),
    limit: user ? RATE_LIMIT_AUTHED_PER_SECOND : RATE_LIMIT_ANON_PER_SECOND,
    windowMs: 1000,
  })
  if (!rl.allowed) return rateLimitResponse(rl)

  try {
    const result = await searchTiles({
      query,
      userId: user?.id,
      pageSize,
      cursor,
      offset,
    })

    return NextResponse.json({
      data: result.tiles,
      next_cursor: result.next_cursor ?? null,
      next_offset: !cursor && result.next_offset != null && result.next_offset <= MAX_OFFSET
        ? result.next_offset : null,
    })
  } catch (error) {
    if (error instanceof CursorError) return badRequest(error.message)
    console.error('Search tiles error:', error)
    return internalError()
  }
}
