/**
 * Tile Duplicate Check API
 *
 * POST /api/tiles/check-duplicate - Check if image already exists
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { checkForDuplicate } from '@/lib/services/tile-service'
import { badRequest, internalError, payloadTooLarge, handleAuthError } from '@/lib/api/errors'

const MAX_UPLOAD_SIZE = 20 * 1024 * 1024 // 20MB

export async function POST(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:read' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const contentType = request.headers.get('content-type') || ''
  if (!contentType.includes('multipart/form-data')) {
    return badRequest('Content-Type must be multipart/form-data')
  }

  // Reject oversized requests before buffering the body.
  const contentLength = parseInt(request.headers.get('content-length') ?? '', 10)
  if (!isNaN(contentLength) && contentLength > MAX_UPLOAD_SIZE) {
    return payloadTooLarge(`File size exceeds maximum of ${MAX_UPLOAD_SIZE / (1024 * 1024)}MB`)
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return badRequest('Invalid form data')
  }

  const file = formData.get('file')
  if (!file || !(file instanceof File)) {
    return badRequest('file field is required')
  }

  if (file.size > MAX_UPLOAD_SIZE) {
    return payloadTooLarge(`File size exceeds maximum of ${MAX_UPLOAD_SIZE / (1024 * 1024)}MB`)
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const result = await checkForDuplicate(buffer, user.id)

    if (result.isDuplicate && result.existingTile) {
      return NextResponse.json({
        isDuplicate: true,
        existingTile: {
          id: result.existingTile.id,
          title: result.existingTile.title,
        },
        imageHash: result.imageHash,
      })
    }

    return NextResponse.json({
      isDuplicate: false,
      imageHash: result.imageHash,
    })
  } catch (error) {
    console.error('Duplicate check error:', error)
    return internalError()
  }
}
