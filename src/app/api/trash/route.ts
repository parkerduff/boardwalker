/**
 * Trash API Route
 *
 * GET /api/trash - List soft-deleted tiles and boards
 * DELETE /api/trash - Permanently delete all soft-deleted items
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { listDeletedTiles, permanentlyDeleteAllTiles } from '@/lib/services/tile-service'
import { listDeletedBoards, permanentlyDeleteAllBoards } from '@/lib/services/board-service'
import { badRequest, forbidden, internalError, handleAuthError } from '@/lib/api/errors'

type TrashType = 'all' | 'tiles' | 'boards'

export async function GET(request: NextRequest) {
  // Parse type before auth to determine required scope
  const { searchParams } = new URL(request.url)
  const typeParam = searchParams.get('type') ?? 'all'

  const validTypes: TrashType[] = ['all', 'tiles', 'boards']
  if (!validTypes.includes(typeParam as TrashType)) {
    return badRequest(`type must be one of: ${validTypes.join(', ')}`)
  }
  const type = typeParam as TrashType

  // Scope based on requested type
  const scope = type === 'tiles' ? 'tiles:read' as const
    : type === 'boards' ? 'boards:read' as const
    : undefined

  let user
  try {
    const auth = await requireAuth(request, { scope })
    user = auth.user

    // For type=all with API key auth, require both tiles:read and boards:read
    if (type === 'all' && auth.apiKeyAuth) {
      const scopes = auth.apiKeyAuth.scopes
      if (!scopes.includes('tiles:read') || !scopes.includes('boards:read')) {
        return forbidden('Insufficient scope: requires both tiles:read and boards:read')
      }
    }
  } catch (error) {
    return handleAuthError(error)
  }

  const cursor = searchParams.get('cursor') ?? undefined
  const pageSizeParam = searchParams.get('page_size')
  let pageSize: number | undefined
  if (pageSizeParam) {
    pageSize = parseInt(pageSizeParam, 10)
    if (isNaN(pageSize) || pageSize < 1 || pageSize > 100) {
      return badRequest('page_size must be a number between 1 and 100')
    }
  }

  try {
    if (type === 'tiles') {
      const { items, nextCursor } = await listDeletedTiles(user.id, {
        cursor,
        pageSize,
      })
      return NextResponse.json({
        data: items,
        next_cursor: nextCursor,
      })
    }

    if (type === 'boards') {
      const { items, nextCursor } = await listDeletedBoards(user.id, {
        cursor,
        pageSize,
      })
      return NextResponse.json({
        data: items,
        next_cursor: nextCursor,
      })
    }

    // type === 'all': merge tiles and boards, sorted by deleted_at desc.
    // The merged cursor is a base64url-encoded JSON object holding the
    // per-list sub-cursors so a caller can page through the full merged
    // stream without losing items from either side.
    const effectivePageSize = pageSize ?? 20

    let tilesCursor: string | undefined
    let boardsCursor: string | undefined
    if (cursor) {
      try {
        const decoded = JSON.parse(
          Buffer.from(cursor, 'base64url').toString('utf8')
        ) as { t?: unknown; b?: unknown }
        if (typeof decoded.t === 'string') tilesCursor = decoded.t
        if (typeof decoded.b === 'string') boardsCursor = decoded.b
      } catch {
        return badRequest('Invalid cursor')
      }
    }

    const [tilesResult, boardsResult] = await Promise.all([
      listDeletedTiles(user.id, { pageSize: effectivePageSize, cursor: tilesCursor }),
      listDeletedBoards(user.id, { pageSize: effectivePageSize, cursor: boardsCursor }),
    ])

    // Tag each fetched item with its source list so we can produce
    // accurate per-list sub-cursors after the merge/slice below.
    type SourcedItem = {
      source: 'tile' | 'board'
      id: string
      deleted_at: Date
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      raw: any
    }
    const tagged: SourcedItem[] = [
      ...tilesResult.items.map((item) => ({
        source: 'tile' as const,
        id: item.id,
        deleted_at: item.deleted_at,
        raw: item,
      })),
      ...boardsResult.items.map((item) => ({
        source: 'board' as const,
        id: item.id,
        deleted_at: item.deleted_at,
        raw: item,
      })),
    ].sort((a, b) => {
      const td = b.deleted_at.getTime() - a.deleted_at.getTime()
      if (td !== 0) return td
      return a.id.localeCompare(b.id)
    })

    const taken = tagged.slice(0, effectivePageSize)
    const formattedItems = taken.map((t) => ({
      ...t.raw,
      deleted_at: t.deleted_at.toISOString(),
    }))

    // Compute next sub-cursor for a list given what we consumed from it.
    // - If nothing consumed but items were fetched, reuse the incoming
    //   cursor so the next request refetches those items and the merge
    //   gets another chance to consume them.
    // - If only part of the fetched page was consumed, the next cursor is
    //   the id of the last consumed item (Prisma `cursor + skip: 1` then
    //   resumes after it in the same sort order).
    // - If the entire fetched page was consumed, advance to the list's
    //   own nextCursor (which may itself be null when exhausted).
    function computeNextSubCursor(
      consumed: SourcedItem[],
      fetched: { items: unknown[]; nextCursor: string | null },
      incoming: string | undefined
    ): string | null {
      if (consumed.length === 0) {
        return fetched.items.length === 0 ? null : (incoming ?? null)
      }
      if (consumed.length < fetched.items.length) {
        return consumed[consumed.length - 1].id
      }
      return fetched.nextCursor
    }

    const consumedTiles = taken.filter((t) => t.source === 'tile')
    const consumedBoards = taken.filter((t) => t.source === 'board')
    const nextTilesCursor = computeNextSubCursor(consumedTiles, tilesResult, tilesCursor)
    const nextBoardsCursor = computeNextSubCursor(consumedBoards, boardsResult, boardsCursor)

    let nextCursorOut: string | null = null
    if (nextTilesCursor !== null || nextBoardsCursor !== null) {
      const payload: { t?: string; b?: string } = {}
      if (nextTilesCursor !== null) payload.t = nextTilesCursor
      if (nextBoardsCursor !== null) payload.b = nextBoardsCursor
      nextCursorOut = Buffer.from(JSON.stringify(payload)).toString('base64url')
    }

    return NextResponse.json({
      data: formattedItems,
      next_cursor: nextCursorOut,
    })
  } catch (error) {
    console.error('List trash error:', error)
    return internalError()
  }
}

export async function DELETE(request: NextRequest) {
  let user
  try {
    // Permanent delete is session-only - API keys cannot perform this operation
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const [deletedTiles, deletedBoards] = await Promise.all([
      permanentlyDeleteAllTiles(user.id),
      permanentlyDeleteAllBoards(user.id),
    ])

    return NextResponse.json({
      data: {
        success: true,
        deleted_tiles: deletedTiles,
        deleted_boards: deletedBoards,
      },
    })
  } catch (error) {
    console.error('Empty trash error:', error)
    return internalError()
  }
}
