/**
 * Search Results Page
 *
 * Full-page search results with grouped boards + tiles.
 * Initial 20 of each fetched server-side; client loads more via API.
 */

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

  // Empty state: no query
  if (!query) {
    return (
      <div className="max-w-4xl max-md:sr-only">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">Search</h1>
        <p className="text-sm text-gray-500">
          Use the search bar above to find boards and tiles.
        </p>
      </div>
    )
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
