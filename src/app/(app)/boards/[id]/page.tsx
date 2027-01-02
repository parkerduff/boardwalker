import { GallerySkeleton } from '@/components/gallery-skeleton'
import { isPersonal, sharingEnabled } from '@/lib/personal'
import { personName } from '@/lib/person-name'
import { canAddToBoard } from '@/lib/auth/board-access'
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
import { boardEntry } from '@/lib/services/board-entry'
import { galleryTiles } from '@/lib/services/gallery-tiles'
import { getBoardDetail, BoardServiceError } from '@/lib/services/board-service'
import { CreateTileButton } from '@/components/create-tile-button'
import { BoardPhotoEntry } from '@/components/board-photo-entry'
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
  if (!isPersonal && board.visibility === 'public') return { ...board, isOwner: undefined, canAdd: false, viewerId: undefined }

  const user = await getOptionalSessionUser()
  await requireBoardAccess(id, { userId: user?.id, preFetchedBoard: board })
  return {
    ...board,
    isOwner: user?.id === board.owner_id,
    canAdd: !!user && await canAddToBoard(id, user.id),
    viewerId: user?.id ?? null,
  }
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
  if (!user || !await canAddToBoard(boardId, user.id)) return null

  return (
    <div className="mobile-toolbar flex items-center gap-2 shrink-0">
      <CreateTileButton preselectedBoardId={boardId} />
      <BoardMenu
        boardId={boardId}
        boardName={boardName}
        initialName={boardName}
        initialDescription={boardDescription}
        initialVisibility="public"
        canManage={user.id === ownerId}
      />
    </div>
  )
}

// Async component that fetches signed URLs - streams in via Suspense
async function BoardTilesAsync({
  boardTiles,
  selected,
  photo,
  boardName,
  boardId,
  ownerId,
  knownIsOwner,
  viewerId,
}: {
  boardName: string
  boardTiles: BoardTileModel[]
  selected?: string
  photo?: string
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
  viewerId?: string | null
}) {
  const viewer = viewerId !== undefined ? viewerId : getOptionalSessionUser().then(user => user?.id ?? null).catch(() => null)
  const owner = knownIsOwner ?? Promise.resolve(viewer).then(id => id === ownerId)
  const { tiles, isOwner } = await galleryTiles(boardTiles.map(bt => bt.tile), owner, selected, viewer)

  const entry = await boardEntry(boardTiles, selected, photo)
  return (
    <BoardPhotoEntry entry={entry} path={`/boards/${boardId}`}>
      <BoardTilesView boardName={boardName} tiles={tiles} boardId={boardId} isOwner={isOwner} />
    </BoardPhotoEntry>
  )
}

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ cursor?: string; tile?: string; photo?: string }>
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
  const description = board.description || `A board by ${personName(board.owner) ?? '@unknown'}`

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

export default async function BoardViewPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { cursor, tile, photo } = await searchParams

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
      <BoardHeader board={board} visibility={sharingEnabled ? board.visibility : undefined}
        owner={board.isOwner === false ? personName(board.owner) : null}>
        {board.canAdd && (
          <div className="mobile-toolbar flex items-center gap-2 shrink-0">
            <CreateTileButton preselectedBoardId={board.id} />
            <BoardMenu
              boardId={board.id}
              boardName={board.name}
              initialName={board.name}
              initialDescription={board.description}
              initialVisibility={board.visibility as 'private' | 'public' | 'link_shared'}
              canManage={!!board.isOwner}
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
          selected={tile} photo={photo} boardTiles={board.board_tiles}
          boardId={board.id}
          ownerId={board.owner_id}
          knownIsOwner={board.isOwner}
          viewerId={board.viewerId}
        />
        <BoardPagination path={`/boards/${board.id}`} cursor={cursor} nextCursor={board.nextCursor} />
      </Suspense>
    </>
  )
}
