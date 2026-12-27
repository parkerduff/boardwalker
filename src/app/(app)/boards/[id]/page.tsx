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
import Link from 'next/link'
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
 * Metadata + page share a single DB roundtrip when cursor matches (most page loads).
 */
const getBoardForPage = cache(async (id: string, cursor: string | undefined) => {
  return getBoardDetail(id, { cursor, pageSize: PAGE_SIZE })
})

// Loading skeleton shown while tiles stream in
function TilesLoadingSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1.5 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
      ))}
    </div>
  )
}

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
    <div className="flex items-center gap-2 shrink-0">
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
  boardId,
  ownerId,
  knownIsOwner,
}: {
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
  
  return <BoardTilesView tiles={tiles} boardId={boardId} isOwner={isOwner} />
}

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ cursor?: string }>
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id } = await params
  const { cursor } = await searchParams

  // Use shared cached fetch — page component uses the same call, so this
  // dedupes to a single DB roundtrip per request.
  let board
  try {
    board = await getBoardForPage(id, cursor)
  } catch {
    return { title: 'Board Not Found' }
  }

  if (!board || board.deleted_at) {
    return { title: 'Board Not Found' }
  }

  // Don't leak private/link_shared board name/description to unauthorized
  // viewers via metadata. Only public boards are safe to describe without
  // an access check; everything else falls through to a generic title.
  if (isPersonal || board.visibility !== 'public') {
    try {
      const user = await getOptionalSessionUser().catch(() => null)
      await requireBoardAccess(id, { userId: user?.id, preFetchedBoard: board })
    } catch {
      return { title: 'Board Not Found' }
    }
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

  // Fetch board first - cheap DB query, lets us check visibility.
  // Uses the same cached fetcher as generateMetadata, so this is one DB hit per request.
  let board
  try {
    board = await getBoardForPage(id, cursor)
  } catch (error) {
    if (error instanceof BoardServiceError && error.code === 'INVALID_CURSOR') {
      notFound()
    }
    throw error
  }

  if (!board || board.deleted_at) {
    notFound()
  }

  // For public boards: skip expensive Supabase auth call entirely (page renders fast)
  // For private/link_shared boards: verify access (owner, viewer, or share token)
  let user: Awaited<ReturnType<typeof getOptionalSessionUser>> = null
  let isOwner = false
  if (isPersonal || board.visibility !== 'public') {
    try {
      user = await getOptionalSessionUser()
      // Pass pre-fetched board to avoid duplicate DB query
      await requireBoardAccess(id, { userId: user?.id, preFetchedBoard: board })
    } catch (error) {
      if (error instanceof NotFoundError) {
        notFound()
      }
      throw error
    }
    isOwner = user?.id === board.owner_id
  }
  // For public boards, owner controls render via Suspense (non-blocking auth)

  return (
    <>
      {/* Inline board header - renders immediately */}
      <div className="flex items-start justify-between mb-6">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h1 className="text-3xl tracking-tight font-semibold truncate">
                  {board.name}
                </h1>
                {!isPersonal && <span className="text-xs text-stone-600 px-1.5 py-0.5 rounded bg-gray-100 shrink-0">
                  {board.visibility === 'link_shared' ? 'Link only' : board.visibility}
                </span>}
                <span className="text-xs text-stone-600 shrink-0">{board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}</span>
              </div>
              {board.description && (
                <p className="mt-1 text-sm text-gray-500">{board.description}</p>
              )}
            </div>
            {isOwner && (
              <div className="flex items-center gap-2 shrink-0">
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
              <Suspense fallback={null}>
                <PublicBoardOwnerControlsAsync
                  boardId={board.id}
                  ownerId={board.owner_id}
                  boardName={board.name}
                  boardDescription={board.description}
                />
              </Suspense>
            )}
          </div>
          
          {/* Tiles stream in via Suspense - header shows immediately */}
          <Suspense fallback={<TilesLoadingSkeleton />}>
            <BoardTilesAsync
              boardTiles={board.board_tiles}
              boardId={board.id}
              ownerId={board.owner_id}
              knownIsOwner={isPersonal || board.visibility !== 'public' ? isOwner : undefined}
            />
          </Suspense>

        {/* Pagination */}
        <div className="mt-10 flex justify-center gap-3">
          {cursor && (
            <Link
              href={`/boards/${board.id}`}
              className="inline-flex items-center px-4 py-2 text-sm font-medium text-[--color-text-secondary] bg-[--color-bg-card] border border-[--color-border] rounded-md hover:border-[--color-border-hover] hover:text-[--color-text-primary] transition-colors"
              data-testid="pagination-first-btn"
            >
              ← First
            </Link>
          )}
          {board.nextCursor && (
            <Link
              href={`/boards/${board.id}?cursor=${encodeURIComponent(board.nextCursor)}`}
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
