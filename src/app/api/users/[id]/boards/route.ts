/**
 * User Boards API Route
 *
 * GET /api/users/:id/boards - Browse public boards by a specific user
 */

import { NextRequest, NextResponse } from 'next/server'
import { listUserPublicBoards } from '@/lib/services/search-service'
import { badRequest, notFound, internalError } from '@/lib/api/errors'
import { db } from '@/lib/db/client'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: userId } = await params

  // Validate UUID format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!uuidRegex.test(userId)) {
    return badRequest('Invalid user ID format')
  }

  // Check if user exists
  const user = await db.user.findUnique({
    where: { id: userId },
  })

  if (!user) {
    return notFound('User not found')
  }

  const searchParams = request.nextUrl.searchParams
  const offsetParam = searchParams.get('offset')
  const offset = offsetParam ? parseInt(offsetParam, 10) : undefined
  const pageSizeParam = searchParams.get('pageSize')
  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined

  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  if (offsetParam && (isNaN(offset!) || offset! < 0)) {
    return badRequest('offset must be a non-negative number')
  }

  try {
    const result = await listUserPublicBoards(userId, { pageSize, offset })

    return NextResponse.json({
      data: result.boards,
      next_offset: result.next_offset,
    })
  } catch (error) {
    console.error('List user boards error:', error)
    return internalError()
  }
}
