'use client'

import { ProductEditor, ProductLink } from './product-link'

/**
 * Tile Lightbox Component
 * 
 * Image viewer for viewing tiles without leaving the board.
 * Supports keyboard navigation (left/right for photos, up/down for tiles).
 */

import type { BoardEntry } from '@/lib/services/board-entry'
import type { TileMediaItemDto } from '@/lib/dto/types'
import { PhotoActionsDialog } from './image-actions'
import { useLayoutEffect, useEffect, useCallback, useState, useRef } from 'react'
import { useViewerSwipe } from './use-viewer-swipe'
import { destination, initialImageStatus, viewerImage, type ImageStatus } from './gallery-navigation'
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
  productUrl?: string | null
  notes?: string | null
  mine: boolean
  addedBy: string | null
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
  entry?: BoardEntry
  returnUrl?: string
  tiles: Tile[]
  currentIndex: number
  boardName?: string
  boardId?: string
  isOwner: boolean
  onClose: () => void
  onNavigate: (index: number) => void
  onRemove: () => void
  basePath?: string
}

interface LightboxImageProps {
  src: string
  alt: string
  active: boolean
  album: boolean
  approaching: boolean
  preview: string | null
  onRetry: () => void
}

function LightboxImage({ src, alt, preview, active, album, approaching, onRetry }: LightboxImageProps) {
  const [status, setStatus] = useState<ImageStatus>(() => initialImageStatus(active, (album || !!preview) && preview !== src))
  const image = viewerImage(status, active, !album && approaching)
  const [readyPreview, setReadyPreview] = useState<string | null>(null)
  const thumbnail = preview && preview !== src ? preview : null

  const coldPreview = !album && image.showPreview && !image.retry && thumbnail && readyPreview !== thumbnail

  // Cached images can finish before React attaches the load handler.
  const checkImage = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete) setStatus(node.naturalWidth > 0 ? 'loaded' : 'error')
    // Start decoding the selected image before load reveals it. Keep load/error in charge of the preview and retry.
    else if (node?.fetchPriority === 'high') void node.decode().catch(() => {})
  }, [])

  if (image.status !== status) setStatus(image.status)

  return (
    <>
      {(coldPreview || (active && status === 'loading' && !thumbnail)) && (
        <div className={`absolute inset-0 flex items-center justify-center ${coldPreview ? 'bg-white/10' : ''}`}>
          <div className="motion-safe:animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent" />
        </div>
      )}
      {image.showPreview && thumbnail && (
        <img src={thumbnail} onLoad={album ? undefined : () => setReadyPreview(thumbnail)} alt={image.retry ? alt : ''} className="absolute inset-0 size-full object-contain" data-preview />
      )}
      {image.request && (
        <img
          fetchPriority={active ? 'high' : 'low'}
          data-active-photo={(active && status === 'loaded') || undefined}
          onContextMenu={event => {
            if (window.matchMedia('(pointer: coarse)').matches) event.preventDefault()
          }}
          ref={checkImage}
          src={src}
          alt={alt}
          className={`absolute inset-0 size-full object-contain ${status === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
        />
      )}
      {image.retry && (
        <button type="button" onClick={() => {
          onRetry()
          setStatus('loading')
        }}
          className="absolute bottom-2 min-h-11 rounded-full bg-black/80 px-4 text-sm font-medium text-white">
          <span role="status">{thumbnail ? 'Full photo unavailable.' : 'Image unavailable.'}</span> Retry
        </button>
      )}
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

function mediaItem(item: TileMediaItemDto): MediaItem {
  return {
    id: item.id,
    position: item.position,
    thumbnailUrl: item.thumbnail_url,
    displayUrl: item.display_url ?? null,
    originalUrl: item.original_url,
    width: item.width,
    height: item.height,
    animated: !!item.animated,
  }
}

// Streamed markup can arrive well before the page bundle. Give the native
// dialog focus containment and a real exit even if hydration never runs.
const openEntry = `(() => {
  const dialog = document.currentScript.closest('dialog')
  const close = dialog.querySelector('a.viewer-done')
  const exit = event => {
    if (!dialog.hasAttribute('data-entry')) return
    event.preventDefault()
    location.replace(close.href)
  }
  close.onclick = dialog.oncancel = exit
  // React moves streamed segments out of hidden containers. Moving an
  // already open dialog drops it from the top layer and loses focus.
  const observer = new MutationObserver(open)
  function open() {
    if (dialog.isConnected && dialog.closest('[hidden]')) return
    observer.disconnect()
    if (!dialog.isConnected || dialog.open || !dialog.hasAttribute('data-entry')) return
    dialog.showModal()
    close.focus({ preventScroll: true })
  }
  observer.observe(document, { childList: true, subtree: true })
  open()
})()`

function ViewerCaption({ title, description, active }: {
  title?: string
  description?: string
  active: boolean
}) {
  const text = useRef<HTMLParagraphElement>(null)
  const [overflows, setOverflows] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useLayoutEffect(() => {
    const paragraph = text.current!
    // Observe the unclipped text so edits, font changes and rotation all count.
    const observer = new ResizeObserver(([entry]) => {
      const lineHeight = parseFloat(getComputedStyle(paragraph).lineHeight)
      setOverflows(entry.contentRect.height > 2 * lineHeight + 1)
    })
    observer.observe(paragraph)
    return () => observer.disconnect()
  }, [])

  const open = expanded && overflows
  useLayoutEffect(() => {
    if (!open) return
    const caption = text.current!.closest<HTMLElement>('.viewer-caption')!
    const slide = caption.parentElement!
    const measure = () => {
      const available = slide.getBoundingClientRect().bottom - caption.getBoundingClientRect().top
      caption.style.setProperty('--caption-space', `${available}px`)
      caption.toggleAttribute('data-compact', available < 3 * parseFloat(getComputedStyle(caption).lineHeight) + 44)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(slide)
    observer.observe(caption)
    observer.observe(caption.previousElementSibling!)
    return () => observer.disconnect()
  }, [open])

  return (
    <div className="viewer-caption hidden" onTouchStart={event => {
      if (open || (event.target as Element).closest('button')) event.stopPropagation()
    }} onKeyDown={event => {
      if (!open || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      event.stopPropagation()
      // Focus stays on the toggle after expanding, outside the scroll area.
      if (event.target instanceof HTMLButtonElement) {
        event.preventDefault()
        text.current?.parentElement?.scrollBy(0, event.key === 'ArrowUp' ? -40 : 40)
      }
    }}>
      <div tabIndex={open ? 0 : undefined}
        className={open ? 'overflow-y-auto overscroll-contain' : 'max-h-[2lh] overflow-clip'}>
        <p ref={text} className="whitespace-pre-line [overflow-wrap:anywhere]">
          {title && <strong className="text-white">{title}</strong>}
          {title && description && ' '}
          {description}
        </p>
      </div>
      {overflows && (
        <button type="button" aria-expanded={open} tabIndex={active ? 0 : -1}
          onClick={() => setExpanded(!open)}>
          {open ? 'less' : 'more'}
        </button>
      )}
    </div>
  )
}

export function TileLightbox({
  entry,
  returnUrl,
  tiles,
  currentIndex,
  boardName,
  boardId,
  isOwner,
  onClose: dismiss,
  onNavigate,
  onRemove,
  basePath,
}: TileLightboxProps) {
  const effectiveBasePath = basePath ?? `/boards/${boardId}`
  const current = tiles[currentIndex]
  const [titles, setTitles] = useState<Record<string, string | null>>({})
  const [products, setProducts] = useState<Record<string, string | null>>({})
  const [captions, setCaptions] = useState<Record<string, string | null>>({})
  function withEdits(item: Tile) {
    return {
      ...item,
      productUrl: item.id in products ? products[item.id] : item.productUrl,
      title: item.id in titles ? titles[item.id] : item.title,
      caption: item.id in captions ? captions[item.id] : item.caption,
    }
  }
  const tile = withEdits(current)
  const canEdit = tile.mine
  const [showDetails, setShowDetails] = useState(false)
  const [pendingEntry, setPendingEntry] = useState(!!entry)
  const [prepareSwipe, setPrepareSwipe] = useState(!entry)
  const done = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const openingTile = useRef(tile.id)
  const closing = useRef(false)
  const source = getSource(tile.sourceUrl)

  useLayoutEffect(() => {
    const modal = dialog.current
    const opener = document.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(openingTile.current)}"]`)
    const scrollY = window.scrollY
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Let Safari use the landscape gutters only while the viewer is open.
    const meta = window.matchMedia('(pointer: coarse)').matches
      ? document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
      : null
    const originalViewport = meta?.content
    if (meta && originalViewport && !originalViewport.includes('viewport-fit')) {
      meta.content = `${originalViewport}, viewport-fit=cover`
    }
    const viewport = window.visualViewport
    const syncZoom = () => modal?.toggleAttribute('data-zoomed', (viewport?.scale ?? 1) > 1.01)
    syncZoom()
    viewport?.addEventListener('resize', syncZoom)
    if (modal) modal.oncancel = null
    if (!modal?.open) modal?.showModal()
    setPendingEntry(false)
    done.current?.focus({ preventScroll: true })
    return () => {
      viewport?.removeEventListener('resize', syncZoom)
      modal?.close()
      if (meta && originalViewport) meta.content = originalViewport
      document.body.style.overflow = overflow
      if (opener?.isConnected) {
        opener.focus({ preventScroll: true })
        window.scrollTo(0, scrollY)
      }
    }
  }, [])

  const onClose = useCallback(() => {
    if (closing.current) return
    closing.current = true
    dismiss()
  }, [dismiss])

  // Carousel state for multi-media tiles. Lazy-loaded when the lightbox
  // is opened on a tile whose mediaCount > 1.
  const [albums, setAlbums] = useState<Record<string, MediaItem[]>>(() => entry?.media ? { [entry.id]: entry.media.map(mediaItem) } : {})
  const [positions, setPositions] = useState<Record<string, number>>(() => entry?.media ? { [entry.id]: entry.index } : {})
  const media = albums[tile.id]
  const mediaIndex = positions[tile.id] ?? 0

  function selectPhoto(index: number) {
    const selected = media?.[index]
    if (!selected) return
    setPositions(previous => ({ ...previous, [tile.id]: index }))
    const url = new URL(window.location.href)
    url.searchParams.set('photo', selected.id)
    window.history.replaceState({ fromGrid: window.history.state?.fromGrid }, '', url)
  }

  function move(key: string) {
    const next = destination(key, currentIndex, tiles.length, mediaIndex, media?.length ?? 1)
    if (!next || closing.current) return false
    if (next.photo !== undefined) selectPhoto(next.photo)
    else onNavigate(next.tile)
    return true
  }

  const position = `${tile.id}:${mediaIndex}`
  const [heldPhoto, setHeldPhoto] = useState<string | null>(null)
  const { strip, progress, approach, handlers } = useViewerSwipe(position, move, () => setHeldPhoto(position))

  const backToPhoto = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (showDetails) backToPhoto.current?.focus({ preventScroll: true })
  }, [showDetails])

  useLayoutEffect(() => {
    if (!dialog.current?.contains(document.activeElement) || document.activeElement?.matches(':disabled')) {
      done.current?.focus({ preventScroll: true })
    }
  }, [tile.id, mediaIndex, pendingEntry])

  // Lazy-fetch full media for multi-media tiles. Single-media tiles skip
  // the fetch entirely so the lightbox stays cheap for typical use.
  useEffect(() => {
    if (media || (tile.mediaCount ?? 1) <= 1) return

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
        if (controller.signal.aborted) return
        const detail = body?.data
        if (!Array.isArray(detail?.media)) return
        const items: MediaItem[] = detail.media.map(mediaItem)
        const photo = new URLSearchParams(window.location.search).get('photo')
        const index = items.findIndex(item => item.id === photo)
        if (index >= 0) setPositions(previous => ({ ...previous, [tile.id]: index }))
        setAlbums(previous => ({ ...previous, [tile.id]: items }))
      })
      .catch(() => {
        // Network/abort errors fall back to single-cover view; nothing
        // to surface to the user beyond the existing image.
      })

    return () => controller.abort()
  }, [tile.id, tile.mediaCount, effectiveBasePath, media])

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  // Pick the active image: from carousel if loaded, else cover from tile prop.
  const activeMedia = media?.[mediaIndex]
  function photoUrl(item: Tile, photo?: MediaItem) {
    return photo
      ? photo.displayUrl || photo.originalUrl || photo.thumbnailUrl
      : item.displayUrl || item.thumbnailUrl
  }
  const imageUrl = photoUrl(tile, activeMedia)

  // Keep the same image node as a swipe moves a neighbor into the center.
  function slide(item: Tile, index: number, edge?: string, transform?: string) {
    const active = !edge
    const photo = albums[item.id]?.[index]
    const preview = photo?.thumbnailUrl ?? item.thumbnailUrl
    const src = photoUrl(item, photo)
    const width = photo?.width ?? item.image_width
    const height = photo?.height ?? item.image_height
    const title = item.title?.trim()
    const description = item.caption?.trim()
    return (
      <div key={`${item.id}:${index}`} data-slide={edge} data-portrait={width <= height || undefined}
        aria-hidden={!active || undefined}
        className="viewer-slide absolute inset-0 flex items-center justify-center" style={{ transform }}>
        {src ? (
          <div className="viewer-image relative flex items-center justify-center size-full min-h-0" style={{ aspectRatio: `${width} / ${height}` }}>
            <LightboxImage key={src} src={src} active={active} album={!!photo || (item.mediaCount ?? 1) > 1}
              approaching={approach === edge}
              alt={active ? item.title || '' : ''} preview={preview}
              onRetry={() => done.current?.focus({ preventScroll: true })} />
          </div>
        ) : (
          <div className="w-64 h-64 bg-[--color-bg] flex items-center justify-center">
            <span className="text-[--color-text-faint]">No image</span>
          </div>
        )}
        {(title || description) && (
          <ViewerCaption key={active ? 'current' : 'preview'} active={active}
            title={title} description={description} />
        )}
      </div>
    )
  }

  function neighbor(edge: string, key: string, transform: string) {
    if (!prepareSwipe) return null
    const next = destination(key, currentIndex, tiles.length, mediaIndex, media?.length ?? 1)
    if (!next) return null
    const other = next.tile !== undefined ? withEdits(tiles[next.tile]) : tile
    return slide(other, next.photo ?? positions[other.id] ?? 0, edge, transform)
  }

  const fullPageParams = new URLSearchParams(boardId ? '' : effectiveBasePath.split('?')[1])
  if (boardId) fullPageParams.set('from', boardId)
  if (activeMedia) fullPageParams.set('photo', activeMedia.id)
  const fullPageUrl = `/tiles/${tile.id}${fullPageParams.size ? '?' + fullPageParams : ''}`
  const totalMedia = media?.length ?? tile.mediaCount ?? 1
  const showCarouselUI = totalMedia > 1
  const first = Math.max(0, Math.min(mediaIndex - 1, totalMedia - 3))

  function arrow(key: string, label: string, testId: string, angle: number) {
    return (
      <button aria-label={label} data-testid={testId} onClick={() => move(key)}
        className="viewer-control size-11" disabled={!destination(key, currentIndex, tiles.length, mediaIndex, media?.length ?? 1)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true" style={{ transform: `rotate(${angle}deg)` }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M9 5l7 7-7 7" />
        </svg>
      </button>
    )
  }

  return (
    <dialog
      ref={dialog}
      data-entry={pendingEntry || undefined}
      suppressHydrationWarning={!!entry}
      onKeyDown={event => {
        if (heldPhoto === position) return
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if ((event.target as Element).closest('input, textarea, select, [contenteditable], #tile-details')) return
        if (dialog.current?.querySelector('[data-tile-menu] [aria-expanded=true]')) return
        if (event.key.startsWith('Arrow')) {
          event.preventDefault()
          move(event.key)
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="viewer fixed inset-0 m-0 size-full max-w-none max-h-none backdrop:bg-transparent open:flex items-center justify-center"
      onClick={handleBackdropClick}
      aria-modal="true"
      aria-label={tile.title || 'Tile detail'}
    >
      {/* A modal sits above the document's toast container. */}
      <ToastProvider>
        {heldPhoto === position && imageUrl && (
          <PhotoActionsDialog key={imageUrl} src={imageUrl} close={() => setHeldPhoto(null)} />
        )}
        <div className="viewer-content"
          onTouchStartCapture={prepareSwipe ? undefined : event => {
            if ((event.target as Element).closest('.viewer-stage, .viewer-strip')) setPrepareSwipe(true)
          }}
          onClick={event => event.stopPropagation()}>
          <div
            {...handlers}
            className="viewer-stage flex-col touch-pinch-zoom relative min-w-0 min-h-0 flex items-center justify-center overflow-hidden">
            <div className="viewer-count hidden" aria-hidden="true">
              {currentIndex + 1}<span />{tiles.length}
            </div>
            {showCarouselUI && (
              <div ref={progress} key={tile.id} aria-hidden="true" className="viewer-progress hidden"
                style={{ columnGap: `min(5px, ${25 / totalMedia}%)` }}>
                {Array.from({ length: totalMedia }, (_, index) => (
                  <span key={index} data-offset={index - mediaIndex} />
                ))}
              </div>
            )}
            <div className="viewer-track relative size-full min-h-0 overflow-hidden">
              <div ref={strip} className="relative size-full">
                {slide(tile, mediaIndex)}
                {neighbor('up', 'ArrowUp', 'translateY(-100%)')}
                {neighbor('down', 'ArrowDown', 'translateY(100%)')}
                {neighbor('left', 'ArrowLeft', 'translateX(-100%)')}
                {neighbor('right', 'ArrowRight', 'translateX(100%)')}
              </div>
            </div>
            {tile.productUrl && !showDetails && (
              <div className="relative mt-2 max-w-full shrink-0 px-3">
                <ProductLink url={tile.productUrl} />
              </div>
            )}
          </div>

          <footer className="viewer-tools relative text-white text-sm tabular-nums">
            <div className="viewer-heading flex items-center gap-2">
              <div className="viewer-label min-w-0 flex-1">
                <h2 className="text-center truncate text-base font-semibold">{tile.title}</h2>
                {tile.addedBy && <p className="text-center truncate text-xs text-stone-300">Added by {tile.addedBy}</p>}
              </div>
              <div data-tile-menu>
                {canEdit ? (
                  <TileMenu photoSize={activeMedia} fullPageUrl={fullPageUrl} onRemove={onRemove} imageUrl={imageUrl} onDetails={() => setShowDetails(true)} key={tile.id} tileId={tile.id} boardName={boardName} currentBoardId={boardId} />
                ) : (
                  <TileViewerMenu onDetails={() => setShowDetails(true)} key={tile.id} tileId={tile.id} imageUrl={imageUrl} boardPath={effectiveBasePath}
                    boardId={isOwner ? boardId : undefined} onRemove={onRemove} />
                )}
              </div>
            </div>
            {/* On touch screens the heading is hidden, and an album uses this space for its photos. */}
            {tile.addedBy && !showCarouselUI && <p className="viewer-added truncate text-sm text-stone-300">Added by {tile.addedBy}</p>}
            <span className="sr-only">Swipe sideways for photos, up for the next tile, down for the previous tile.</span>
            <span className="sr-only" role="status">
              {tile.title} Tile {currentIndex + 1} of {tiles.length}. Photo {mediaIndex + 1} of {totalMedia}.
            </span>
            {showCarouselUI && (
              <div {...handlers} className="viewer-strip touch-pinch-zoom select-none">
                <div className="flex justify-center items-center gap-2">
                  {arrow('ArrowLeft', 'Previous photo', 'lightbox-media-prev-btn', 180)}
                  {media?.slice(first, first + 3).map((item, i) => (
                    <button key={item.id} data-thumbnail aria-label={`Photo ${first + i + 1}`}
                      aria-current={mediaIndex === first + i || undefined} onClick={() => selectPhoto(first + i)}
                      className="size-11 p-0.5 rounded-lg border-2 border-transparent aria-current:border-white">
                      {!pendingEntry && <img src={item.thumbnailUrl} alt="" className="size-full object-cover rounded" />}
                    </button>
                  ))}
                  {arrow('ArrowRight', 'Next photo', 'lightbox-media-next-btn', 0)}
                </div>
                <div className="text-center text-xs mt-1 text-stone-200" data-testid="lightbox-media-indicator">
                  Photo {mediaIndex + 1} of {totalMedia}
                </div>
              </div>
            )}
            <div className="viewer-navigation flex flex-wrap gap-1 items-center justify-between">
              <span>Tile {currentIndex + 1} of {tiles.length}</span>
              <div className="viewer-pair flex">
                {arrow('ArrowUp', 'Previous tile', 'lightbox-prev-btn', -90)}
                {arrow('ArrowDown', 'Next tile', 'lightbox-next-btn', 90)}
              </div>
              {pendingEntry ? (
                <a href={returnUrl} aria-label="Close" className="viewer-control viewer-done h-11 px-4 font-semibold">
                  <CloseIcon />
                </a>
              ) : (
                <button ref={done} aria-label="Close" onClick={onClose} className="viewer-control viewer-done h-11 px-4 font-semibold" data-testid="lightbox-close-btn">
                  <CloseIcon />
                </button>
              )}
            </div>
          </footer>

          <div
            id="tile-details"
            key={tile.id}
            aria-label={canEdit ? 'Edit details' : 'Photo details'}
            role="region"
            className={`${showDetails ? 'flex' : 'hidden'} viewer-details flex-col overflow-y-auto overscroll-contain`}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold">{canEdit ? 'Edit details' : 'Photo details'}</h2>
              <button ref={backToPhoto} className="min-h-11 self-start text-sm font-medium" onClick={() => {
              setShowDetails(false)
              done.current?.focus()
              }}>Back to photo</button>
            </div>
            {canEdit && (
              <ProductEditor tileId={tile.id} url={tile.productUrl}
                onSave={value => setProducts(previous => ({ ...previous, [tile.id]: value }))} />
            )}
            {source && (
              <a className="break-all text-sm mb-3 text-teal-800 hover:underline" href={source.href} target="_blank" rel="noreferrer">
                {source.hostname} ↗
              </a>
            )}
            {/* Header with menu */}
            <div className="flex items-start gap-2 mb-4">
              <div className="flex-1 min-w-0">
                {canEdit ? (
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
            </div>

            {tile.addedBy && <p className="mb-4 text-sm text-stone-600">Added by {tile.addedBy}</p>}

            {/* Caption */}
            {canEdit ? (
              <div className="mb-4">
                <InlineEditable
                  tileId={tile.id}
                  field="caption"
                  onSave={caption => setCaptions(previous => ({ ...previous, [tile.id]: caption }))}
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
            {canEdit && (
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


            {isOwner && boardId && <BoardCoverButton boardId={boardId} tileId={tile.id} />}

            {/* View full page link - only show for owners (shared board visitors can't access tile pages) */}
            {canEdit && (
              <a
                href={fullPageUrl}
                className="mt-4 text-sm text-[--color-accent] hover:text-[--color-accent-hover] transition-colors"
                data-testid="lightbox-fullpage-link"
              >
                View full page →
              </a>
            )}
          </div>
        </div>
      </ToastProvider>
      {pendingEntry && <script dangerouslySetInnerHTML={{ __html: openEntry }} />}
    </dialog>
  )
}

function CloseIcon() {
  return (
    <>
      <span>Close</span>
      <svg className="hidden" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none">
        <path strokeLinecap="round" strokeWidth="1.5" d="M5 5l14 14M19 5 5 19" />
      </svg>
    </>
  )
}
