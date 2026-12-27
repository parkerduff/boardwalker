import { isPersonal } from '@/lib/personal'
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
import { getTileSignedUrls } from '@/lib/services/tile-service'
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
      <section className="mb-10">
        <Suspense fallback={<BoardsSectionSkeleton />}>
          <BoardsSectionAsync userId={user.id} />
        </Suspense>
      </section>

      <section>
        <div className="flex items-center justify-between mb-5">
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
  const boards = await db.board.findMany({
    where: {
      OR: isPersonal ? [{ owner_id: userId }] : [
        { owner_id: userId },
        { visibility: 'private', board_viewers: { some: { user_id: userId } } },
      ],
      deleted_at: null,
    },
    orderBy: { updated_at: 'desc' },
    take: 50,
    include: {
      _count: {
        select: {
          board_tiles: {
            where: { tile: { deleted_at: null } },
          },
        },
      },
      board_tiles: {
        where: { tile: { deleted_at: null } },
        orderBy: [{ is_cover: 'desc' }, { created_at: 'asc' }, { tile_id: 'asc' }],
        take: 1,
        include: {
          tile: { include: { cover_media: { include: { asset: true } } } },
        },
      },
    },
  })

  // Resolve preview URLs - fully parallel
  const boardsWithPreviews = await Promise.all(
    boards.map(async (board) => {
      const cover = board.board_tiles[0]?.tile
      const urls = cover && await getTileSignedUrls(cover)

      return {
        id: board.id,
        name: board.name,
        description: board.description,
        visibility: board.visibility,
        invited: board.owner_id !== userId,
        _count: board._count,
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
    include: { cover_media: { include: { asset: true } } },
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
      <div className="rounded-lg border border-dashed border-[--color-border] p-10 text-center">
        <p className="text-sm text-[--color-text-muted]">No tiles yet. Open a board to add images.</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {tilesWithUrls.map((tile) => (
        <Link
          key={tile.id}
          href={`/tiles/${tile.id}`}
          className="group min-w-0"
          data-testid={`tile-card-${tile.id}`}
        >
          {tile.thumbnailUrl ? (
            <img
              src={tile.thumbnailUrl}
              alt={tile.title || ''}
              className="w-full aspect-square rounded-sm object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full aspect-square bg-[--color-bg] flex items-center justify-center">
              <span className="text-[--color-text-faint] text-sm">No image</span>
            </div>
          )}
          {tile.title && (
            <div className="pt-2">
              <p className="text-sm text-[--color-text-primary] truncate">{tile.title}</p>
            </div>
          )}
        </Link>
      ))}
    </div>
  )
}

function RecentTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
      ))}
    </div>
  )
}
