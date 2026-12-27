import { isPersonal } from '@/lib/personal'
/**
 * Tile View Page
 *
 * Displays a single tile with its image, metadata, and source attribution.
 * Public tiles (on public boards) are accessible to anonymous users.
 * Notes are only visible to the tile owner.
 */

import { cache } from 'react'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/lib/db/client'
import { getOptionalSessionUser, NotFoundError, requireTileAccess } from '@/lib/auth'
import { getTileSignedUrls } from '@/lib/services/tile-service'
import { TileDetailClient, TileNotesClient, TileSourceUrlClient } from '@/components/tile-detail-client'
import { DeleteButton } from '@/components/delete-button'
import { AddToBoardButton } from '@/components/add-to-board-button'
import { TileShareToggle } from '@/components/tile-share-toggle'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}

/**
 * Shared, request-deduped tile fetch.
 * generateMetadata + the page both call this — React `cache()` ensures a
 * single DB roundtrip per request even though Next.js runs them concurrently.
 */
const getTileForPage = cache(async (id: string) => {
  return db.tile.findUnique({
    where: { id },
    include: {
      owner: {
        select: { id: true, username: true, email: true },
      },
      cover_media: { include: { asset: true } },
      board_tiles: {
        include: {
          board: {
            select: { id: true, name: true, visibility: true, deleted_at: true },
          },
        },
      },
    },
  })
})

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const tile = await getTileForPage(id)

  if (!tile || tile.deleted_at) {
    return { title: 'Tile Not Found' }
  }

  // Don't leak private tile title/caption to unauthorized viewers via
  // metadata. Run the same access check the page does, and fall back to
  // generic metadata for anyone who can't see the tile.
  const user = await getOptionalSessionUser().catch(() => null)
  try {
    await requireTileAccess(id, user?.id)
  } catch {
    return { title: 'Tile Not Found' }
  }

  const title = tile.title || 'Untitled Tile'
  const description = tile.caption || `By @${tile.owner.username || 'unknown'}`

  return {
    title: `${title} | Boardwalker`,
    description,
  }
}

export default async function TileViewPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { from: fromBoardId } = await searchParams

  // Parallel fetch of user + tile (deduped if metadata already kicked off the tile fetch)
  const [user, tile] = await Promise.all([
    getOptionalSessionUser(),
    getTileForPage(id),
  ])

  if (!tile || tile.deleted_at) {
    notFound()
  }

  // Authorize: throws NotFoundError if no access
  try {
    await requireTileAccess(id, user?.id)
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound()
    }
    throw error
  }

  const isOwner = user?.id === tile.owner_id

  const viewerAccessBoardIds = new Set<string>()
  if (!isOwner && user) {
    const privateBoardIds = tile.board_tiles
      .filter((bt) => !bt.board.deleted_at && bt.board.visibility === 'private')
      .map((bt) => bt.board.id)

    if (privateBoardIds.length > 0) {
      const viewerRecords = await db.boardViewer.findMany({
        where: { user_id: user.id, board_id: { in: privateBoardIds } },
        select: { board_id: true },
      })
      for (const v of viewerRecords) {
        viewerAccessBoardIds.add(v.board_id)
      }
    }
  }

  // Get cached signed URLs
  const signedUrls = await getTileSignedUrls(tile)
  if (!signedUrls) {
    notFound() // Image files missing
  }
  const displayUrl = signedUrls.display || signedUrls.original

  // Get boards this tile is on (visible to the viewer)
  // Includes: all boards if owner, public boards, and private boards with viewer access
  const visibleBoards = tile.board_tiles
    .filter((bt) => {
      if (bt.board.deleted_at) return false
      if (isOwner) return true
      if (bt.board.visibility === 'public') return true
      return viewerAccessBoardIds.has(bt.board.id)
    })
    .map((bt) => bt.board)

  // Check if we came from a specific board (only show if user has access).
  // Gated on `user`: anonymous viewers must never see a containing board's
  // name, even via the `?from=` backlink, so anonymous requests fall back
  // to the default back link regardless of the query param.
  let fromBoard: { id: string; name: string } | null = null
  if (user && fromBoardId) {
    const visible = visibleBoards.find((b) => b.id === fromBoardId)
    if (visible) {
      fromBoard = { id: visible.id, name: visible.name }
    }
  }

  return (
    <>
      {/* Back link */}
      <div className="mb-4">
        {fromBoard ? (
          <Link href={`/boards/${fromBoard.id}`} className="text-sm text-gray-500 hover:text-gray-900">
            ← Back to {fromBoard.name}
          </Link>
        ) : (
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-900">
            ← Dashboard
          </Link>
        )}
      </div>

      <div className="max-w-4xl">
        <div className="bg-white rounded-lg shadow overflow-hidden">
          {/* Image */}
          <div className="relative bg-gray-100">
            <img
              src={displayUrl}
              alt={tile.title || 'Tile image'}
              className="w-full h-auto max-h-[70vh] object-contain"
              width={tile.cover_media?.asset.width ?? undefined}
              height={tile.cover_media?.asset.height ?? undefined}
            />
          </div>

          {/* Metadata */}
          <div className="p-6 space-y-4">
            {/* Title & Caption - Inline Editable */}
            <TileDetailClient
              tileId={tile.id}
              title={tile.title}
              caption={tile.caption}
              notes={isOwner ? tile.notes : null}
              isOwner={isOwner}
            />

            {/* Source URL - Inline Editable for owners */}
            <TileSourceUrlClient
              tileId={tile.id}
              sourceUrl={tile.source_url}
              isOwner={isOwner}
            />

            {/* Notes (owner only) - Inline Editable */}
            <TileNotesClient
              tileId={tile.id}
              notes={isOwner ? tile.notes : null}
              isOwner={isOwner}
            />

            {/* Share toggle (owner only) */}
            {isOwner && !isPersonal && (
              <TileShareToggle
                tileId={tile.id}
                initialVisibility={tile.visibility === 'public' ? 'public' : 'private'}
              />
            )}

            {/* Boards — hidden for anonymous viewers per spec: the
                "Appears on" list must be omitted entirely so no board
                metadata (names, count, existence) leaks. Authenticated
                non-owners still see only boards they can access. */}
            {user && (
              <div className="border-t pt-4 mt-4">
                <h3 className="text-sm font-medium text-gray-500 mb-2">
                  {visibleBoards.length > 0
                    ? `On ${visibleBoards.length === 1 ? 'board' : 'boards'}`
                    : 'On boards'}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {isOwner && (
                    <AddToBoardButton
                      tileId={tile.id}
                      excludeBoardIds={visibleBoards.map(b => b.id)}
                    />
                  )}
                  {visibleBoards.map((board) => (
                    <Link
                      key={board.id}
                      href={`/boards/${board.id}`}
                      className="inline-flex items-center px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-700 hover:bg-gray-200"
                    >
                      {board.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Metadata info */}
            <div className="border-t pt-4 mt-4 text-sm text-gray-500">
              <p>Dimensions: {tile.cover_media?.asset.width ?? '?'} × {tile.cover_media?.asset.height ?? '?'}</p>
              <p>Added: {tile.created_at.toLocaleDateString()}</p>
              {tile.owner.username && (
                <p>Owner: @{tile.owner.username}</p>
              )}
            </div>

            {/* Delete button (owner only) */}
            {isOwner && (
              <div className="border-t pt-4 mt-4">
                <DeleteButton
                  type="tile"
                  id={tile.id}
                  name={tile.title || 'this tile'}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
