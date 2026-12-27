'use client'

/**
 * Tile Lightbox Component
 * 
 * Pinterest-style overlay for viewing tiles without leaving the board.
 * Supports keyboard navigation (left/right arrows, Escape to close).
 */

import { useEffect, useCallback, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { TileMenu } from './tile-menu'
import { TileViewerMenu } from './tile-viewer-menu'
import { InlineEditable } from './inline-editable'

interface MediaItem {
  id: string
  position: number
  thumbnailUrl: string
  displayUrl: string | null
  originalUrl: string
  width: number
  height: number
  animated: boolean
}

interface Tile {
  id: string
  title: string | null
  caption: string | null
  notes?: string | null
  thumbnailUrl: string | null
  displayUrl?: string | null
  image_width: number
  image_height: number
  /**
   * Total media on the tile (>= 1). When > 1, the lightbox fetches the
   * detail DTO on open and renders an intra-tile carousel.
   */
  mediaCount?: number
}

interface TileLightboxProps {
  tiles: Tile[]
  currentIndex: number
  boardId: string
  isOwner: boolean
  onClose: () => void
  onNavigate: (index: number) => void
  basePath?: string
}

function LightboxImage({ src, alt }: { src: string; alt: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')

  // Cached images can finish before React attaches the load handler.
  const checkImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) {
      setStatus(image.naturalWidth > 0 ? 'loaded' : 'error')
    }
  }, [])

  if (status === 'error') {
    return <span className="text-sm text-white">Image unavailable</span>
  }

  return (
    <>
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent" />
        </div>
      )}
      <img
        ref={checkImage}
        src={src}
        alt={alt}
        className={`max-w-full max-h-[70vh] md:max-h-[80vh] object-contain transition-opacity ${status === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
      />
    </>
  )
}

export function TileLightbox({
  tiles,
  currentIndex,
  boardId,
  isOwner,
  onClose,
  onNavigate,
  basePath,
}: TileLightboxProps) {
  const effectiveBasePath = basePath ?? `/boards/${boardId}`
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const router = useRouter()
  const tile = tiles[currentIndex]

  // Carousel state for multi-media tiles. Lazy-loaded when the lightbox
  // is opened on a tile whose mediaCount > 1.
  const [media, setMedia] = useState<MediaItem[] | null>(null)
  const [mediaIndex, setMediaIndex] = useState(0)
  const mediaFetchTokenRef = useRef(0)

  const hasPrev = currentIndex > 0
  const hasNext = currentIndex < tiles.length - 1
  const isCarousel = (media?.length ?? 0) > 1
  const hasMediaPrev = isCarousel && mediaIndex > 0
  const hasMediaNext = isCarousel && mediaIndex < (media?.length ?? 0) - 1

  const goToPrev = useCallback(() => {
    if (hasPrev) {
      onNavigate(currentIndex - 1)
    }
  }, [hasPrev, currentIndex, onNavigate])

  const goToNext = useCallback(() => {
    if (hasNext) {
      onNavigate(currentIndex + 1)
    }
  }, [hasNext, currentIndex, onNavigate])

  const goToMediaPrev = useCallback(() => {
    setMediaIndex((i) => Math.max(0, i - 1))
  }, [])

  const goToMediaNext = useCallback(() => {
    setMediaIndex((i) => i + 1)
  }, [])

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'ArrowLeft') {
        goToPrev()
      } else if (e.key === 'ArrowRight') {
        goToNext()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, goToPrev, goToNext])

  // Prevent body scroll when lightbox is open
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Reset carousel state when tile changes
  useEffect(() => {
    setMediaIndex(0)
    setMedia(null)
  }, [tile.id])

  // Lazy-fetch full media for multi-media tiles. Single-media tiles skip
  // the fetch entirely so the lightbox stays cheap for typical use.
  useEffect(() => {
    if ((tile.mediaCount ?? 1) <= 1) return

    const token = ++mediaFetchTokenRef.current
    const controller = new AbortController()

    // When rendered inside a shared board (/b/<token>), pass the token so
    // the API can grant access to private tiles on that link_shared board.
    // requireTileAccess otherwise has no share-token path and would 404.
    const shareTokenMatch = effectiveBasePath.match(/^\/b\/([^/]+)/)
    const shareToken = shareTokenMatch ? shareTokenMatch[1] : null
    const url = shareToken
      ? `/api/tiles/${tile.id}?share_token=${encodeURIComponent(shareToken)}`
      : `/api/tiles/${tile.id}`

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (token !== mediaFetchTokenRef.current) return
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const detail = (body?.data as any) ?? null
        if (!detail || !Array.isArray(detail.media)) return
        const items: MediaItem[] = detail.media.map(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (m: any) => ({
            id: m.id,
            position: m.position,
            thumbnailUrl: m.thumbnail_url,
            displayUrl: m.display_url ?? null,
            originalUrl: m.original_url,
            width: m.width,
            height: m.height,
            animated: !!m.animated,
          })
        )
        setMedia(items)
      })
      .catch(() => {
        // Network/abort errors fall back to single-cover view; nothing
        // to surface to the user beyond the existing image.
      })

    return () => controller.abort()
  }, [tile.id, tile.mediaCount, effectiveBasePath])

  // Update URL without navigation, preserving other params (like cursor)
  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('tile', tile.id)
    window.history.replaceState({}, '', url.pathname + url.search)
  }, [tile.id])

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  // Pick the active image: from carousel if loaded, else cover from tile prop.
  const activeMedia = media?.[mediaIndex]
  const imageUrl = activeMedia
    ? activeMedia.displayUrl || activeMedia.originalUrl || activeMedia.thumbnailUrl
    : tile.displayUrl || tile.thumbnailUrl

  const totalMedia = media?.length ?? tile.mediaCount ?? 1
  const showCarouselUI = totalMedia > 1

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label={tile.title || 'Tile detail'}
    >
      {/* Top bar - outside content on desktop */}
      <div className="absolute top-4 left-4 right-4 z-10 hidden md:flex items-center justify-between pointer-events-none">
        <span className="text-sm text-white/80 bg-black/50 px-3 py-1 rounded-full">
          {currentIndex + 1} / {tiles.length}
        </span>
        <button
          onClick={onClose}
          className="p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors pointer-events-auto"
          aria-label="Close"
          data-testid="lightbox-close-btn"
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Navigation arrows */}
      {hasPrev && (
        <button
          onClick={goToPrev}
          className="absolute left-4 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
          aria-label="Previous tile"
          data-testid="lightbox-prev-btn"
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      )}

      {hasNext && (
        <button
          onClick={goToNext}
          className="absolute right-4 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
          aria-label="Next tile"
          data-testid="lightbox-next-btn"
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      )}

      {/* Content */}
      <div
        className="relative max-w-5xl max-h-[95vh] md:max-h-[90vh] mx-2 md:mx-4 flex flex-col md:flex-row bg-[--color-bg-card] rounded-lg overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Image */}
        <div className="relative flex-1 min-w-0 bg-black flex items-center justify-center">
          {/* Mobile top bar - on image */}
          <div className="absolute top-3 left-3 right-3 z-10 flex items-center md:hidden pointer-events-none">
            <span className="text-sm text-white/80 bg-black/50 px-3 py-1 rounded-full pointer-events-auto">
              {currentIndex + 1} / {tiles.length}
            </span>
            {/* X centered */}
            <button
              onClick={onClose}
              className="absolute left-1/2 -translate-x-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors pointer-events-auto"
              aria-label="Close"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {imageUrl ? (
            <LightboxImage key={imageUrl} src={imageUrl} alt={tile.title || ''} />
          ) : (
            <div className="w-64 h-64 bg-[--color-bg] flex items-center justify-center">
              <span className="text-[--color-text-faint]">No image</span>
            </div>
          )}

          {/* Carousel intra-tile controls (multi-media tiles only) */}
          {showCarouselUI && (
            <>
              {hasMediaPrev && (
                <button
                  onClick={goToMediaPrev}
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                  aria-label="Previous image"
                  data-testid="lightbox-media-prev-btn"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              )}
              {hasMediaNext && (
                <button
                  onClick={goToMediaNext}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                  aria-label="Next image"
                  data-testid="lightbox-media-next-btn"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              )}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-medium" data-testid="lightbox-media-indicator">
                {mediaIndex + 1} / {totalMedia}
              </div>
            </>
          )}
          {/* Menu on image - mobile only */}
          <div className="absolute top-3 right-3 md:hidden">
            {isOwner ? (
              <TileMenu tileId={tile.id} currentBoardId={boardId} />
            ) : (
              <TileViewerMenu tileId={tile.id} imageUrl={imageUrl} boardPath={effectiveBasePath} />
            )}
          </div>
        </div>

        {/* Info panel */}
        <div className="w-full md:w-80 p-6 border-t md:border-t-0 md:border-l border-[--color-border] bg-white flex flex-col overflow-y-auto">
          {/* Header with menu */}
          <div className="flex items-start gap-2 mb-4">
            <div className="flex-1 min-w-0">
              {isOwner ? (
                <InlineEditable
                  tileId={tile.id}
                  field="title"
                  value={tile.title}
                  placeholder="Add a title..."
                  className="text-lg font-medium text-[--color-text-primary]"
                />
              ) : tile.title ? (
                <h2 className="text-lg font-medium text-[--color-text-primary]">
                  {tile.title}
                </h2>
              ) : null}
            </div>
            {/* Menu in text panel - desktop only */}
            <div className="shrink-0 hidden md:block">
              {isOwner ? (
                <TileMenu tileId={tile.id} currentBoardId={boardId} />
              ) : (
                <TileViewerMenu tileId={tile.id} imageUrl={imageUrl} boardPath={effectiveBasePath} />
              )}
            </div>
          </div>

          {/* Caption */}
          {isOwner ? (
            <div className="mb-4">
              <InlineEditable
                tileId={tile.id}
                field="caption"
                value={tile.caption}
                placeholder="Add a caption..."
                multiline
                className="text-sm text-[--color-text-secondary]"
              />
            </div>
          ) : tile.caption ? (
            <p className="text-sm text-[--color-text-secondary] mb-4">
              {tile.caption}
            </p>
          ) : null}

          {/* Notes (owner only) */}
          {isOwner && (
            <div className="mb-4 pt-4 border-t border-[--color-border]">
              <p className="text-xs font-medium text-[--color-text-muted] mb-1">Private notes</p>
              <InlineEditable
                tileId={tile.id}
                field="notes"
                value={tile.notes ?? null}
                placeholder="Add private notes..."
                multiline
                className="text-sm text-[--color-text-secondary]"
              />
            </div>
          )}

          <div className="mt-auto" />

          {/* View full page link - only show for owners (shared board visitors can't access tile pages) */}
          {isOwner && (
            <a
              href={`/tiles/${tile.id}?from=${boardId}`}
              className="mt-4 text-sm text-[--color-accent] hover:text-[--color-accent-hover] transition-colors"
              data-testid="lightbox-fullpage-link"
            >
              View full page →
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
