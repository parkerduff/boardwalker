import { GallerySkeleton } from '@/components/gallery-skeleton'
import { isPersonal } from '@/lib/personal'
/**
 * Board View Page
 *
 * Displays a board with its tiles in a masonry grid layout.
 * Public boards are accessible to anonymous users.
 * Private boards require owner or viewer access.
 */

import { Suspense, cache } from 'react'
import { notFound } from 'next/navigation'
import { BoardHeader, BoardPagination } from '@/components/board-header'
import type { Metadata } from 'next'
import { getOptionalSessionUser, NotFoundError, requireBoardAccess } from '@/lib/auth'
import { getTileSignedUrls } from '@/lib/services/tile-service'
import { getBoardDetail, BoardServiceError } from '@/lib/services/board-service'
import { CreateTileButton } from '@/components/create-tile-button'
import { BoardTilesView } from '@/components/board-tiles-view'
import { BoardMenu } from '@/components/board-menu'
import type { BoardTileModel } from '@/lib/services/board-service'

const PAGE_SIZE = 50

/**
 * Shared, request-deduped board fetch.
 * Wrapped to take primitive args so React `cache()` can key correctly.
 * Metadata and content share the same data and access decision for this request.
 */
const getBoardForPage = cache(async (id: string, cursor: string | undefined) => {
  const board = await getBoardDetail(id, { cursor, pageSize: PAGE_SIZE })
  if (!board || board.deleted_at) throw new NotFoundError()
  // Owner controls for public boards resolve separately inside Suspense.
  if (!isPersonal && board.visibility === 'public') return { ...board, isOwner: undefined }

  const user = await getOptionalSessionUser()
  await requireBoardAccess(id, { userId: user?.id, preFetchedBoard: board })
  return { ...board, isOwner: user?.id === board.owner_id }
})

// Async owner controls - streams in via Suspense (only used for public boards)
async function PublicBoardOwnerControlsAsync({
  boardId,
  ownerId,
  boardName,
  boardDescription,
}: {
  boardId: string
  ownerId: string
  boardName: string
  boardDescription: string | null
}) {
  const user = await getOptionalSessionUser().catch(() => null)
  if (user?.id !== ownerId) return null
  
  return (
    <div className="mobile-toolbar flex items-center gap-2 shrink-0">
      <CreateTileButton preselectedBoardId={boardId} />
      <BoardMenu
        boardId={boardId}
        boardName={boardName}
        initialName={boardName}
        initialDescription={boardDescription}
        initialVisibility="public"
      />
    </div>
  )
}

// Async component that fetches signed URLs - streams in via Suspense
async function BoardTilesAsync({
  boardTiles,
  boardName,
  boardId,
  ownerId,
  knownIsOwner,
}: {
  boardName: string
  boardTiles: BoardTileModel[]
  boardId: string
  ownerId: string
  /**
   * When the parent already verified ownership (private/link_shared boards),
   * pass it in. For public boards the parent skips the auth call, so this
   * is undefined and we resolve isOwner ourselves inside Suspense — that
   * way the owner of a public board still gets per-tile edit/delete UI
   * without blocking the initial render for anonymous viewers.
   */
  knownIsOwner?: boolean
}) {
  let isOwner = knownIsOwner === true
  if (knownIsOwner === undefined) {
    const sessionUser = await getOptionalSessionUser().catch(() => null)
    isOwner = sessionUser?.id === ownerId
  }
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
      notes: isOwner ? bt.tile.notes : null,
      thumbnailUrl: signedUrls.thumbnail,
      displayUrl: signedUrls.display || signedUrls.original || signedUrls.thumbnail,
      image_width: coverAsset.width,
      image_height: coverAsset.height,
      mediaCount: bt.tile._count?.media ?? 1,
    }
  })
  const tiles = (await Promise.all(tilesWithUrlsPromises)).filter((t): t is NonNullable<typeof t> => t !== null)
  
  return <BoardTilesView boardName={boardName} tiles={tiles} boardId={boardId} isOwner={isOwner} />
}

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ cursor?: string }>
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id } = await params
  const { cursor } = await searchParams

  let board
  try {
    board = await getBoardForPage(id, cursor)
  } catch {
    return { title: 'Board Not Found' }
  }

  const title = `${board.name} | Boardwalker`
  const ownerUsername = board.owner?.username
  const description = board.description || `A board by @${ownerUsername || 'unknown'}`

  return {
    title,
    description,
    // OG images are handled by /api/og/boards/[id] endpoint for better performance
    openGraph: {
      title: board.name,
      description,
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: board.name,
      description,
    },
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface TileWithUrl {
  id: string
  title: string | null
  caption: string | null
  notes: string | null
  thumbnailUrl: string | null
  displayUrl: string | null
  image_width: number
  image_height: number
}

export default async function BoardViewPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { cursor } = await searchParams

  let board
  try {
    board = await getBoardForPage(id, cursor)
  } catch (error) {
    if (error instanceof NotFoundError ||
        (error instanceof BoardServiceError && error.code === 'INVALID_CURSOR')) {
      notFound()
    }
    throw error
  }

  return (
    <>
      <BoardHeader board={board} visibility={isPersonal ? undefined : board.visibility}>
        {board.isOwner && (
          <div className="mobile-toolbar flex items-center gap-2 shrink-0">
            <CreateTileButton preselectedBoardId={board.id} />
            <BoardMenu
              boardId={board.id}
              boardName={board.name}
              initialName={board.name}
              initialDescription={board.description}
              initialVisibility={board.visibility as 'private' | 'public' | 'link_shared'}
            />
          </div>
        )}
        {!isPersonal && board.visibility === 'public' && (
          <Suspense fallback={<div aria-hidden className="size-11 md:w-32 md:h-9 shrink-0" />}>
            <PublicBoardOwnerControlsAsync
              boardId={board.id}
              ownerId={board.owner_id}
              boardName={board.name}
              boardDescription={board.description}
            />
          </Suspense>
        )}
      </BoardHeader>

      <Suspense key={cursor ?? 'first'} fallback={
        <GallerySkeleton ratios={board.board_tiles.flatMap(({ tile }) => {
          const asset = tile.cover_media?.asset
          return asset ? [asset.height / asset.width] : []
        })} />
      }>
        <BoardTilesAsync
          boardName={board.name}
          boardTiles={board.board_tiles}
          boardId={board.id}
          ownerId={board.owner_id}
          knownIsOwner={board.isOwner}
        />
        <BoardPagination path={`/boards/${board.id}`} cursor={cursor} nextCursor={board.nextCursor} />
      </Suspense>
    </>
  )
}
