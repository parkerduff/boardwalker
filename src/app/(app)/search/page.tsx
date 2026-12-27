/**
 * Search Results Page
 *
 * Full-page search results with grouped boards + tiles.
 * Initial 20 of each fetched server-side; client loads more via API.
 */

import Link from 'next/link'
import { db } from '@/lib/db/client'
import { isPersonal } from '@/lib/personal'
import { getTileSignedUrls } from '@/lib/services/tile-service'
import type { Metadata } from 'next'
import { getOptionalSessionUser } from '@/lib/auth'
import { searchBoards, searchTiles, MIN_SEARCH_WORD_LENGTH } from '@/lib/services/search-service'
import { SearchResults } from '@/components/search-results'

export const dynamic = 'force-dynamic'

interface PageProps {
  searchParams: Promise<{ q?: string }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { q } = await searchParams
  return {
    title: q ? `Results for "${q}" | Boardwalker` : 'Search | Boardwalker',
  }
}

const PAGE_SIZE = 20

export default async function SearchPage({ searchParams }: PageProps) {
  const { q } = await searchParams
  const query = (q ?? '').trim()

  if (!query) {
    const user = await getOptionalSessionUser()
    return user ? <SearchStart userId={user.id} /> : <h1 className="sr-only">Search</h1>
  }

  // Too-short query: avoid hitting the API
  if (query.length < MIN_SEARCH_WORD_LENGTH) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">Search</h1>
        <p className="text-sm text-gray-500">
          Type at least {MIN_SEARCH_WORD_LENGTH} characters to search.
        </p>
      </div>
    )
  }

  // Resolve user (optional - public results still shown when anonymous)
  const user = await getOptionalSessionUser()

  // Fetch initial page in parallel
  const [boardsResult, tilesResult] = await Promise.all([
    searchBoards({ query, userId: user?.id, pageSize: PAGE_SIZE, offset: 0 }),
    searchTiles({ query, userId: user?.id, pageSize: PAGE_SIZE, offset: 0 }),
  ])

  return (
    <div className="max-w-4xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">
          Results for <span className="text-teal-600">&ldquo;{query}&rdquo;</span>
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {boardsResult.boards.length === 0 && tilesResult.tiles.length === 0
            ? 'No results found.'
            : `Found ${boardsResult.boards.length}${boardsResult.next_offset ? '+' : ''} board${
                boardsResult.boards.length === 1 ? '' : 's'
              } and ${tilesResult.tiles.length}${
                tilesResult.next_offset ? '+' : ''
              } tile${tilesResult.tiles.length === 1 ? '' : 's'}.`}
        </p>
      </header>

      <SearchResults
        key={query}
        query={query}
        initialBoards={boardsResult.boards}
        initialBoardsNextOffset={boardsResult.next_offset}
        initialTiles={tilesResult.tiles.map(({ id, title, image }) => ({
          id,
          title,
          image: image ? { thumbnail_url: image.thumbnail_url } : null,
        }))}
        initialTilesNextOffset={tilesResult.next_offset}
      />
    </div>
  )
}

async function SearchStart({ userId }: { userId: string }) {
  const [boards, tiles] = await Promise.all([
    db.board.findMany({
      where: {
        deleted_at: null,
        OR: [
          { owner_id: userId },
          ...(!isPersonal ? [{ visibility: 'private', board_viewers: { some: { user_id: userId } } }] : []),
        ],
      },
      orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
      take: 8,
      select: { id: true, name: true },
    }),
    db.tile.findMany({
      where: { owner_id: userId, deleted_at: null },
      orderBy: { created_at: 'desc' },
      take: 18,
      select: {
        id: true,
        title: true,
        cover_media: {
          select: {
            asset: {
              select: { id: true, signed_urls: true, signed_urls_expire_at: true, image_sizes: true },
            },
          },
        },
      },
    }),
  ])
  const photos = await Promise.all(tiles.map(async tile => ({
    id: tile.id,
    title: tile.title,
    thumbnail: (await getTileSignedUrls(tile))?.thumbnail,
  })))

  return (
    <>
      <h1 className="sr-only">Search</h1>
      {boards.length > 0 && (
        <nav aria-label="Recent boards" className="flex gap-2 overflow-x-auto pb-4">
          {boards.map(board => (
            <Link key={board.id} href={`/boards/${board.id}`}
              className="shrink-0 max-w-56 truncate rounded-full bg-stone-100 px-4 py-3 text-sm font-medium">
              {board.name}
            </Link>
          ))}
        </nav>
      )}
      <div className="grid grid-cols-3 md:grid-cols-5 gap-0.5 max-md:-mx-4">
        {photos.map((photo, index) => photo.thumbnail && (
          <Link key={photo.id} href={`/tiles/${photo.id}`}>
            <img src={photo.thumbnail} alt={photo.title || 'View photo'} loading={index < 6 ? 'eager' : 'lazy'}
              className="aspect-square w-full object-cover" />
          </Link>
        ))}
      </div>
      {!boards.length && !photos.length && (
        <p className="text-sm text-stone-500">Your recent boards and photos will appear here.</p>
      )}
    </>
  )
}
