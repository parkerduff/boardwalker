/**
 * Board Viewers API Routes
 *
 * GET /api/boards/:id/viewers - List viewers for a board (owner-only)
 * POST /api/boards/:id/viewers - Invite a viewer (owner-only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { personalPeople } from '@/lib/auth/personal-user'
import {
  listBoardViewers,
  inviteViewer,
  SharingServiceError,
} from '@/lib/services/sharing-service'
import { notFound, badRequest, conflict, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:read' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const viewers = await listBoardViewers(boardId, user.id)

    const dtos = viewers.map((v) => ({
      user_id: v.user_id,
      email: v.viewer.email,
      username: v.viewer.username,
      invited_at: v.invited_at.toISOString(),
      can_add: v.can_add,
    }))

    // On a private list, offer everyone who could be invited.
    const people = personalPeople()?.filter((login) => login !== user.email)
    return NextResponse.json({ data: dtos, people })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('List viewers error:', error)
    return internalError()
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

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

  const { identifier, can_add = false } = body as { identifier?: unknown; can_add?: unknown }

  if (typeof can_add !== 'boolean') return badRequest('can_add must be true or false')

  if (typeof identifier !== 'string' || !identifier.trim()) {
    return badRequest('identifier is required and must be a non-empty string')
  }

  try {
    const viewer = await inviteViewer(boardId, user.id, identifier.trim(), can_add)

    return NextResponse.json({
      data: {
        user_id: viewer.user_id,
        email: viewer.viewer.email,
        username: viewer.viewer.username,
        invited_at: viewer.invited_at.toISOString(),
        can_add: viewer.can_add,
      },
    }, { status: 201 })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      if (error.statusCode === 409) {
        return conflict(error.message, [{ code: error.code, message: error.message }])
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Invite viewer error:', error)
    return internalError()
  }
}
