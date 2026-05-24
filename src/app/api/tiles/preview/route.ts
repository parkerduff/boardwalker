/**
 * POST /api/tiles/preview
 *
 * Extract image candidates from a URL without saving anything.
 * Requires API key authentication.
 *
 * Request: { url: string }
 * Response: { data: TilePreviewDto }
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { previewUrl, TileServiceError } from '@/lib/services/tile-service'
import { badRequest, internalError, handleAuthError } from '@/lib/api/errors'

export async function POST(request: NextRequest) {
  try {
    await requireAuth(request, { scope: 'tiles:read' })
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

  const { url } = body as { url?: unknown }

  if (typeof url !== 'string' || !url.trim()) {
    return badRequest('url is required and must be a non-empty string')
  }

  try {
    const preview = await previewUrl(url.trim())
    return NextResponse.json({ data: preview })
  } catch (error) {
    if (error instanceof TileServiceError) {
      return badRequest(error.message, [{ code: error.code, message: error.message }])
    }
    console.error('Preview URL error:', error)
    return internalError()
  }
}
