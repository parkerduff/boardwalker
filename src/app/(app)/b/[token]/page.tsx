/**
 * Shared Board View Page
 *
 * Displays a board via share token (link_shared visibility).
 * No authentication required - token provides access.
 */

import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getBoardByShareToken } from '@/lib/services/sharing-service'
import { getBoardDetail, BoardServiceError, type BoardTileModel } from '@/lib/services/board-service'
import { getTileSignedUrls } from '@/lib/services/tile-service'
import { BoardTilesView } from '@/components/board-tiles-view'

// Loading skeleton shown while tiles stream in
function TilesLoadingSkeleton() {
  return (
    <div className="grid grid-cols-3 lg:grid-cols-4 gap-1 md:gap-1.5 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
      ))}
    </div>
  )
}

// Async tiles - streams in via Suspense
async function SharedBoardTilesAsync({
  boardTiles,
  boardId,
  basePath,
}: {
  boardTiles: BoardTileModel[]
  boardId: string
  basePath: string
}) {
  const tilesWithUrlsPromises = boardTiles.map(async (bt) => {
    const signedUrls = await getTileSignedUrls(bt.tile)
    if (!signedUrls) return null
    const coverAsset = bt.tile.cover_media?.asset
    if (!coverAsset) return null
    return {
      id: bt.tile.id,
      title: bt.tile.title,
      caption: bt.tile.caption,
      sourceUrl: bt.tile.source_url,
      thumbnailUrl: signedUrls.thumbnail,
      displayUrl: signedUrls.display || signedUrls.original || signedUrls.thumbnail,
      image_width: coverAsset.width,
      image_height: coverAsset.height,
      mediaCount: bt.tile._count?.media ?? 1,
    }
  })
  const tiles = (await Promise.all(tilesWithUrlsPromises)).filter((t): t is NonNullable<typeof t> => t !== null)
  
  return <BoardTilesView tiles={tiles} boardId={boardId} isOwner={false} basePath={basePath} />
}

interface PageProps {
  params: Promise<{ token: string }>
  searchParams: Promise<{ cursor?: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params

  const result = await getBoardByShareToken(token)
  if (!result) {
    return { title: 'Board Not Found' }
  }

  const board = result.board

  return {
    title: `${board.name} | Boardwalker`,
    description: board.description || `A shared board by @${board.owner.username || 'unknown'}`,
    openGraph: {
      title: board.name,
      description: board.description || 'A shared board on Boardwalker',
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: board.name,
      description: board.description || undefined,
    },
  }
}

export default async function SharedBoardPage({ params, searchParams }: PageProps) {
  const { token } = await params
  const { cursor } = await searchParams

  // Validate share token
  const result = await getBoardByShareToken(token)
  if (!result) {
    notFound()
  }

  // Get full board detail with tiles
  let board
  try {
    board = await getBoardDetail(result.board.id, { cursor, pageSize: 50 })
  } catch (error) {
    if (error instanceof BoardServiceError && error.code === 'INVALID_CURSOR') {
      notFound()
    }
    throw error
  }
  if (!board || board.deleted_at) {
    notFound()
  }

  return (
    <>
      {/* Board header - read-only for shared view, renders immediately */}
      <div className="flex items-start justify-between mb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap md:flex-nowrap items-center gap-2 md:gap-3">
            <h1 className="max-md:w-full text-2xl md:text-3xl tracking-tight font-semibold truncate">
              {board.name}
            </h1>
            <span className="text-xs text-stone-600 px-1.5 py-0.5 rounded bg-gray-100 shrink-0">
              Link only
            </span>
            <span className="text-xs text-stone-600 shrink-0">{board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}</span>
          </div>
          {board.description && (
            <p className="mt-1 text-sm text-gray-500">{board.description}</p>
          )}
          <p className="mt-1 text-xs text-stone-600">
            by @{board.owner.username || 'unknown'}
          </p>
        </div>
      </div>

      {/* Tiles stream in via Suspense */}
      <Suspense fallback={<TilesLoadingSkeleton />}>
        <SharedBoardTilesAsync boardTiles={board.board_tiles} boardId={board.id} basePath={`/b/${token}`} />
      </Suspense>

      {/* Pagination */}
      <div className="mt-10 flex justify-center gap-3">
        {cursor && (
          <Link
            href={`/b/${token}`}
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-[--color-text-secondary] bg-[--color-bg-card] border border-[--color-border] rounded-md hover:border-[--color-border-hover] hover:text-[--color-text-primary] transition-colors"
            data-testid="pagination-first-btn"
          >
            ← First
          </Link>
        )}
        {board.nextCursor && (
          <Link
            href={`/b/${token}?cursor=${encodeURIComponent(board.nextCursor)}`}
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-[--color-text-secondary] bg-[--color-bg-card] border border-[--color-border] rounded-md hover:border-[--color-border-hover] hover:text-[--color-text-primary] transition-colors"
            data-testid="pagination-next-btn"
          >
            Next →
          </Link>
        )}
      </div>
    </>
  )
}
