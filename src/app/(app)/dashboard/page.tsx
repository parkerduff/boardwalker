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
import Link from 'next/link'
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
      <section className="mb-5 md:mb-10">
        <Suspense fallback={<BoardsSectionSkeleton />}>
          <BoardsSectionAsync userId={user.id} />
        </Suspense>
      </section>

      <section>
        <div className="max-md:sr-only flex items-center justify-between mb-5">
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
        if (!signedUrls) return null
        return { ...tile, thumbnailUrl: signedUrls.thumbnail }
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

  return (
    <div className="max-md:columns-2 md:grid md:grid-cols-3 lg:grid-cols-4 gap-2 md:gap-4">
      {tilesWithUrls.map((tile) => (
        <Link
          key={tile.id}
          href={`/tiles/${tile.id}`}
          className="group min-w-0 block max-md:break-inside-avoid max-md:mb-4"
          data-testid={`tile-card-${tile.id}`}
        >
          {tile.thumbnailUrl ? (
            <img
              src={tile.thumbnailUrl}
              alt={tile.title || ''}
              width={tile.cover_media?.asset.width}
              height={tile.cover_media?.asset.height}
              className="w-full h-auto md:aspect-square rounded-lg md:rounded-sm object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full aspect-square bg-[--color-bg] flex items-center justify-center">
              <span className="text-[--color-text-faint] text-sm">No image</span>
            </div>
          )}
          {tile.title && (
            <div className="pt-1.5 md:pt-2">
              <p className="text-xs line-clamp-2 break-words md:block md:text-sm md:truncate">{tile.title}</p>
            </div>
          )}
        </Link>
      ))}
    </div>
  )
}

function RecentTilesSkeleton() {
  return (
    <div className="max-md:columns-2 md:grid md:grid-cols-3 lg:grid-cols-4 gap-2 md:gap-4 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
      ))}
    </div>
  )
}
