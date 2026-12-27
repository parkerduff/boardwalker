/**
 * Cleanup Cron Endpoint
 *
 * GET /api/cron/cleanup - Purge expired soft-deleted items
 *
 * Secured via CRON_SECRET header. Run daily via Vercel Cron.
 * Deletes tiles soft-deleted > 30 days ago, GCs MediaAssets that no
 * longer have any TileMedia references (either freshly orphaned by the
 * tile delete, abandoned during import, or marked purge_pending),
 * and deletes expired boards.
 */

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { purgeOrphanAssets } from '@/lib/services/tile-service'

const RETENTION_DAYS = 30
const BATCH_SIZE = 100

function verifyCronSecret(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return false
  }

  const providedSecret = authHeader.slice(7)
  const expectedSecret = env.CRON_SECRET

  if (!expectedSecret) {
    console.error('CRON_SECRET not configured')
    return false
  }

  // Constant-time comparison
  try {
    const providedBuffer = Buffer.from(providedSecret)
    const expectedBuffer = Buffer.from(expectedSecret)
    if (providedBuffer.length !== expectedBuffer.length) {
      return false
    }
    return timingSafeEqual(providedBuffer, expectedBuffer)
  } catch {
    return false
  }
}

export async function GET(request: NextRequest) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  }

  if (!verifyCronSecret(request)) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Invalid or missing cron secret' } },
      { status: 401, headers }
    )
  }

  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS)

  let deletedTiles = 0
  let deletedBoards = 0
  let failedTiles = 0
  let purgedAssets = 0
  let retriedAssets = 0

  try {
    // Step 1: Hard-delete expired tiles (cascades TileMedia rows). For
    // each tile, capture its asset ids first so we can GC orphan assets
    // (assets shared with other tiles are preserved).
    const expiredTiles = await db.tile.findMany({
      where: {
        deleted_at: { lt: cutoffDate },
        purge_pending: false,
      },
      take: BATCH_SIZE,
      include: { media: { select: { asset_id: true } } },
    })

    for (const tile of expiredTiles) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const assetIds = ((tile as any).media as Array<{ asset_id: string }>).map((m) => m.asset_id)

        await db.tile.delete({ where: { id: tile.id } })

        if (assetIds.length > 0) {
          const purgeResult = await purgeOrphanAssets(tile.owner_id, assetIds)
          purgedAssets += purgeResult.purged
        }

        deletedTiles++
      } catch (error) {
        console.error(`Failed to purge tile ${tile.id}:`, error)
        await db.tile
          .update({
            where: { id: tile.id },
            data: { purge_pending: true },
          })
          .catch(() => {})
        failedTiles++
      }
    }

    // Step 2: A worker can stop after storing an image but before linking
    // it to a tile. Give active imports a day to finish before recovery.
    const abandonedBefore = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const pendingAssets = await db.mediaAsset.findMany({
      where: {
        OR: [
          { purge_pending: true },
          { created_at: { lt: abandonedBefore }, tile_media: { none: {} } },
        ],
      },
      take: BATCH_SIZE,
      select: { id: true, owner_id: true, purge_pending: true },
    })

    for (const asset of pendingAssets) {
      try {
        // Refuse to purge if the asset somehow still has references.
        const purgeResult = await purgeOrphanAssets(asset.owner_id, [asset.id])
        if (purgeResult.skipped > 0) {
          // Asset is back in use; `purgeOrphanAssets` already cleared the
          // purge_pending flag internally (see its "tile_media: { some }"
          // updateMany branch), so we just move on.
          continue
        }

        // Only count as retried if it actually purged this time. A failure
        // leaves the row purge_pending for the next run; counting it here
        // would overstate progress.
        if (purgeResult.purged > 0) {
          if (asset.purge_pending) retriedAssets += purgeResult.purged
          else purgedAssets += purgeResult.purged
          purgedAssets += purgeResult.purged
        }
      } catch (error) {
        console.error(`Retry failed for asset ${asset.id}:`, error)
        // The next run can retry failed or abandoned assets.
      }
    }

    // Step 3: Retry tile-level purge_pending leftovers. Tiles get marked
    // purge_pending when Step 1 fails to delete them, so they still carry
    // a non-null deleted_at. The soft-delete extension on `db.tile.findMany`
    // injects `deleted_at: null` when not specified, which would hide every
    // candidate here — pass `{ not: null }` to opt out.
    const pendingTiles = await db.tile.findMany({
      where: { purge_pending: true, deleted_at: { not: null } },
      take: BATCH_SIZE,
      include: { media: { select: { asset_id: true } } },
    })

    for (const tile of pendingTiles) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const assetIds = ((tile as any).media as Array<{ asset_id: string }>).map((m) => m.asset_id)

        await db.tile.delete({ where: { id: tile.id } })

        if (assetIds.length > 0) {
          const purgeResult = await purgeOrphanAssets(tile.owner_id, assetIds)
          purgedAssets += purgeResult.purged
        }

        deletedTiles++
      } catch (error) {
        console.error(`Retry tile-purge failed for ${tile.id}:`, error)
      }
    }

    // Step 4: Delete expired boards.
    const expiredBoards = await db.board.findMany({
      where: { deleted_at: { lt: cutoffDate } },
      take: BATCH_SIZE,
    })

    for (const board of expiredBoards) {
      try {
        await db.board.delete({ where: { id: board.id } })
        deletedBoards++
      } catch (error) {
        console.error(`Failed to purge board ${board.id}:`, error)
      }
    }

    return NextResponse.json(
      {
        data: {
          success: true,
          deleted_tiles: deletedTiles,
          deleted_boards: deletedBoards,
          failed_tiles: failedTiles,
          purged_assets: purgedAssets,
          retried_assets: retriedAssets,
          cutoff_date: cutoffDate.toISOString(),
        },
      },
      { headers }
    )
  } catch (error) {
    console.error('Cleanup job error:', error)
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Cleanup job failed' } },
      { status: 500, headers }
    )
  }
}
