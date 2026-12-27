/**
 * Search Results Page
 *
 * Full-page search results with grouped boards + tiles.
 * Initial 20 of each fetched server-side; client loads more via API.
 */

import Link from '@/components/pending-link'
import { SearchPhotos } from '@/components/search-photos'
import { db } from '@/lib/db/client'
import { isPersonal } from '@/lib/personal'
import { signAssets } from '@/lib/services/signed-urls'
import type { Metadata } from 'next'
import { getOptionalSessionUser } from '@/lib/auth'
import { searchBoards, searchTiles, MIN_SEARCH_WORD_LENGTH } from '@/lib/services/search-service'
import { Suspense } from 'react'
import { GallerySkeleton } from '@/components/gallery-skeleton'
import { BoardResults, TileResults } from '@/components/search-results'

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
        <h1 className="[overflow-wrap:anywhere] text-lg md:text-2xl font-semibold text-gray-900 mb-2">Search</h1>
        <p className="text-sm text-gray-500">
          Type at least {MIN_SEARCH_WORD_LENGTH} characters to search.
        </p>
      </div>
    )
  }

  // Resolve user (optional - public results still shown when anonymous)
  const user = await getOptionalSessionUser()

  const options = { query, userId: user?.id, pageSize: PAGE_SIZE, offset: 0 }
  const boards = searchBoards(options).catch(() => null)
  const tiles = searchTiles(options).catch(() => null)

  return (
    <div className="max-w-4xl" key={query}>
      <header className="mb-6">
        <h1 className="[overflow-wrap:anywhere] text-lg md:text-2xl font-semibold text-gray-900">
          Results for <span className="text-teal-600">&ldquo;{query}&rdquo;</span>
        </h1>
        <p role="status" className="mt-1 text-sm text-gray-500">
          <Suspense fallback="Searching…">
            <Summary boards={boards} tiles={tiles} />
          </Suspense>
        </p>
      </header>

      {/* Start both reads together. Never insert late board rows above visible photos. */}
      <Suspense fallback={<GallerySkeleton search />}>
        <div className="space-y-10">
          <BoardGroup query={query} results={boards} />
          <Suspense fallback={<GallerySkeleton search />}>
            <TileGroup query={query} results={tiles} />
          </Suspense>
        </div>
      </Suspense>
    </div>
  )
}

type Boards = Promise<Awaited<ReturnType<typeof searchBoards>> | null>
type Tiles = Promise<Awaited<ReturnType<typeof searchTiles>> | null>

async function Summary({ boards, tiles }: { boards: Boards; tiles: Tiles }) {
  const [b, t] = await Promise.all([boards, tiles])
  if (!b || !t) return 'Board and tile results'
  if (!b.boards.length && !t.tiles.length && t.next_offset == null) {
    return 'No results found. Try different keywords or check your spelling.'
  }
  return `Found ${b.boards.length}${b.next_offset ? '+' : ''} board${b.boards.length === 1 ? '' : 's'} and ${t.tiles.length}${t.next_offset ? '+' : ''} tile${t.tiles.length === 1 ? '' : 's'}.`
}

async function BoardGroup({ query, results }: { query: string; results: Boards }) {
  const page = await results
  if (!page) return <BoardResults query={query} initial={[]} cursor="" />
  const { boards, next_cursor } = page
  return <BoardResults query={query} initial={boards} cursor={next_cursor ?? null} />
}

async function TileGroup({ query, results }: { query: string; results: Tiles }) {
  const page = await results
  if (!page) return <TileResults query={query} initial={[]} cursor="" />
  const { tiles, next_cursor } = page
  return <TileResults query={query} cursor={next_cursor ?? null} initial={tiles.map(({ id, title, image }) => ({
    id, title, image: image ? { thumbnail_url: image.thumbnail_url } : null,
  }))} />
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
  const urls = await signAssets(tiles.flatMap(tile => tile.cover_media ? [tile.cover_media.asset] : []))
  const photos = tiles.map(tile => ({
    id: tile.id,
    title: tile.title,
    thumbnail: tile.cover_media ? urls.get(tile.cover_media.asset.id)?.thumbnail : undefined,
  }))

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
      <SearchPhotos photos={photos.filter(photo => photo.thumbnail)} />
      {!boards.length && !photos.length && (
        <p className="text-sm text-stone-500">Your recent boards and photos will appear here.</p>
      )}
    </>
  )
}
