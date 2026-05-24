/**
 * Duplicate Tile API Route
 *
 * POST /api/tiles/:id/duplicate - Create a copy of an existing tile
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { duplicateTile, TileServiceError } from '@/lib/services/tile-service'
import { toTileDetailDto } from '@/lib/dto/tile-serializers'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { id: tileId } = await context.params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  try {
    const newTile = await duplicateTile(tileId, user.id)
    const dto = await toTileDetailDto(newTile, { isOwner: true })
    if (!dto) {
      console.error('Duplicate tile: serialization returned null', { tileId: newTile.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dto }, { status: 201 })
  } catch (error) {
    if (error instanceof TileServiceError) {
      if (error.statusCode === 404) {
        return notFound()
      }
      return badRequest(error.message)
    }
    console.error('Duplicate tile error:', error)
    return internalError()
  }
}
