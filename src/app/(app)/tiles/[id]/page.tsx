import { imageFilter, imagePage, imageSort, libraryUrl } from '@/lib/library-filter'
import { sharingEnabled } from '@/lib/personal'
/**
 * Tile View Page
 *
 * Displays a single tile with its image, metadata, and source attribution.
 * Public tiles (on public boards) are accessible to anonymous users.
 * Notes are only visible to the tile owner.
 */

import { cache } from 'react'
import { notFound } from 'next/navigation'
import Link from '@/components/pending-link'
import type { Metadata } from 'next'
import { db } from '@/lib/db/client'
import { personName } from '@/lib/person-name'
import { getOptionalSessionUser, NotFoundError, requireTileAccess } from '@/lib/auth'
import { getTileMediaItems } from '@/lib/dto/tile-serializers'
import { ProductEditor, ProductLink } from '@/components/product-link'
import { TilePhotos } from '@/components/tile-photos'
import { TileDetailClient, TileNotesClient, TileSourceUrlClient } from '@/components/tile-detail-client'
import { DeleteButton } from '@/components/delete-button'
import { AddToBoardButton } from '@/components/add-to-board-button'
import { TileShareToggle } from '@/components/tile-share-toggle'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string; photo?: string; filter?: string; sort?: string; page?: string }>
}

// Metadata and content must use the same request-scoped access decision.
const getTileForPage = cache(async (id: string) => {
  const user = await getOptionalSessionUser()
  const { tile, accessibleBoards } = await requireTileAccess(id, user?.id)
  const isOwner = user?.id === tile.owner_id
  const owner = isOwner
    ? user
    : await db.user.findUnique({ where: { id: tile.owner_id }, select: { username: true, email: true } })

  return { user, tile, isOwner, visibleBoards: accessibleBoards, username: personName(owner) }
})

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const result = await getTileForPage(id).catch(() => null)
  if (!result) return { title: 'Tile Not Found' }

  const { tile, username } = result
  const title = tile.title || 'Untitled Tile'
  const description = tile.caption || `By ${username ?? '@unknown'}`

  return {
    title: `${title} | Boardwalker`,
    description,
  }
}

export default async function TileViewPage({ params, searchParams }: PageProps) {
  const [{ id }, { from: fromBoardId, photo, filter, sort, page }] = await Promise.all([params, searchParams])

  const { user, tile, isOwner, visibleBoards, username } = await getTileForPage(id).catch((error) => {
    if (error instanceof NotFoundError) notFound()
    throw error
  })

  const media = await getTileMediaItems(tile.id)
  if (!media.length) notFound()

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
    <article className="photo-page">
      <header className="mb-3 flex items-center gap-3">
        <Link href={fromBoard ? `/boards/${fromBoard.id}` : libraryUrl(imageFilter(filter), imageSort(sort), imagePage(page))}
          className="flex items-center gap-2 min-w-0 min-h-11 font-medium text-sm">
          <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="truncate">{fromBoard?.name ?? 'Library'}</span>
        </Link>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <TilePhotos media={media} initialId={photo ?? tile.cover_media_id} title={tile.title} />
          <ProductLink url={tile.product_url} />
        </div>
        <section className="min-w-0 space-y-4">
          {/* Title & Caption - Inline Editable */}
          <TileDetailClient
            tileId={tile.id}
            title={tile.title}
            caption={tile.caption}
            notes={isOwner ? tile.notes : null}
            isOwner={isOwner}
          />

          {isOwner && <ProductEditor tileId={tile.id} url={tile.product_url} />}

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
          {isOwner && sharingEnabled && (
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
                    className="inline-flex items-center min-h-11 max-w-full break-all px-4 rounded-full text-sm font-medium bg-stone-100 hover:bg-stone-200"
                  >
                    {board.name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <dl className="border-t pt-4 grid grid-cols-[auto_1fr] gap-2 text-sm text-stone-600">
            <dt>Added</dt>
            <dd className="text-right">{tile.created_at.toLocaleDateString(undefined, { dateStyle: 'medium' })}</dd>
            {username && sharingEnabled && <><dt>Added by</dt><dd className="text-right break-all">{isOwner ? 'You' : username}</dd></>}
          </dl>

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
        </section>
      </div>
    </article>
  )
}
