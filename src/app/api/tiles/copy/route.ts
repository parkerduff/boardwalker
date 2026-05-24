/**
 * Tile Copy API
 *
 * POST /api/tiles/copy - Copy a public tile to user's board (creates full duplicate)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { copyAccessibleTile, TileServiceError } from '@/lib/services/tile-service'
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

  const { tile_id, board_id, share_token } = body as { tile_id?: unknown; board_id?: unknown; share_token?: unknown }

  if (typeof tile_id !== 'string' || !tile_id.trim()) {
    return badRequest('tile_id is required')
  }

  if (typeof board_id !== 'string' || !board_id.trim()) {
    return badRequest('board_id is required')
  }

  try {
    const tile = await copyAccessibleTile(
      tile_id,
      board_id,
      user.id,
      typeof share_token === 'string' ? share_token : undefined
    )
    const dtos = await toTileDetailDtoList([tile], true)
    if (!dtos[0]) {
      console.error('Tile copy: serialization returned no DTO', { tileId: tile.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dtos[0] }, { status: 201 })
  } catch (error) {
    if (error instanceof TileServiceError) {
      if (error.statusCode === 404) {
        return notFound(error.message)
      }
      if (error.statusCode === 413) {
        return NextResponse.json(
          { error: { code: error.code, message: error.message } },
          { status: 413 }
        )
      }
      return badRequest(error.message)
    }
    console.error('Tile copy error:', error)
    return internalError()
  }
}
