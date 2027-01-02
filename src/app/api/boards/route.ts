/**
 * Board API Routes
 *
 * POST /api/boards - Create a new board
 * GET /api/boards - List user's boards (with pagination, sorting, filtering)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import {
  createBoard,
  listUserBoards,
  BoardServiceError,
  type BoardSortOrder,
  type BoardFilter,
} from '@/lib/services/board-service'
import { toBoardListItemDto, toBoardListItemDtoList } from '@/lib/dto/board-serializers'
import { badRequest, internalError, handleAuthError } from '@/lib/api/errors'

export async function POST(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:write' })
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

  const { name, description, visibility } = body as {
    name?: unknown
    description?: unknown
    visibility?: unknown
  }

  if (typeof name !== 'string' || !name.trim()) {
    return badRequest('name is required and must be a non-empty string')
  }

  try {
    const board = await createBoard({
      userId: user.id,
      name: name.trim(),
      description: typeof description === 'string' ? description : undefined,
      visibility: typeof visibility === 'string' ? visibility as 'private' | 'public' | 'link_shared' : undefined,
    })

    const dto = await toBoardListItemDto({ ...board, _count: { board_tiles: 0 } })
    return NextResponse.json({ data: dto }, { status: 201 })
  } catch (error) {
    if (error instanceof BoardServiceError) {
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Board creation error:', error)
    return internalError()
  }
}

export async function GET(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:read' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const cursor = searchParams.get('cursor') || undefined
  const pageSizeParam = searchParams.get('pageSize')
  const sortParam = searchParams.get('sort')
  const filterParam = searchParams.get('filter')

  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined
  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  const validSorts: BoardSortOrder[] = ['updated_at_desc', 'created_at_desc', 'name_asc', 'name_desc']
  if (sortParam && !validSorts.includes(sortParam as BoardSortOrder)) {
    return badRequest(`sort must be one of: ${validSorts.join(', ')}`)
  }

  const validFilters: BoardFilter[] = ['owned', 'shared', 'all', 'writable']
  if (filterParam && !validFilters.includes(filterParam as BoardFilter)) {
    return badRequest(`filter must be one of: ${validFilters.join(', ')}`)
  }

  try {
    const { boards, nextCursor } = await listUserBoards(user.id, {
      cursor,
      query: searchParams.get('q') || undefined,
      pageSize,
      sort: sortParam as BoardSortOrder | undefined,
      filter: filterParam as BoardFilter | undefined,
    })

    const dtos = await toBoardListItemDtoList(boards)

    return NextResponse.json({
      data: dtos,
      next_cursor: nextCursor,
    })
  } catch (error) {
    if (error instanceof BoardServiceError) return badRequest(error.message)
    console.error('List boards error:', error)
    return internalError()
  }
}
