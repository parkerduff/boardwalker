/**
 * API Keys API Routes
 *
 * GET /api/keys - List user's API keys
 * POST /api/keys - Generate a new API key
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { createApiKey, listApiKeys, ApiKeyError } from '@/lib/services/apikey-service'
import type { ApiKeyScope } from '@/lib/dto/types'
import { badRequest, internalError, handleAuthError } from '@/lib/api/errors'

export async function GET(request: NextRequest) {
  let user
  try {
    // API key lifecycle routes are session-only
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const keys = await listApiKeys(user.id)
    return NextResponse.json({ data: keys })
  } catch (error) {
    console.error('List API keys error:', error)
    return internalError()
  }
}

export async function POST(request: NextRequest) {
  let user
  try {
    // API key lifecycle routes are session-only
    const auth = await requireAuth(request, { sessionOnly: true })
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

  const { name, scopes } = body as { name?: unknown; scopes?: unknown }

  if (!name || typeof name !== 'string') {
    return badRequest('name is required and must be a string')
  }

  // Validate scopes if provided
  let validatedScopes: ApiKeyScope[] | undefined
  if (scopes !== undefined) {
    if (!Array.isArray(scopes)) {
      return badRequest('scopes must be an array')
    }
    if (!scopes.every((s) => typeof s === 'string')) {
      return badRequest('scopes must be an array of strings')
    }
    validatedScopes = scopes as ApiKeyScope[]
  }

  try {
    const apiKey = await createApiKey(user.id, name, validatedScopes)
    return NextResponse.json({ data: apiKey }, { status: 201 })
  } catch (error) {
    if (error instanceof ApiKeyError) {
      return badRequest(error.message)
    }
    console.error('Create API key error:', error)
    return internalError()
  }
}
