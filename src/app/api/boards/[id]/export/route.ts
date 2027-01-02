/**
 * Board Export API Route
 *
 * GET /api/boards/:id/export?format=json|zip|pdf
 *
 * Export board data in various formats.
 * Requires API key auth and board access permissions.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, requireBoardAccess, NotFoundError } from '@/lib/auth'
import { db } from '@/lib/db/client'
import { getStorageAdapter } from '@/lib/adapters'
import { badRequest, notFound, internalError, handleAuthError } from '@/lib/api/errors'
import { toTileDetailDto, type ImageSizes } from '@/lib/dto/tile-serializers'
import type { TileDetailDto, Visibility } from '@/lib/dto/types'

const STORAGE_BUCKET = 'tiles'

// JSZip builds the archive in memory and returns a single Blob, so we have
// to bound both the number of tiles included and the total bytes loaded.
// Beyond these limits, callers should use the JSON format (or page through
// tiles separately).
const MAX_ZIP_EXPORT_TILES = 1000
// Hard cap on total bytes pulled into memory for the archive. Even with
// 1000 tiles, a board full of 20MB images would exhaust the function's
// memory budget; bail before we OOM. (Vercel default function memory is
// 1024 MB; we leave headroom for JSZip overhead + response buffer.)
const MAX_ZIP_EXPORT_BYTES = 500 * 1024 * 1024 // 500 MB

interface RouteParams {
  params: Promise<{ id: string }>
}

type ExportFormat = 'json' | 'zip' | 'pdf'

/**
 * Matches the documented `BoardExportDto` in PRODUCT_API_DB_DESIGN.md /
 * IMPLEMENTATION.md: `Omit<BoardDetailDto, 'tiles' | 'next_cursor'>` plus
 * `tiles: TileDetailDto[]` and an ISO `exported_at` timestamp.
 */
interface BoardExportDto {
  exported_at: string
  board: {
    id: string
    owner_id: string
    name: string
    description: string | null
    visibility: Visibility
    owner: { id: string; username: string | null }
    created_at: string
    updated_at: string
  }
  tiles: TileDetailDto[]
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { id: boardId } = await params

