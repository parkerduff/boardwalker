'use client'

/**
 * Tile Lightbox Component
 * 
 * Image viewer for viewing tiles without leaving the board.
 * Supports keyboard navigation (left/right arrows, Escape to close).
 */

import { useLayoutEffect, useEffect, useCallback, useState, useRef } from 'react'
import { ToastProvider } from './toast'
import { BoardCoverButton } from './board-cover-button'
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
  sourceUrl: string | null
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

interface LightboxImageProps {
  src: string
  alt: string
  preview: string | null
  neighbors: (string | null | undefined)[]
}

function LightboxImage({ src, alt, preview, neighbors }: LightboxImageProps) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')

  // Cached images can finish before React attaches the load handler.
  const checkImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) {
      setStatus(image.naturalWidth > 0 ? 'loaded' : 'error')
    }
  }, [])

  const [previous, next] = neighbors
  useEffect(() => {
    if (status !== 'loaded') return
    for (const url of [previous, next]) {
      if (!url || url === src) continue
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = url
    }
  }, [status, previous, next, src])

  if (status === 'error') {
    return <span className="text-sm text-white">Image unavailable</span>
  }

  return (
    <>
      {status === 'loading' && preview && preview !== src && (
        <img src={preview} alt="" className="absolute inset-0 size-full object-contain" />
      )}
      {status === 'loading' && (!preview || preview === src) && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent" />
        </div>
      )}
      <img
        ref={checkImage}
        src={src}
        alt={alt}
        className={`relative size-full object-contain motion-safe:transition-opacity ${status === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
      />
    </>
  )
}

function getSource(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}

function animateFromGrid(stage: HTMLElement, tileId: string, closing = false) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const card = document.querySelector(`[data-tile-id="${CSS.escape(tileId)}"]`)
  if (!card) return
  const from = card.getBoundingClientRect()
  if (from.bottom <= 0 || from.top >= window.innerHeight) return
  const to = stage.getBoundingClientRect()
  const x = from.left + from.width / 2 - to.left - to.width / 2
  const y = from.top + from.height / 2 - to.top - to.height / 2
  const scale = Math.min(from.width / to.width, from.height / to.height)
  return stage.animate(
    [{ transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transform: 'none' }],
    {
      duration: closing ? 140 : 190,
      easing: closing ? 'ease-in' : 'ease-out',
      direction: closing ? 'reverse' : 'normal',
      fill: closing ? 'forwards' : 'none',
    }
  )
}

export function TileLightbox({
  tiles,
  currentIndex,
  boardId,
  isOwner,
  onClose: dismiss,
  onNavigate,
  basePath,
}: TileLightboxProps) {
  const effectiveBasePath = basePath ?? `/boards/${boardId}`
  const current = tiles[currentIndex]
  const [titles, setTitles] = useState<Record<string, string | null>>({})
  const tile = current.id in titles ? { ...current, title: titles[current.id] } : current
  const [showDetails, setShowDetails] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const openingTile = useRef(tile.id)
  const closing = useRef(false)
  const source = getSource(tile.sourceUrl)

  useLayoutEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    if (stage.current) animateFromGrid(stage.current, openingTile.current)
    return () => modal?.close()
  }, [])

  const onClose = useCallback(() => {
    if (closing.current) return
    closing.current = true
    const animation = stage.current && animateFromGrid(stage.current, tile.id, true)
    if (animation) {
      animation.onfinish = dismiss
    } else {
      dismiss()
    }
  }, [dismiss, tile.id])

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

  const swipeStart = useRef<React.Touch | null>(null)

  // Leave vertical scrolling, pinch zoom and all menu gestures to the browser.
  function finishSwipe(event: React.TouchEvent) {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || event.touches.length) return
    const end = event.changedTouches[0]
    const dx = end.clientX - start.clientX
    const dy = end.clientY - start.clientY
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    if (dx < 0) goToNext()
    else goToPrev()
  }

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') {
        goToPrev()
      } else if (e.key === 'ArrowRight') {
        goToNext()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [goToPrev, goToNext])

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
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="fixed inset-0 m-0 size-full max-w-none max-h-none bg-stone-950/95 backdrop:bg-transparent open:flex items-center justify-center"
      onClick={handleBackdropClick}
      aria-modal="true"
      aria-label={tile.title || 'Tile detail'}
    >
      {/* A modal sits above the document's toast container. */}
      <ToastProvider>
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
          className="relative w-full md:w-[calc(100%-10rem)] h-[calc(100dvh-7rem)] md:h-[82dvh] max-w-[1600px] flex flex-col md:flex-row"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Image */}
          <div ref={stage}
            onTouchStart={(event) => {
              const control = (event.target as Element).closest('button, a, input, [data-tile-menu]')
              swipeStart.current = !control && event.touches.length === 1 ? event.touches[0] : null
            }}
            onTouchCancel={() => { swipeStart.current = null }}
            onTouchEnd={finishSwipe}
            className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center">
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
              <LightboxImage
                key={imageUrl}
                src={imageUrl}
                alt={tile.title || ''}
                preview={activeMedia?.thumbnailUrl ?? tile.thumbnailUrl}
                neighbors={[tiles[currentIndex - 1]?.displayUrl, tiles[currentIndex + 1]?.displayUrl]}
              />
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
                    className="absolute left-3 bottom-3 md:bottom-auto md:top-1/2 md:-translate-y-1/2 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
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
                    className="absolute right-3 bottom-3 md:bottom-auto md:top-1/2 md:-translate-y-1/2 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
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
            <div data-tile-menu className="absolute top-3 right-3 z-30 md:hidden">
              {isOwner ? (
                <TileMenu key={tile.id} tileId={tile.id} currentBoardId={boardId} />
              ) : (
                <TileViewerMenu key={tile.id} tileId={tile.id} imageUrl={imageUrl} boardPath={effectiveBasePath} />
              )}
            </div>
          </div>

          <div className="absolute top-full left-0 right-0 flex items-center justify-center gap-4 px-3 h-14 md:h-[9dvh] text-white">
            {tile.title && <h2 className="truncate font-medium">{tile.title}</h2>}
            {source && (
              <a className="truncate text-sm text-stone-300 hover:underline" href={source.href} target="_blank" rel="noreferrer">
                {source.hostname} ↗
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              aria-expanded={showDetails}
              aria-controls="tile-details"
              className="shrink-0 rounded-full px-4 py-2 bg-white/10 hover:bg-white/20 text-sm"
            >
              {showDetails ? 'Hide details' : 'Details'}
            </button>
          </div>

          <div
            id="tile-details"
            key={tile.id}
            className={`${showDetails ? 'flex' : 'hidden'} relative z-20 w-full max-h-[45dvh] md:z-auto md:max-h-full md:w-80 md:ml-5 p-6 rounded-xl bg-bg flex-col overflow-y-auto`}
          >
            {/* Header with menu */}
            <div className="flex items-start gap-2 mb-4">
              <div className="flex-1 min-w-0">
                {isOwner ? (
                  <InlineEditable
                    tileId={tile.id}
                    field="title"
                    onSave={title => setTitles(previous => ({ ...previous, [tile.id]: title }))}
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
                  <TileMenu key={tile.id} tileId={tile.id} currentBoardId={boardId} />
                ) : (
                  <TileViewerMenu key={tile.id} tileId={tile.id} imageUrl={imageUrl} boardPath={effectiveBasePath} />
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
            {isOwner && <BoardCoverButton boardId={boardId} tileId={tile.id} />}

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
      </ToastProvider>
    </dialog>
  )
}
