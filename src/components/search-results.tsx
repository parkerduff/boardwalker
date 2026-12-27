'use client'

/**
 * Search Results Client Component
 *
 * Renders grouped boards + tiles with "Load more" pagination per group.
 * Uses /api/search/* endpoints for additional pages.
 */

import { useState } from 'react'
import { SearchPhotos } from './search-photos'
import Link from 'next/link'
import type { TileListItemDto, BoardListItemDto } from '@/lib/dto/types'

interface Props {
  query: string
  initialBoards: BoardListItemDto[]
  initialBoardsNextOffset: number | null
  initialTiles: SearchTile[]
  initialTilesNextOffset: number | null
}

type SearchTile = Pick<TileListItemDto, 'id' | 'title'> & {
  image: { thumbnail_url: string } | null
}

function useSearchGroup<T>(group: 'boards' | 'tiles', query: string, initial: T[], offset: number | null) {
  const [items, setItems] = useState(initial)
  const [next, setNext] = useState(offset)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  async function loadMore() {
    if (next == null || loading) return
    setLoading(true)
    setFailed(false)
    try {
      const response = await fetch(
        `/api/search/${group}?q=${encodeURIComponent(query)}&pageSize=20&offset=${next}`
      )
      if (!response.ok) throw new Error()
      const page = await response.json()
      if (!Array.isArray(page.data)) throw new Error()
      setItems(previous => [...previous, ...page.data])
      setNext(page.next_offset ?? null)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const pagination = next != null && (
    <div className="mt-4 text-center">
      {failed && <p role="alert" className="mb-2 text-sm text-red-700">Could not load more {group}.</p>}
      <button onClick={loadMore} disabled={loading} className="action action-secondary"
        data-testid={`load-more-${group}`}>
        {loading ? 'Loading…' : failed ? `Retry loading ${group}` : `Load more ${group}`}
      </button>
    </div>
  )
  return { items, next, pagination }
}

export function SearchResults({
  query,
  initialBoards,
  initialBoardsNextOffset,
  initialTiles,
  initialTilesNextOffset,
}: Props) {
  const boards = useSearchGroup('boards', query, initialBoards, initialBoardsNextOffset)
  const tiles = useSearchGroup('tiles', query, initialTiles, initialTilesNextOffset)

  if (boards.items.length === 0 && tiles.items.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm text-gray-500">
          Try different keywords or check your spelling.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-10">
      {/* Boards section */}
      {boards.items.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
            Boards{' '}
            <span className="text-stone-600 font-normal normal-case">({boards.items.length}{boards.next ? '+' : ''})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {boards.items.map((board) => (
              <Link
                key={board.id}
                href={`/boards/${board.id}`}
                className="content-card min-w-0 hover:border-stone-400"
                data-testid={`search-result-board-${board.id}`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="text-sm font-medium text-gray-900 truncate flex-1">
                    {board.name}
                  </h3>
                  {board.visibility === 'public' && (
                    <span className="text-[10px] text-stone-600 px-1.5 py-0.5 rounded bg-gray-100 shrink-0">
                      public
                    </span>
                  )}
                </div>
                {board.description && (
                  <p className="text-xs text-gray-500 line-clamp-2 mb-2">{board.description}</p>
                )}
                <p className="text-xs text-stone-600">
                  {board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}
                </p>
              </Link>
            ))}
          </div>
          {boards.pagination}
        </section>
      )}

      {/* Tiles section */}
      {tiles.items.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
            Tiles{' '}
            <span className="text-stone-600 font-normal normal-case">({tiles.items.length}{tiles.next ? '+' : ''})</span>
          </h2>
          <SearchPhotos photos={tiles.items.map(tile => ({
            id: tile.id,
            title: tile.title,
            thumbnail: tile.image?.thumbnail_url,
          }))} />
          {tiles.pagination}
        </section>
      )}
    </div>
  )
}