  let user
  try {
    const auth = await requireAuth(request, { scope: 'boards:read' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  // Get format from query params
  const { searchParams } = new URL(request.url)
  const format = (searchParams.get('format') ?? 'json') as ExportFormat

  if (!['json', 'zip', 'pdf'].includes(format)) {
    return badRequest('format must be one of: json, zip, pdf')
  }

  // Verify board access
  try {
    await requireBoardAccess(boardId, { userId: user.id })
  } catch (error) {
    if (error instanceof NotFoundError) {
      return notFound('Board not found')
    }
    throw error
  }

  // Reload with owner so the JSON export can satisfy
  // `Omit<BoardDetailDto, 'tiles' | 'next_cursor'>` (which includes the
  // owner object). The access check above guarantees this row exists and
  // is readable; we re-fetch here rather than extending requireBoardAccess.
  const board = await db.board.findUnique({
    where: { id: boardId },
    include: {
      owner: { select: { id: true, username: true } },
    },
  })
  if (!board || board.deleted_at) {
    return notFound('Board not found')
  }

  try {
    // For ZIP, check the tile count before loading full data to avoid
    // allocating a large object graph only to reject the request.
    if (format === 'zip') {
      const tileCount = await db.boardTile.count({
        where: { board_id: boardId, tile: { deleted_at: null } },
      })
      if (tileCount > MAX_ZIP_EXPORT_TILES) {
        return badRequest(
          `ZIP export supports up to ${MAX_ZIP_EXPORT_TILES} tiles (board has ${tileCount}). Use format=json instead.`
        )
      }
    }

    // Fetch board tiles with tile data. `_count.media` is included so the
    // serialized TileDetailDto carries an accurate `media_count` without a
    // per-tile lookup. `media` is included for ZIP export so multi-image
    // (carousel) tiles export every image, not just the cover.
    const boardTiles = await db.boardTile.findMany({
      where: {
        board_id: boardId,
        tile: {
          deleted_at: null,
        },
      },
      include: {
        tile: {
          include: {
            cover_media: { include: { asset: true } },
            media: {
              include: { asset: true },
              orderBy: { position: 'asc' },
            },
            _count: { select: { media: true } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    })

    if (format === 'json') {
      // Build the canonical `BoardExportDto`: tiles are full `TileDetailDto`s
      // (notes elided for non-owners by `toTileDetailDto`) and the board
      // matches `Omit<BoardDetailDto, 'tiles' | 'next_cursor'>`.
      const tileDtosOrNull = await Promise.all(
        boardTiles.map((bt) =>
          toTileDetailDto(bt.tile, {
            isOwner: bt.tile.owner_id === user.id,
            accessibleBoards: [{ id: board.id, name: board.name }],
          })
        )
      )
      // Don't silently drop tiles that failed to serialize: the export
      // count must match the board's tile count, and a partial export
      // would be misleading. Fail loudly instead.
      const failedIndex = tileDtosOrNull.findIndex((t) => t === null)
      if (failedIndex !== -1) {
        console.error(
          `Export: failed to serialize tile ${boardTiles[failedIndex].tile.id} for board ${boardId}`
        )
        return internalError()
      }
      const tiles = tileDtosOrNull as TileDetailDto[]

      const exportData: BoardExportDto = {
        exported_at: new Date().toISOString(),
        board: {
          id: board.id,
          owner_id: board.owner_id,
          name: board.name,
          description: board.description,
          visibility: board.visibility as Visibility,
          owner: {
            id: board.owner.id,
            username: board.owner.username,
          },
          created_at: board.created_at.toISOString(),
          updated_at: board.updated_at.toISOString(),
        },
        tiles,
      }

      return NextResponse.json({ data: exportData })
    }

    if (format === 'zip') {
      // ZIP export: images + metadata.json (count already verified above)
      // Using JSZip library
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const storage = getStorageAdapter()

      // Add images (use display size if available, otherwise original).
      // Track cumulative bytes so a board full of large originals can't
      // OOM the function — bail with a 413 once we exceed the budget.
      // Metadata entries are recorded only after the corresponding image
      // is successfully written so `metadata.json` can never list a
      // filename that's missing from the archive.
      //
      // Multi-image (carousel) tiles export every media item, ordered by
      // position. Single-image tiles fall back to the cover. Filenames are
      // suffixed with `-{position}` for multi-image tiles so the archive
      // is self-describing and order-stable.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tileMetadataEntries: any[] = []
      let bytesLoaded = 0
      for (const bt of boardTiles) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mediaList = (bt.tile as any).media as Array<{
          position: number
          asset: { width: number; height: number; image_sizes: unknown }
        }> | undefined
        const coverAsset = bt.tile.cover_media?.asset

        // Build the per-tile list of (asset, position) entries. Prefer the
        // full media list (carousels); fall back to the cover for legacy
        // tiles where `media` is empty but a cover exists.
        type MediaEntry = {
          position: number
          asset: { width: number; height: number; image_sizes: unknown }
        }
        const entries: MediaEntry[] =
          mediaList && mediaList.length > 0
            ? mediaList
            : coverAsset
              ? [{ position: 0, asset: coverAsset }]
              : []
        if (entries.length === 0) continue

        const isMulti = entries.length > 1
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tileFiles: any[] = []
        let tileAddFailed = false

        for (const entry of entries) {
          const imageSizes = entry.asset.image_sizes as unknown as ImageSizes
          const imagePath = imageSizes.display ?? imageSizes.original
          const ext = imagePath.split('.').pop() || 'webp'
          const filename = isMulti
            ? `${bt.tile.id}-${entry.position}.${ext}`
            : `${bt.tile.id}.${ext}`

          try {
            const imageBuffer = await storage.download(STORAGE_BUCKET, imagePath)
            if (bytesLoaded + imageBuffer.byteLength > MAX_ZIP_EXPORT_BYTES) {
              return NextResponse.json(
                {
                  error: {
                    code: 'EXPORT_TOO_LARGE',
                    message: `ZIP export exceeded the ${Math.round(MAX_ZIP_EXPORT_BYTES / (1024 * 1024))} MB total-bytes budget. Use format=json instead.`,
                  },
                },
                { status: 413 }
              )
            }
            bytesLoaded += imageBuffer.byteLength
            zip.file(`images/${filename}`, imageBuffer)
            tileFiles.push({
              filename,
              position: entry.position,
              width: entry.asset.width,
              height: entry.asset.height,
            })
          } catch (error) {
            console.error(`Failed to add tile ${bt.tile.id} media ${entry.position} to zip:`, error)
            // Fail loud rather than silently drop tiles from the export.
            // Matches the JSON path's behavior of refusing to ship a partial
            // result. Roll back any files already added for this tile so the
            // (unused) archive never contains orphan images.
            tileAddFailed = true
            break
          }
        }

        if (tileAddFailed) {
          for (const f of tileFiles) {
            zip.remove(`images/${f.filename}`)
          }
          return internalError()
        }

        if (tileFiles.length === 0) {
          continue
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tileMetadata: any = {
          id: bt.tile.id,
          // `filename` retained for single-image tiles for backward
          // compatibility with existing ZIP consumers; multi-image tiles
          // expose the full ordered list in `media`.
          filename: tileFiles[0].filename,
          title: bt.tile.title,
          caption: bt.tile.caption,
          source_url: bt.tile.source_url,
          product_url: bt.tile.product_url ?? null,
          width: tileFiles[0].width,
          height: tileFiles[0].height,
        }
        if (isMulti) {
          tileMetadata.media = tileFiles.map((f) => ({
            filename: f.filename,
            position: f.position,
            width: f.width,
            height: f.height,
          }))
        }
        // Notes belong to whoever added the tile (omit entirely for non-owners per API contract)
        if (bt.tile.owner_id === user.id) {
          tileMetadata.notes = bt.tile.notes
        }
        tileMetadataEntries.push(tileMetadata)
      }

      const metadata = {
        board: {
          id: board.id,
          name: board.name,
          description: board.description,
        },
        tiles: tileMetadataEntries,
        exported_at: new Date().toISOString(),
      }
      zip.file('metadata.json', JSON.stringify(metadata, null, 2))

      const zipBlob = await zip.generateAsync({ type: 'blob' })

      return new NextResponse(zipBlob, {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${board.name.replace(/[^a-z0-9]/gi, '_')}_export.zip"`,
        },
      })
    }

    if (format === 'pdf') {
      // PDF export: board snapshot with images
      // This would require a PDF library like pdfkit or puppeteer
      // For MVP, return a simple error suggesting to use JSON or ZIP
      return badRequest('PDF export is not yet implemented. Please use json or zip format.')
    }

    return badRequest('Invalid format')
  } catch (error) {
    console.error('Export error:', error)
    return internalError()
  }
}
