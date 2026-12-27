'use client'

/**
 * Search Results Client Component
 *
 * Renders grouped boards + tiles with "Load more" pagination per group.
 * Uses /api/search/* endpoints for additional pages.
 */

import { useState, useCallback } from 'react'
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

export function SearchResults({
  query,
  initialBoards,
  initialBoardsNextOffset,
  initialTiles,
  initialTilesNextOffset,
}: Props) {
  const [boards, setBoards] = useState<BoardListItemDto[]>(initialBoards)
  const [boardsNextOffset, setBoardsNextOffset] = useState<number | null>(initialBoardsNextOffset)
  const [boardsLoading, setBoardsLoading] = useState(false)

  const [tiles, setTiles] = useState<SearchTile[]>(initialTiles)
  const [tilesNextOffset, setTilesNextOffset] = useState<number | null>(initialTilesNextOffset)
  const [tilesLoading, setTilesLoading] = useState(false)

  const loadMoreBoards = useCallback(async () => {
    if (boardsNextOffset == null || boardsLoading) return
    setBoardsLoading(true)
    try {
      const res = await fetch(
        `/api/search/boards?q=${encodeURIComponent(query)}&pageSize=20&offset=${boardsNextOffset}`
      )
      if (res.ok) {
        const data = await res.json()
        setBoards((prev) => [...prev, ...(data.data ?? [])])
        setBoardsNextOffset(data.next_offset ?? null)
      }
    } finally {
      setBoardsLoading(false)
    }
  }, [boardsNextOffset, boardsLoading, query])

  const loadMoreTiles = useCallback(async () => {
    if (tilesNextOffset == null || tilesLoading) return
    setTilesLoading(true)
    try {
      const res = await fetch(
        `/api/search/tiles?q=${encodeURIComponent(query)}&pageSize=20&offset=${tilesNextOffset}`
      )
      if (res.ok) {
        const data = await res.json()
        setTiles((prev) => [...prev, ...(data.data ?? [])])
        setTilesNextOffset(data.next_offset ?? null)
      }
    } finally {
      setTilesLoading(false)
    }
  }, [tilesNextOffset, tilesLoading, query])

  if (boards.length === 0 && tiles.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow p-8 text-center">
        <p className="text-sm text-gray-500">
          Try different keywords or check your spelling.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-10">
      {/* Boards section */}
      {boards.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
            Boards{' '}
            <span className="text-gray-400 font-normal normal-case">({boards.length}{boardsNextOffset ? '+' : ''})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {boards.map((board) => (
              <Link
                key={board.id}
                href={`/boards/${board.id}`}
                className="bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow"
                data-testid={`search-result-board-${board.id}`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="text-sm font-medium text-gray-900 truncate flex-1">
                    {board.name}
                  </h3>
                  {board.visibility === 'public' && (
                    <span className="text-[10px] text-gray-400 px-1.5 py-0.5 rounded bg-gray-100 shrink-0">
                      public
                    </span>
                  )}
                </div>
                {board.description && (
                  <p className="text-xs text-gray-500 line-clamp-2 mb-2">{board.description}</p>
                )}
                <p className="text-xs text-gray-400">
                  {board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}
                </p>
              </Link>
            ))}
          </div>
          {boardsNextOffset != null && (
            <div className="mt-4 flex justify-center">
              <button
                onClick={loadMoreBoards}
                disabled={boardsLoading}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:border-gray-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                data-testid="load-more-boards"
              >
                {boardsLoading ? 'Loading...' : 'Load more boards'}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tiles section */}
      {tiles.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
            Tiles{' '}
            <span className="text-gray-400 font-normal normal-case">({tiles.length}{tilesNextOffset ? '+' : ''})</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {tiles.map((tile, index) => (
              <Link
                key={tile.id}
                href={`/tiles/${tile.id}`}
                className="block group"
                data-testid={`search-result-tile-${tile.id}`}
              >
                <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden">
                  {tile.image?.thumbnail_url ? (
                    <img
                      src={tile.image.thumbnail_url}
                      loading={index < 4 ? 'eager' : 'lazy'}
                      alt={tile.title || ''}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : null}
                </div>
                {tile.title && (
                  <p className="mt-2 text-xs text-gray-700 truncate">{tile.title}</p>
                )}
              </Link>
            ))}
          </div>
          {tilesNextOffset != null && (
            <div className="mt-4 flex justify-center">
              <button
                onClick={loadMoreTiles}
                disabled={tilesLoading}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:border-gray-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                data-testid="load-more-tiles"
              >
                {tilesLoading ? 'Loading...' : 'Load more tiles'}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
