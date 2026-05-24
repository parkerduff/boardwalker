/**
 * Tile Hash Check API
 *
 * POST /api/tiles/check-hash - Check if hash already exists (no file upload needed)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { db } from '@/lib/db/client'
import { badRequest, handleAuthError } from '@/lib/api/errors'

export async function POST(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:read' })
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
    return badRequest('Request body must be a JSON object')
  }

  const { hash } = body as { hash?: unknown }

  if (typeof hash !== 'string' || !hash.match(/^[a-f0-9]{64}$/)) {
    return badRequest('hash must be a 64-character hex string')
  }

  // image_hash lives on MediaAsset (deduped per-user). Resolve the asset
  // first, then find the most recent non-deleted tile that uses it.
  const asset = await db.mediaAsset.findFirst({
    where: {
      owner_id: user.id,
      image_hash: hash,
      purge_pending: false,
    },
    select: { id: true },
  })

  if (!asset) {
    return NextResponse.json({ isDuplicate: false })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tileMedia = await (db.tileMedia as any).findFirst({
    where: {
      asset_id: asset.id,
      tile: { deleted_at: null },
    },
    orderBy: { created_at: 'desc' },
    select: {
      tile: { select: { id: true, title: true } },
    },
  })

  if (tileMedia?.tile) {
    return NextResponse.json({
      isDuplicate: true,
      existingTile: {
        id: tileMedia.tile.id,
        title: tileMedia.tile.title,
      },
    })
  }

  return NextResponse.json({ isDuplicate: false })
}
