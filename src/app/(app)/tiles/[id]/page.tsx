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

// Metadata and content must use the same request-scoped access decision.
const getTileForPage = cache(async (id: string) => {
  const user = await getOptionalSessionUser()
  const { tile, accessibleBoards } = await requireTileAccess(id, user?.id)
  const isOwner = user?.id === tile.owner_id
  const owner = isOwner
    ? user
    : await db.user.findUnique({ where: { id: tile.owner_id }, select: { username: true } })

  return { user, tile, isOwner, visibleBoards: accessibleBoards, username: owner?.username }
})

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const result = await getTileForPage(id).catch(() => null)
  if (!result) return { title: 'Tile Not Found' }

  const { tile, username } = result
  const title = tile.title || 'Untitled Tile'
  const description = tile.caption || `By @${username || 'unknown'}`

  return {
    title: `${title} | Boardwalker`,
    description,
  }
}

export default async function TileViewPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { from: fromBoardId } = await searchParams

  const { user, tile, isOwner, visibleBoards, username } = await getTileForPage(id).catch((error) => {
    if (error instanceof NotFoundError) notFound()
    throw error
  })

  // Get cached signed URLs
  const signedUrls = await getTileSignedUrls(tile)
  if (!signedUrls) {
    notFound() // Image files missing
  }
  const displayUrl = signedUrls.display || signedUrls.original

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
              {username && (
                <p>Owner: @{username}</p>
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
