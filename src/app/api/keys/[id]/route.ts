/**
 * Single API Key API Route
 *
 * DELETE /api/keys/:id - Revoke an API key
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { revokeApiKey, ApiKeyError } from '@/lib/services/apikey-service'
import { notFound, conflict, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id: keyId } = await params

  let user
  try {
    // API key lifecycle routes are session-only
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    await revokeApiKey(user.id, keyId)
    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    if (error instanceof ApiKeyError) {
      if (error.code === 'NOT_FOUND') {
        return notFound(error.message)
      }
      if (error.code === 'ALREADY_REVOKED') {
        return conflict(error.message)
      }
    }
    console.error('Revoke API key error:', error)
    return internalError()
  }
}
