/**
 * Dashboard Page
 *
 * Two independent sections (boards, recent tiles) stream in via Suspense.
 * Auth gate is the only blocking step before paint; everything else flows
 * in parallel.
 */

import Link from 'next/link'
import { imageFilter, libraryUrl, type ImageFilter } from '@/lib/library-filter'
import { GallerySkeleton } from '@/components/gallery-skeleton'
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

const pageSize = 24

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ filter?: string; page?: string }>
}) {
  let user
  try {
    user = await requireSessionUser()
  } catch {
    redirect('/login')
  }

  const params = await searchParams
  const filter = imageFilter(params.filter)
  const requested = Number(params.page)
  const page = Number.isInteger(requested) && requested > 0 && requested <= 1_000_000 ? requested : 1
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
        <Suspense key={libraryUrl(filter, page)} fallback={<GallerySkeleton />}>
          <RecentTilesAsync userId={user.id} filter={filter} page={page} />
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

async function RecentTilesAsync({ userId, filter, page }: { userId: string; filter: ImageFilter; page: number }) {
  const tiles = await db.tile.findMany({
    where: {
      owner_id: userId,
      deleted_at: null,
      board_tiles: filter === 'unfiled' ? { none: { board: { deleted_at: null } } } : undefined,
      notes: filter === 'notes' ? { not: '' } : undefined,
      source_url: filter === 'source' ? { not: '' } : undefined,
      OR: filter === 'untitled' ? [{ title: null }, { title: '' }] : undefined,
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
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
      tiles.slice(0, pageSize).map(async (tile) => {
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

  return (
    <>
      {tilesWithUrls.length === 0 && (filter !== 'all' || page > 1) ? (
        <div className="py-16 text-center text-sm text-stone-600">
          <p>No matching images</p>
          <Link href="/dashboard" className="inline-block py-4 underline">Show all images</Link>
        </div>
      ) : (
        <BoardTilesView tiles={tilesWithUrls} isOwner basePath="/dashboard" />
      )}
      {(page > 1 || tiles.length > pageSize) && (
        <nav aria-label="Image pages" className="flex justify-center gap-6 text-sm font-medium">
          {page > 1 && <Link className="p-4" href={libraryUrl(filter, page - 1)}>Newer images</Link>}
          {tiles.length > pageSize && <Link className="p-4" href={libraryUrl(filter, page + 1)}>Older images</Link>}
        </nav>
      )}
    </>
  )
}
