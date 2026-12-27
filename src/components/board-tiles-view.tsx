'use client'

/**
 * Board Tiles View
 * 
 * Client component that manages the grid layout and tile lightbox.
 * Handles tile selection, keyboard navigation, and URL state.
 */

import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import { LayoutSwipe } from './layout-swipe'
import { TileMenu } from './tile-menu'
import { TileLightbox } from './tile-lightbox'

const MasonryGrid = dynamic(() => import('./masonry-grid').then((module) => module.MasonryGrid))

interface Tile {
  id: string
  title: string | null
  caption: string | null
  sourceUrl: string | null
  notes?: string | null
  thumbnailUrl: string | null
  displayUrl?: string | null
  image_width: number
  image_height: number
  mediaCount?: number
}

interface BoardTilesViewProps {
  tiles: Tile[]
  boardId: string
  isOwner: boolean
  basePath?: string // e.g. "/boards/abc" or "/b/token123"
}

export function BoardTilesView({ tiles, boardId, isOwner, basePath }: BoardTilesViewProps) {
  const [layout, setLayout] = useState<'grid' | 'masonry'>('grid')
  const effectiveBasePath = basePath ?? `/boards/${boardId}`

  useEffect(() => {
    try {
      if (localStorage.getItem('boardwalker:layout') === 'masonry') setLayout('masonry')
    } catch {
      // Embedded boards may not have access to browser storage.
    }
  }, [])

  function selectLayout(next: typeof layout) {
    setLayout(next)
    try {
      localStorage.setItem('boardwalker:layout', next)
    } catch {
      // Keep the selection for this page when persistence is unavailable.
    }
  }

  const handleTileClick = useCallback((tileId: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set('tile', tileId)
    window.history.pushState({ fromGrid: true }, '', url)
  }, [])

  if (tiles.length === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-sm text-[--color-text-muted]">
          This board has no tiles yet.{isOwner && ' Select "Add" to get started.'}
        </p>
      </div>
    )
  }

  return (
    <>
      <LayoutSwipe
        layout={layout}
        onSelect={selectLayout}
        tabs={select => (
          <div className="flex justify-center md:justify-end max-md:-mx-4 md:mb-4">
            <div role="group" aria-label="Board layout" className="layout-tabs flex max-md:w-full md:gap-1 md:rounded-lg md:bg-stone-200/60 md:p-1">
              {(['grid', 'masonry'] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={layout === mode}
                  onClick={() => select(mode)}
                  className="flex max-md:flex-1 justify-center max-md:h-12 items-center gap-2 md:rounded-md px-3 py-2 md:py-1 text-sm font-medium capitalize text-stone-600 md:aria-pressed:bg-white max-md:aria-pressed:text-black md:aria-pressed:text-teal-800"
                >
                  <svg className="max-md:size-5" width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                    <path d={mode === 'grid'
                      ? 'M0 0h6v6H0zM8 0h6v6H8zM0 8h6v6H0zM8 8h6v6H8z'
                      : 'M0 0h6v8H0zM8 0h6v4H8zM0 10h6v4H0zM8 6h6v8H8z'} />
                  </svg>
                  <span className="max-md:sr-only">{mode}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      >
        {mode => mode === 'grid' ? (
          <ul aria-label="Board tiles" className="grid grid-cols-3 lg:grid-cols-4 max-md:-mx-4 gap-0.5 md:gap-1.5">
            {tiles.map((tile, index) => (
              <li key={tile.id} className="group relative aspect-square min-w-0">
                <button
                  onClick={() => handleTileClick(tile.id)}
                  data-testid={`tile-card-${tile.id}`}
                  data-tile-id={tile.id}
                  aria-label={tile.title || `Tile ${index + 1}`}
                  className="block size-full overflow-hidden md:rounded-sm bg-stone-200"
                >
                  {tile.thumbnailUrl ? (
                    <img
                      src={tile.thumbnailUrl}
                      alt={tile.title || ''}
                      loading={index < 8 ? 'eager' : 'lazy'}
                      fetchPriority={index < 4 ? 'high' : 'auto'}
                      className="size-full object-cover motion-safe:transition-transform duration-200 group-hover:scale-[1.025]"
                    />
                  ) : 'No image'}
                  {(tile.mediaCount ?? 1) > 1 && (
                    <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-xs text-white md:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                      {tile.mediaCount} images
                    </span>
                  )}
                </button>
                {isOwner && (
                  <div className="hidden md:block absolute right-2 top-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                    <TileMenu tileId={tile.id} currentBoardId={boardId} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <MasonryGrid
            tiles={tiles}
            boardId={boardId}
            isOwner={isOwner}
            onTileClick={handleTileClick}
            basePath={effectiveBasePath}
          />
        )}
      </LayoutSwipe>

      <BoardViewer tiles={tiles} boardId={boardId} isOwner={isOwner} basePath={effectiveBasePath} />
    </>
  )
}

// Subscribe only the viewer to URL changes, not all 50 cards and their menus.
function BoardViewer({ tiles, boardId, isOwner, basePath }: BoardTilesViewProps) {
  const selectedTile = useSearchParams().get('tile')
  const selectedIndex = tiles.findIndex((tile) => tile.id === selectedTile)

  const handleClose = useCallback(() => {
    if (window.history.state?.fromGrid) {
      window.history.back()
      return
    }
    // Direct links have no underlying board entry.
    const url = new URL(window.location.href)
    url.searchParams.delete('tile')
    window.history.replaceState({}, '', url)
  }, [])

  const handleNavigate = useCallback((index: number) => {
    const url = new URL(window.location.href)
    url.searchParams.set('tile', tiles[index].id)
    window.history.replaceState({ fromGrid: window.history.state?.fromGrid }, '', url)
  }, [tiles])

  if (selectedIndex < 0) return null
  return (
    <TileLightbox
      tiles={tiles}
      currentIndex={selectedIndex}
      boardId={boardId}
      isOwner={isOwner}
      onClose={handleClose}
      onNavigate={handleNavigate}
      basePath={basePath}
    />
  )
}
