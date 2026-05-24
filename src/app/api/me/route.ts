/**
 * User Profile API Routes
 *
 * GET /api/me - Get current user profile
 * PATCH /api/me - Update profile (username)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { badRequest, conflict, handleAuthError } from '@/lib/api/errors'
import type { MeDto } from '@/lib/dto/types'

export async function GET(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { sessionOnly: true })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const meDto: MeDto = {
    id: user.id,
    email: user.email,
    username: user.username,
    storage_used: Number(user.storage_used),
    storage_limit: Number(env.STORAGE_LIMIT_BYTES),
    created_at: user.created_at.toISOString(),
  }

  return NextResponse.json({ data: meDto })
}

export async function PATCH(request: NextRequest) {
  let user
  try {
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

  const { username } = body as { username?: unknown }

  // Validate username if provided
  if (username !== undefined) {
    if (username !== null && typeof username !== 'string') {
      return badRequest('username must be a string or null')
    }

    if (typeof username === 'string') {
      const trimmed = username.trim().toLowerCase()

      if (trimmed.length < 3) {
        return badRequest('username must be at least 3 characters')
      }

      if (trimmed.length > 30) {
        return badRequest('username must be 30 characters or less')
      }

      // Only allow [a-z0-9_]
      if (!/^[a-z0-9_]+$/.test(trimmed)) {
        return badRequest('username may only contain lowercase letters, numbers, and underscores')
      }

      // Check uniqueness (case-insensitive). The pre-check provides a
      // friendly error; the unique index on LOWER(username) closes the
      // race for concurrent requests where two writers both pass this
      // check before either commits.
      const existing = await db.user.findFirst({
        where: {
          username: { equals: trimmed, mode: 'insensitive' },
          id: { not: user.id },
        },
      })

      if (existing) {
        return conflict('Username is already taken')
      }

      let updatedUser
      try {
        updatedUser = await db.user.update({
          where: { id: user.id },
          data: { username: trimmed },
        })
      } catch (err) {
        // Prisma P2002 = unique constraint violation. Surface it as a
        // 409 instead of a 500 when the race-condition path is hit.
        if (err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P2002') {
          return conflict('Username is already taken')
        }
        throw err
      }

      const meDto: MeDto = {
        id: updatedUser.id,
        email: updatedUser.email,
        username: updatedUser.username,
        storage_used: Number(updatedUser.storage_used),
        storage_limit: Number(env.STORAGE_LIMIT_BYTES),
        created_at: updatedUser.created_at.toISOString(),
      }

      return NextResponse.json({ data: meDto })
    } else {
      // username is null - clear it
      const updatedUser = await db.user.update({
        where: { id: user.id },
        data: { username: null },
      })

      const meDto: MeDto = {
        id: updatedUser.id,
        email: updatedUser.email,
        username: updatedUser.username,
        storage_used: Number(updatedUser.storage_used),
        storage_limit: Number(env.STORAGE_LIMIT_BYTES),
        created_at: updatedUser.created_at.toISOString(),
      }

      return NextResponse.json({ data: meDto })
    }
  }

  // No fields to update
  return badRequest('No valid fields to update')
}
