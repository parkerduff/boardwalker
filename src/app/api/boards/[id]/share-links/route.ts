/**
 * Share Links API Routes
 *
 * GET /api/boards/:id/share-links - List share links for a board (owner-only)
 * POST /api/boards/:id/share-links - Create a new share link (owner-only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import {
  createShareLink,
  listShareLinks,
  SharingServiceError,
} from '@/lib/services/sharing-service'
import { env } from '@/lib/env'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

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

  const searchParams = request.nextUrl.searchParams
  const includeRevoked = searchParams.get('include_revoked') === 'true'

  try {
    const links = await listShareLinks(boardId, user.id, { includeRevoked })

    const dtos = links.map((link) => ({
      id: link.id,
      name: link.name,
      token_prefix: link.token_prefix,
      created_at: link.created_at.toISOString(),
      revoked_at: link.revoked_at?.toISOString() ?? null,
    }))

    return NextResponse.json({ data: dtos })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('List share links error:', error)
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

  let body: unknown = {}
  const contentType = request.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      body = await request.json()
    } catch {
      return badRequest('Invalid JSON body')
    }
  }

  const { name } = (body as { name?: unknown }) ?? {}

  try {
    const result = await createShareLink(
      boardId,
      user.id,
      typeof name === 'string' ? name : undefined
    )

    // Build the share URL
    const appOrigin = process.env.BOARDWALKER_ORIGIN || env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
    const shareUrl = `${appOrigin}/b/${result.raw_token}`

    return NextResponse.json({
      data: {
        id: result.id,
        name: result.name,
        share_token: result.raw_token,
        share_url: shareUrl,
        created_at: result.created_at.toISOString(),
        revoked_at: null,
      },
    }, { status: 201 })
  } catch (error) {
    if (error instanceof SharingServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Create share link error:', error)
    return internalError()
  }
}
