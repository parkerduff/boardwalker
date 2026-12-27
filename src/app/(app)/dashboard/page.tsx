/**
 * Dashboard Page
 *
 * Two independent sections (boards, recent tiles) stream in via Suspense.
 * Auth gate is the only blocking step before paint; everything else flows
 * in parallel.
 */

import { Suspense } from 'react'
import { requireSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { BoardTilesView } from '@/components/board-tiles-view'
import { db } from '@/lib/db/client'
import { getAssetSignedUrls, getTileSignedUrls } from '@/lib/services/tile-service'
import { listDashboardBoards } from '@/lib/services/board-service'
import { BoardsGrid } from '@/components/boards-grid'
import { BoardsSectionSkeleton } from './loading'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  let user
  try {
    user = await requireSessionUser()
  } catch {
    redirect('/login')
  }

  return (
    <>
      <section className="mb-0">
        <Suspense fallback={<BoardsSectionSkeleton />}>
          <BoardsSectionAsync userId={user.id} />
        </Suspense>
      </section>

      <section>
        <div className="sr-only">
          <h2 className="text-xl tracking-tight font-semibold">Recent tiles</h2>
        </div>
        <Suspense fallback={<RecentTilesSkeleton />}>
          <RecentTilesAsync userId={user.id} />
        </Suspense>
      </section>
    </>
  )
}

// -----------------------------------------------------------------------------
// Boards section (streams in)
// -----------------------------------------------------------------------------

async function BoardsSectionAsync({ userId }: { userId: string }) {
  const boards = await listDashboardBoards(userId)

  // Resolve preview URLs - fully parallel
  const boardsWithPreviews = await Promise.all(
    boards.map(async (board) => {
      const urls = board.asset_id
        ? await getAssetSignedUrls({ ...board, id: board.asset_id })
        : null

      return {
        id: board.id,
        name: board.name,
        description: board.description,
        visibility: board.visibility,
        invited: board.owner_id !== userId,
        _count: { board_tiles: Number(board.tile_count) },
        coverUrl: urls?.thumbnail,
        created_at: board.created_at.toISOString(),
        updated_at: board.updated_at.toISOString(),
      }
    })
  )

  return <BoardsGrid boards={boardsWithPreviews} />
}

// -----------------------------------------------------------------------------
// Recent tiles section (streams in)
// -----------------------------------------------------------------------------

async function RecentTilesAsync({ userId }: { userId: string }) {
  const tiles = await db.tile.findMany({
    where: {
      owner_id: userId,
      deleted_at: null,
    },
    orderBy: { created_at: 'desc' },
    take: 8,
    select: {
      id: true,
      title: true,
      caption: true,
      notes: true,
      source_url: true,
      _count: { select: { media: true } },
      cover_media: {
        select: {
          asset: {
            select: { id: true, width: true, height: true, signed_urls: true, signed_urls_expire_at: true, image_sizes: true },
          },
        },
      },
    },
  })

  const tilesWithUrls = (
    await Promise.all(
      tiles.map(async (tile) => {
        const signedUrls = await getTileSignedUrls(tile)
        if (!signedUrls || !tile.cover_media) return null
        return {
          id: tile.id,
          title: tile.title,
          caption: tile.caption,
          notes: tile.notes,
          sourceUrl: tile.source_url,
          thumbnailUrl: signedUrls.thumbnail,
          displayUrl: signedUrls.display || signedUrls.original,
          image_width: tile.cover_media.asset.width,
          image_height: tile.cover_media.asset.height,
          mediaCount: tile._count.media,
        }
      })
    )
  ).filter((t) => t !== null)

  if (tilesWithUrls.length === 0) {
    return (
      <div className="max-md:hidden rounded-lg border border-dashed border-[--color-border] p-10 text-center">
        <p className="text-sm text-[--color-text-muted]">No tiles yet. Open a board to add images.</p>
      </div>
    )
  }

  return <BoardTilesView tiles={tilesWithUrls} isOwner basePath="/dashboard" />
}

function RecentTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 min-[600px]:grid-cols-3 lg:grid-cols-4 gap-1.5 motion-safe:animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
      ))}
    </div>
  )
}
