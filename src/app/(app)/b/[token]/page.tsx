import { GallerySkeleton as GalleryPlaceholder } from '@/components/gallery-skeleton'
/**
 * Shared Board View Page
 *
 * Displays a board via share token (link_shared visibility).
 * No authentication required - token provides access.
 */

import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { BoardHeader, BoardPagination } from '@/components/board-header'
import type { Metadata } from 'next'
import { getBoardByShareToken } from '@/lib/services/sharing-service'
import { getBoardDetail, BoardServiceError, type BoardTileModel } from '@/lib/services/board-service'
import { getTileSignedUrls } from '@/lib/services/tile-service'
import { BoardTilesView } from '@/components/board-tiles-view'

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

  const ratios = board.board_tiles.flatMap(({ tile }) => {
    const asset = tile.cover_media?.asset
    return asset ? [asset.height / asset.width] : []
  })
  const GallerySkeleton = () => <GalleryPlaceholder ratios={ratios} />

  return (
    <>
      <BoardHeader board={board} visibility="link_shared" owner={board.owner.username || 'unknown'} />

      {/* Tiles stream in via Suspense */}
      <Suspense fallback={<GallerySkeleton />}>
        <SharedBoardTilesAsync boardTiles={board.board_tiles} boardId={board.id} basePath={`/b/${token}`} />
      </Suspense>

      <BoardPagination path={`/b/${token}`} cursor={cursor} nextCursor={board.nextCursor} />
    </>
  )
}
