/**
 * Restore Tile API Route
 *
 * POST /api/tiles/:id/restore - Restore a soft-deleted tile
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { restoreTile, TileServiceError } from '@/lib/services/tile-service'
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
    const tile = await restoreTile(tileId, user.id)
    const dto = await toTileDetailDto(tile, { isOwner: true })
    if (!dto) {
      console.error('Restore tile: serialization returned null', { tileId: tile.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dto })
  } catch (error) {
    if (error instanceof TileServiceError) {
      if (error.statusCode === 404) {
        return notFound()
      }
      return badRequest(error.message)
    }
    console.error('Restore tile error:', error)
    return internalError()
  }
}
