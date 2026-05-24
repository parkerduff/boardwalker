'use client'

/**
 * Board Tiles View
 * 
 * Client component that manages the masonry grid and tile lightbox.
 * Handles tile selection, keyboard navigation, and URL state.
 */

import { useState, useEffect, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { MasonryGrid } from './masonry-grid'
import { TileLightbox } from './tile-lightbox'

interface Tile {
  id: string
  title: string | null
  caption: string | null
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
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  
  // Default basePath to /boards/:id if not provided
  const effectiveBasePath = basePath ?? `/boards/${boardId}`

  // Check for tile param on mount (for direct links/refresh)
  useEffect(() => {
    const tileId = searchParams.get('tile')
    if (tileId) {
      const index = tiles.findIndex(t => t.id === tileId)
      if (index !== -1) {
        setSelectedIndex(index)
      }
    }
  }, [searchParams, tiles])

  const handleTileClick = useCallback((tileId: string) => {
    const index = tiles.findIndex(t => t.id === tileId)
    if (index !== -1) {
      setSelectedIndex(index)
      // Update URL without navigation, preserving other params (like cursor)
      const url = new URL(window.location.href)
      url.searchParams.set('tile', tileId)
      window.history.pushState({}, '', url.pathname + url.search)
    }
  }, [tiles])

  const handleClose = useCallback(() => {
    setSelectedIndex(null)
    // Remove tile param from URL, preserving other params (like cursor)
    const url = new URL(window.location.href)
    url.searchParams.delete('tile')
    const search = url.searchParams.toString()
    window.history.pushState({}, '', url.pathname + (search ? `?${search}` : ''))
  }, [])

  const handleNavigate = useCallback((index: number) => {
    setSelectedIndex(index)
  }, [])

  // Handle browser back/forward
  useEffect(() => {
    const handlePopState = () => {
      const url = new URL(window.location.href)
      const tileId = url.searchParams.get('tile')
      if (tileId) {
        const index = tiles.findIndex(t => t.id === tileId)
        setSelectedIndex(index !== -1 ? index : null)
      } else {
        setSelectedIndex(null)
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [tiles])

  if (tiles.length === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-sm text-[--color-text-muted]">
          This board has no tiles yet.{isOwner && ' Click "Add" to get started.'}
        </p>
      </div>
    )
  }

  return (
    <>
      <MasonryGrid
        tiles={tiles}
        boardId={boardId}
        isOwner={isOwner}
        onTileClick={handleTileClick}
        basePath={effectiveBasePath}
      />

      {selectedIndex !== null && (
        <TileLightbox
          tiles={tiles}
          currentIndex={selectedIndex}
          boardId={boardId}
          isOwner={isOwner}
          onClose={handleClose}
          onNavigate={handleNavigate}
          basePath={effectiveBasePath}
        />
      )}
    </>
  )
}
