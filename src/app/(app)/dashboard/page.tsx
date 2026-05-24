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
import { AddMenu } from '@/components/add-menu'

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
          <h2 className="text-base font-medium text-[--color-text-primary]">Recent Tiles</h2>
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
      owner_id: userId,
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
        orderBy: { created_at: 'asc' },
        take: 4,
        include: {
          tile: true,
        },
      },
    },
  })

  // Resolve preview URLs - fully parallel
  const boardsWithPreviews = await Promise.all(
    boards.map(async (board) => {
      const urlsResults = await Promise.all(
        board.board_tiles.slice(0, 4).map((bt) => getTileSignedUrls(bt.tile))
      )
      const previewUrls = urlsResults
        .map((urls) => urls?.thumbnail)
        .filter((u): u is string => Boolean(u))

      return {
        id: board.id,
        name: board.name,
        description: board.description,
        visibility: board.visibility,
        _count: board._count,
        previewUrls,
        created_at: board.created_at.toISOString(),
        updated_at: board.updated_at.toISOString(),
      }
    })
  )

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Your Boards</h2>
        <AddMenu boards={boardsWithPreviews.map((b) => ({ id: b.id, name: b.name }))} />
      </div>
      <BoardsGrid boards={boardsWithPreviews} />
    </>
  )
}

function BoardsSectionSkeleton() {
  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Your Boards</h2>
        <div className="h-9 w-20 rounded-md bg-gray-100 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-lg bg-white border border-gray-200 p-4 space-y-2">
            <div className="h-5 bg-gray-200 rounded w-3/4" />
            <div className="grid grid-cols-2 gap-1">
              {Array.from({ length: 4 }).map((_, j) => (
                <div key={j} className="aspect-square bg-gray-100 rounded" />
              ))}
            </div>
            <div className="h-3 bg-gray-100 rounded w-12" />
          </div>
        ))}
      </div>
    </>
  )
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
          className="group rounded-lg border border-[--color-border] bg-[--color-bg-card] overflow-hidden hover:border-[--color-border-hover] hover:shadow-[--shadow-hover] transition-all"
          data-testid={`tile-card-${tile.id}`}
        >
          {tile.thumbnailUrl ? (
            <img
              src={tile.thumbnailUrl}
              alt={tile.title || ''}
              className="w-full aspect-square object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full aspect-square bg-[--color-bg] flex items-center justify-center">
              <span className="text-[--color-text-faint] text-sm">No image</span>
            </div>
          )}
          {tile.title && (
            <div className="p-3">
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
