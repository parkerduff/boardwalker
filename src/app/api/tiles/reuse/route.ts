/**
 * Tile Reuse API
 *
 * POST /api/tiles/reuse - Add existing tile to a board
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { reuseExistingTile, TileServiceError } from '@/lib/services/tile-service'
import { toTileDetailDtoList } from '@/lib/dto/tile-serializers'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'

export async function POST(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:write' })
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

  const { tile_id, board_id } = body as { tile_id?: unknown; board_id?: unknown }

  if (typeof tile_id !== 'string' || !tile_id.trim()) {
    return badRequest('tile_id is required')
  }

  if (typeof board_id !== 'string' || !board_id.trim()) {
    return badRequest('board_id is required')
  }

  try {
    const tile = await reuseExistingTile(tile_id, board_id, user.id)
    const dtos = await toTileDetailDtoList([tile], true)
    if (!dtos[0]) {
      console.error('Tile reuse: serialization returned no DTO', { tileId: tile.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dtos[0] })
  } catch (error) {
    if (error instanceof TileServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      return badRequest(error.message)
    }
    console.error('Tile reuse error:', error)
    return internalError()
  }
}
