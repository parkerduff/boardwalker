import { productUrl } from '@/lib/product-url'
import { sharingEnabled } from '@/lib/personal'
/**
 * Single Tile API Routes
 *
 * GET /api/tiles/:id - Get tile details
 * PATCH /api/tiles/:id - Update tile metadata
 * DELETE /api/tiles/:id - Soft-delete tile
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, getOptionalAuth, requireTileAccess, NotFoundError } from '@/lib/auth'
import { toTileDetailDto } from '@/lib/dto/tile-serializers'
import { db } from '@/lib/db/client'
import { notFound, badRequest, internalError, handleAuthError } from '@/lib/api/errors'
import { getBoardByShareToken } from '@/lib/services/sharing-service'

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id: tileId } = await context.params

  // Optional auth - tile may be public
  let user
  try {
    const auth = await getOptionalAuth(request, { scope: 'tiles:read' })
    user = auth?.user
  } catch (error) {
    return handleAuthError(error)
  }

  // Share token support: a tile rendered inside a /b/<token> shared board
  // page needs to be readable by anonymous viewers. requireTileAccess does
  // not understand share tokens (spec: standalone tile reads don't), so we
  // verify the token here and short-circuit when it grants access to a
  // link_shared board the tile is on.
  const shareToken = request.nextUrl.searchParams.get('share_token')
  let tokenAccessGranted: {
    tile: Awaited<ReturnType<typeof requireTileAccess>>['tile']
    accessibleBoards: Awaited<ReturnType<typeof requireTileAccess>>['accessibleBoards']
  } | null = null
  if (shareToken) {
    try {
      const result = await getBoardByShareToken(shareToken)
      if (result) {
        const tile = await db.tile.findUnique({
          where: { id: tileId },
          include: {
            cover_media: { include: { asset: true } },
            board_tiles: {
              where: { board_id: result.board.id },
              include: { board: true },
            },
          },
        })
        if (tile && !tile.deleted_at && tile.board_tiles.length > 0) {
          tokenAccessGranted = {
            tile,
            accessibleBoards: tile.board_tiles
              .map((bt) => bt.board)
              .filter((b) => !b.deleted_at),
          }
        }
      }
    } catch {
      // Token validation failed; fall back to standard access check.
    }
  }

  try {
    const { tile, accessibleBoards } = tokenAccessGranted
      ? tokenAccessGranted
      : await requireTileAccess(tileId, user?.id)

    const isOwner = user?.id === tile.owner_id
    const metadataOnly = request.nextUrl.searchParams.get('metadata_only') === 'true'

    // Fast path: return metadata without signed URLs
    if (metadataOnly) {
      return NextResponse.json({
        data: {
          id: tile.id,
          title: tile.title,
          caption: tile.caption,
          source_url: tile.source_url,
          product_url: tile.product_url ?? null,
          visibility: tile.visibility || 'private',
          created_at: tile.created_at.toISOString(),
          image: {
            width: tile.cover_media?.asset.width ?? null,
            height: tile.cover_media?.asset.height ?? null,
          },
          accessible_boards: user
            ? accessibleBoards.map((b) => ({ id: b.id, name: b.name, removable: isOwner || b.owner_id === user.id }))
            : undefined,
        },
      })
    }

    const dto = await toTileDetailDto(tile, {
      isOwner,
      accessibleBoards: user
        ? accessibleBoards.map((b) => ({ id: b.id, name: b.name }))
        : undefined,
    })

    if (!dto) {
      console.error('Get tile: serialization returned null', { tileId: tile.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dto })
  } catch (error) {
    if (error instanceof NotFoundError) {
      return notFound()
    }
    console.error('Get tile error:', error)
    return internalError()
  }
}

const MAX_TITLE_LENGTH = 200
const MAX_CAPTION_LENGTH = 2000
const MAX_NOTES_LENGTH = 2000
const MAX_SOURCE_URL_LENGTH = 2000

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id: tileId } = await context.params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const tile = await db.tile.findUnique({
    where: { id: tileId },
  })

  if (!tile || tile.deleted_at) {
    return notFound()
  }

  if (tile.owner_id !== user.id) {
    return notFound()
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

  const { title, caption, notes, source_url, product_url, visibility } = body as {
    title?: unknown
    caption?: unknown
    notes?: unknown
    product_url?: unknown
    source_url?: unknown
    visibility?: unknown
  }

  const updates: { title?: string | null; caption?: string | null; notes?: string | null; product_url?: string | null; source_url?: string | null; visibility?: string } = {}

  if (title !== undefined) {
    if (title !== null && typeof title !== 'string') {
      return badRequest('title must be a string or null')
    }
    const trimmed = title?.trim() ?? null
    if (trimmed && trimmed.length > MAX_TITLE_LENGTH) {
      return badRequest(`title exceeds maximum length of ${MAX_TITLE_LENGTH} characters`)
    }
    updates.title = trimmed || null
  }

  if (caption !== undefined) {
    if (caption !== null && typeof caption !== 'string') {
      return badRequest('caption must be a string or null')
    }
    const trimmed = caption?.trim() ?? null
    if (trimmed && trimmed.length > MAX_CAPTION_LENGTH) {
      return badRequest(`caption exceeds maximum length of ${MAX_CAPTION_LENGTH} characters`)
    }
    updates.caption = trimmed || null
  }

  if (notes !== undefined) {
    if (notes !== null && typeof notes !== 'string') {
      return badRequest('notes must be a string or null')
    }
    const trimmed = notes?.trim() ?? null
    if (trimmed && trimmed.length > MAX_NOTES_LENGTH) {
      return badRequest(`notes exceeds maximum length of ${MAX_NOTES_LENGTH} characters`)
    }
    updates.notes = trimmed || null
  }

  if (product_url !== undefined) {
    const link = productUrl(product_url)
    if (link === undefined) return badRequest('Enter a valid HTTP or HTTPS product URL')
    updates.product_url = link
  }

  if (source_url !== undefined) {
    if (source_url !== null && typeof source_url !== 'string') {
      return badRequest('source_url must be a string or null')
    }
    const trimmed = source_url?.trim() ?? null
    if (trimmed && trimmed.length > MAX_SOURCE_URL_LENGTH) {
      return badRequest(`source_url exceeds maximum length of ${MAX_SOURCE_URL_LENGTH} characters`)
    }
    // Basic URL validation if provided
    if (trimmed && !trimmed.match(/^https?:\/\//i)) {
      return badRequest('source_url must be a valid HTTP or HTTPS URL')
    }
    updates.source_url = trimmed || null
  }

  if (visibility !== undefined) {
    if (!sharingEnabled && visibility !== 'private') return badRequest('Sharing is unavailable')
    // Note: 'link_shared' is not valid for tiles - only boards support share tokens
    const validVisibilities = ['private', 'public']
    if (typeof visibility !== 'string' || !validVisibilities.includes(visibility)) {
      return badRequest(`visibility must be one of: ${validVisibilities.join(', ')}`)
    }
    updates.visibility = visibility
  }

  if (Object.keys(updates).length === 0) {
    return badRequest('No valid fields to update')
  }

  try {
    const updated = await db.tile.update({
      where: { id: tileId },
      data: updates,
    })

    const dto = await toTileDetailDto(updated, { isOwner: true })
    if (!dto) {
      console.error('Update tile: serialization returned null', { tileId: updated.id })
      return internalError('Failed to serialize tile')
    }
    return NextResponse.json({ data: dto })
  } catch (error) {
    console.error('Update tile error:', error)
    return internalError()
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id: tileId } = await context.params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:delete' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const tile = await db.tile.findUnique({
    where: { id: tileId },
  })

  if (!tile || tile.deleted_at) {
    return notFound()
  }

  if (tile.owner_id !== user.id) {
    return notFound()
  }

  try {
    // Soft-delete: keep BoardTile rows so restore can recover board memberships.
    // Queries already filter by tile.deleted_at, and permanent delete cascades via FK.
    await db.tile.update({
      where: { id: tileId },
      data: { deleted_at: new Date() },
    })

    return NextResponse.json({ data: { success: true } })
  } catch (error) {
    console.error('Delete tile error:', error)
    return internalError()
  }
}
