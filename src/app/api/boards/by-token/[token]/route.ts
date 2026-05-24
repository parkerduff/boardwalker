/**
 * Board by Share Token API Route
 *
 * GET /api/boards/by-token/:token - Get board by share token (public, no auth required)
 */

import { NextRequest, NextResponse } from 'next/server'
import { getOptionalAuth } from '@/lib/auth'
import { getBoardByShareToken } from '@/lib/services/sharing-service'
import { getBoardDetail, BoardServiceError } from '@/lib/services/board-service'
import { toBoardDetailDto } from '@/lib/dto/board-serializers'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ token: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token } = await params

  // Per spec: conditional public routes with share tokens must hard-reject
  // malformed/invalid bearer credentials, even when a share token is present
  // (never silently downgrade to anonymous). A missing Authorization header
  // is fine — anonymous access via share_token is the intended flow here.
  try {
    await getOptionalAuth(request, { scope: 'boards:read' })
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const cursor = searchParams.get('cursor') || undefined
  const pageSizeParam = searchParams.get('pageSize')

  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined
  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  try {
    // Verify token and get board
    const result = await getBoardByShareToken(token)
    if (!result) {
      return notFound('Board not found')
    }

    // Get full board detail with tiles
    const board = await getBoardDetail(result.board.id, { cursor, pageSize: pageSize ?? 50 })
    if (!board) {
      return notFound('Board not found')
    }

    const dto = await toBoardDetailDto(board)
    return NextResponse.json({ data: dto })
  } catch (error) {
    if (error instanceof BoardServiceError && error.code === 'INVALID_CURSOR') {
      return badRequest('Invalid cursor')
    }
    console.error('Get board by token error:', error)
    return internalError()
  }
}
