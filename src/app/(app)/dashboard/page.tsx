/**
 * Dashboard Page
 *
 * Two independent sections (boards, library images) stream in via Suspense.
 * Auth gate is the only blocking step before paint; everything else flows
 * in parallel.
 */

import Link from '@/components/pending-link'
import { imageFilter, imagePage, imageSort, libraryUrl, type ImageFilter, type ImageSort } from '@/lib/library-filter'
import { Suspense } from 'react'
import { requireSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { BoardTilesView, LibrarySelection } from '@/components/board-tiles-view'
import { db } from '@/lib/db/client'
import { getAssetSignedUrls, getTileSignedUrls } from '@/lib/services/tile-service'
import { listDashboardBoards } from '@/lib/services/board-service'
import { BoardsGrid } from '@/components/boards-grid'
import { BoardsSectionSkeleton, LibrarySkeleton as GallerySkeleton } from './loading'

export const dynamic = 'force-dynamic'

const pageSize = 24

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ filter?: string; sort?: string; page?: string }>
}) {
  let user
  try {
    user = await requireSessionUser()
  } catch {
    redirect('/login')
  }

  const params = await searchParams
  const filter = imageFilter(params.filter)
  const sort = imageSort(params.sort)
  const page = imagePage(params.page)
  return (
    <>
      <section className="mb-0">
        <Suspense fallback={<BoardsSectionSkeleton filtered={filter !== 'all'} />}>
          <BoardsSectionAsync userId={user.id} />
        </Suspense>
      </section>

      <section>
        <div className="sr-only">
          <h2 className="text-xl tracking-tight font-semibold">Library images</h2>
        </div>
        <Suspense key={libraryUrl(filter, sort, page)} fallback={<GallerySkeleton />}>
          <LibraryTilesAsync userId={user.id} filter={filter} sort={sort} page={page} />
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
// Library images section (streams in)
// -----------------------------------------------------------------------------

async function LibraryTilesAsync({ userId, filter, sort, page }: {
  userId: string
  filter: ImageFilter
  sort: ImageSort
  page: number }) {
  const where = {
    owner_id: userId,
    deleted_at: null,
    board_tiles: filter === 'unfiled' ? { none: { board: { deleted_at: null } } } : undefined,
    notes: filter === 'notes' ? { not: '' } : undefined,
    source_url: filter === 'source' ? { not: '' } : undefined,
    OR: filter === 'untitled' ? [{ title: null }, { title: '' }] : undefined,
  }
  const tiles = await db.tile.findMany({
    where,
    orderBy: [
      ({
        newest: { created_at: 'desc' },
        oldest: { created_at: 'asc' },
        edited: { updated_at: 'desc' },
        title: { title: { sort: 'asc', nulls: 'last' } },
      } as const)[sort],
      { id: sort === 'oldest' ? 'asc' : 'desc' },
    ],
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

  if (page > 1 && !tiles.length) {
    const count = await db.tile.count({ where })
    redirect(libraryUrl(filter, sort, Math.max(1, Math.ceil(count / pageSize))))
  }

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
      <LibrarySelection ids={tilesWithUrls.map(tile => tile.id)} />
      {tilesWithUrls.length === 0 && (filter !== 'all' || page > 1) ? (
        <div className="py-16 text-center text-sm text-stone-600">
          <p>No matching images</p>
          <Link href={libraryUrl('all', sort)} className="inline-block py-4 underline">Show all images</Link>
        </div>
      ) : (
        <BoardTilesView tiles={tilesWithUrls} isOwner basePath={libraryUrl(filter, sort, page)} />
      )}
      {(page > 1 || tiles.length > pageSize) && (
        <nav aria-label="Image pages" className="flex justify-center gap-6 text-sm font-medium">
          {page > 1 && <Link className="p-4" href={libraryUrl(filter, sort, page - 1)}>Previous page</Link>}
          {tiles.length > pageSize && <Link className="p-4" href={libraryUrl(filter, sort, page + 1)}>Next page</Link>}
        </nav>
      )}
    </>
  )
}
