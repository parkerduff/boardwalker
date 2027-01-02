import { GallerySkeleton as GalleryPlaceholder } from '@/components/gallery-skeleton'
/**
 * Shared Board View Page
 *
 * Displays a board via share token (link_shared visibility).
 * No authentication required - token provides access.
 */

import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { personName } from '@/lib/person-name'
import { BoardHeader, BoardPagination } from '@/components/board-header'
import type { Metadata } from 'next'
import { getBoardByShareToken } from '@/lib/services/sharing-service'
import { getBoardDetail, BoardServiceError, type BoardTileModel } from '@/lib/services/board-service'
import { boardEntry } from '@/lib/services/board-entry'
import { galleryTiles } from '@/lib/services/gallery-tiles'
import { BoardPhotoEntry } from '@/components/board-photo-entry'
import { BoardTilesView } from '@/components/board-tiles-view'

// Async tiles - streams in via Suspense
async function SharedBoardTilesAsync({
  boardTiles,
  selected,
  photo,
  boardId,
  basePath,
}: {
  boardTiles: BoardTileModel[]
  selected?: string
  photo?: string
  boardId: string
  basePath: string
}) {
  const { tiles } = await galleryTiles(boardTiles.map(bt => bt.tile), false, selected)

  const entry = await boardEntry(boardTiles, selected, photo)
  return (
    <BoardPhotoEntry entry={entry} path={basePath}>
      <BoardTilesView tiles={tiles} boardId={boardId} isOwner={false} basePath={basePath} />
    </BoardPhotoEntry>
  )
}

interface PageProps {
  params: Promise<{ token: string }>
  searchParams: Promise<{ cursor?: string; tile?: string; photo?: string }>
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
    description: board.description || `A shared board by ${personName(board.owner) ?? '@unknown'}`,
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
  const { cursor, tile, photo } = await searchParams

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
  if (!board || board.deleted_at || board.visibility !== 'link_shared') {
    notFound()
  }

  const ratios = board.board_tiles.flatMap(({ tile }) => {
    const asset = tile.cover_media?.asset
    return asset ? [asset.height / asset.width] : []
  })
  const GallerySkeleton = () => <GalleryPlaceholder ratios={ratios} />

  return (
    <>
      <BoardHeader board={board} visibility="link_shared" owner={personName(board.owner) ?? '@unknown'} />

      {/* Tiles stream in via Suspense */}
      <Suspense fallback={<GallerySkeleton />}>
        <SharedBoardTilesAsync selected={tile} photo={photo} boardTiles={board.board_tiles} boardId={board.id} basePath={`/b/${token}`} />
      </Suspense>

      <BoardPagination path={`/b/${token}`} cursor={cursor} nextCursor={board.nextCursor} />
    </>
  )
}
