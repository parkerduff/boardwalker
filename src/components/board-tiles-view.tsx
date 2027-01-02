'use client'

/**
 * Board Tiles View
 * 
 * Client component that manages the grid layout and tile lightbox.
 * Handles tile selection, keyboard navigation, and URL state.
 */

import { startTransition, type RefObject, Suspense, use, useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { GalleryTap } from './gallery-preferences'
import { LayoutSwipe } from './layout-swipe'
import { masonryStyles } from './masonry-grid'
import { TileMenu } from './tile-menu'
import { TileLightbox } from './tile-lightbox'
import { BoardEntryContext, ReturningCover } from './board-photo-entry'

interface Tile {
  id: string
  title: string | null
  caption: string | null
  sourceUrl: string | null
  productUrl?: string | null
  notes?: string | null
  /** Added by the person looking. Only they can edit it. */
  mine: boolean
  addedBy: string | null
  pending?: Promise<{ thumbnailUrl: string | null; displayUrl: string | null }>
  thumbnailUrl: string | null
  displayUrl?: string | null
  image_width: number
  image_height: number
  mediaCount?: number
}

interface BoardTilesViewProps {
  tiles: Tile[]
  boardName?: string
  boardId?: string
  isOwner: boolean
  basePath?: string // e.g. "/boards/abc" or "/b/token123"
}

// Six phone grid rows, enough for the initial viewport. Native lazy
// loading alone can queue the entire board on a slow connection.
const INITIAL_COVERS = 18

function canLimitCovers(list: HTMLUListElement) {
  // Masonry columns can have different gap counts, so check every later card.
  const later = list.querySelectorAll('[data-later]')
  return !window.scrollY && later.length > 0 &&
    Array.from(later).every(card => card.getBoundingClientRect().top >= window.innerHeight)
}

export function BoardTilesView({ tiles, boardName, boardId, isOwner, basePath }: BoardTilesViewProps) {
  const home = !boardId
  const [savedLayout, setLayout] = useState<'grid' | 'masonry' | null>(null)
  const layout = savedLayout ?? (home ? 'masonry' : 'grid')
  const layoutKey = home ? 'boardwalker:home-layout' : 'boardwalker:layout'
  const preference = home ? 'data-home-grid' : 'data-board-masonry'
  const scope = home ? 'home' : 'board'
  const gallery = useRef<HTMLUListElement>(null)

  // Scripts inserted by client navigation don't run. Apply the same limit
  // before the first paint, never when switching layouts on a mounted board.
  useLayoutEffect(() => {
    const list = gallery.current
    if (list && window.IntersectionObserver && !list.hasAttribute('data-limit') && canLimitCovers(list)) {
      list.setAttribute('data-limit', '')
    }
  }, [])

  useEffect(() => {
    const list = gallery.current
    if (!list?.hasAttribute('data-limit')) return
    list.dispatchEvent(new Event('gallery-hydrated'))

    // Resume native lookahead after the exposed covers finish, not behind a viewer.
    const controller = new AbortController()
    const { signal } = controller
    const reveal = (card: Element) => {
      card.removeAttribute('data-later')
      visible.unobserve(card)
    }
    // A first tap may still be handing off to the viewer when hydration
    // finishes. Hold speculative batches briefly, never intersecting cards.
    let settling = true
    const settle = window.setTimeout(() => {
      settling = false
      check()
    }, 250)
    let warmed = false
    const check = () => {
      if (settling) return
      if (list.querySelector('li:not([data-later]) [data-pending-cover]')) return
      const images = list.querySelectorAll<HTMLImageElement>('li:not([data-later]) img')
      if (Array.from(images).some(image => !image.complete)) return

      const viewer = document.querySelector('dialog.viewer[open]')
      // The dialog is detached before its queued close event bubbles.
      if (viewer) {
        viewer.addEventListener('close', check, { once: true, signal })
        return
      }

      // If still at the top, give the next screen a head start over the tail.
      const later = list.querySelectorAll('[data-later]')
      if (!warmed && !window.scrollY && later.length > INITIAL_COVERS) {
        warmed = true
        Array.from(later).slice(0, INITIAL_COVERS).forEach(reveal)
        check()
        return
      }
      list.removeAttribute('data-limit')
      controller.abort()
    }
    // A pending URL may resolve to a cached image or no image, without a load event.
    const observer = new MutationObserver(check)
    observer.observe(list, { childList: true, subtree: true })
    // Keep the bootstrap's per-card behavior across hydration. A jump shouldn't
    // make newly visible images compete with every remaining thumbnail.
    const visible = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) reveal(entry.target)
      }
      check()
    })
    list.querySelectorAll('[data-later]').forEach(card => visible.observe(card))
    list.addEventListener('load', check, { capture: true, signal })
    list.addEventListener('error', check, { capture: true, signal })
    signal.addEventListener('abort', () => {
      observer.disconnect()
      window.clearTimeout(settle)
      visible.disconnect()
    })
    check()
    return () => controller.abort()
  }, [tiles, layout])

  const anchor = useRef<{ index: number; top: number } | null>(null)
  function rememberPosition() {
    const edge = document.querySelector('.layout-tabs')?.getBoundingClientRect().bottom ?? 0
    const cards = gallery.current?.querySelectorAll<HTMLElement>('[data-tile-id]') ?? []
    for (const [index, card] of Array.from(cards).entries()) {
      const { top, bottom } = card.getBoundingClientRect()
      if (bottom > edge && top < innerHeight) {
        anchor.current = { index, top }
        return
      }
    }
  }

  useLayoutEffect(() => {
    if (!anchor.current) return
    const { index, top } = anchor.current
    const card = gallery.current?.querySelectorAll<HTMLElement>('[data-tile-id]')[index]
    if (card) window.scrollBy(0, card.getBoundingClientRect().top - top)
    anchor.current = null
  }, [layout])

  const effectiveBasePath = basePath ?? `/boards/${boardId}`

  useLayoutEffect(() => {
    window.dispatchEvent(new Event('boardwalker:gallery-ready'))
    const override = document.documentElement.hasAttribute(preference)
    setLayout(home !== override ? 'masonry' : 'grid')
  }, [home, preference])

  function selectLayout(next: typeof layout) {
    if (next === layout) return
    rememberPosition()
    document.documentElement.toggleAttribute(preference, home ? next === 'grid' : next === 'masonry')
    setLayout(next)
    try {
      localStorage.setItem(layoutKey, next)
    } catch {
      // Keep the selection for this page when persistence is unavailable.
    }
  }

  const handleTileClick = useCallback((tileId: string) => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('tile') === tileId) return
    url.searchParams.set('tile', tileId)
    url.searchParams.delete('photo')
    window.history.pushState({ fromGrid: true }, '', url)
  }, [])

  return (
    <>
      <LayoutSwipe
        layout={layout}
        onSelect={selectLayout}
        tabs={select => (
          <div className="sticky top-0 md:top-14 bg-bg z-10 flex justify-center md:justify-end max-md:-mx-4 md:mb-2">
            <div role="group" aria-label="Board layout" data-gallery={scope} className="layout-tabs flex max-md:w-full md:gap-1 md:rounded-lg md:bg-stone-200/60 md:p-1">
              {(['grid', 'masonry'] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={savedLayout === null ? undefined : layout === mode}
                  onClick={() => select(mode)}
                  className="flex max-md:flex-1 justify-center max-md:h-12 items-center gap-2 md:rounded-md px-3 py-2 md:py-1 text-sm font-medium capitalize text-stone-600"
                >
                  <svg className="max-md:size-5" width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                    <path d={mode === 'grid'
                      ? 'M0 0h6v6H0zM8 0h6v6H8zM0 8h6v6H0zM8 8h6v6H8z'
                      : 'M0 0h6v8H0zM8 0h6v4H8zM0 10h6v4H0zM8 6h6v8H8z'} />
                  </svg>
                  <span className="max-md:sr-only">{mode}</span>
                  {savedLayout === null && <span className="initial-selection sr-only"> selected</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      >
        {mode => {
          if (!tiles.length) {
            return (
              <p className="py-16 text-center text-sm text-stone-600">
                {home ? 'No recent photos yet.' : 'This board has no tiles yet.'}
              </p>
            )
          }
          const masonry = mode === 'masonry'
          const styles = masonryStyles(tiles.map(tile => tile.image_height / tile.image_width))
          return (
            <ul suppressHydrationWarning ref={mode === layout ? gallery : undefined} aria-label={home ? 'Recent tiles' : 'Board tiles'}
              data-gallery={mode === layout ? scope : mode}
              className="gallery-grid grid items-start [overflow-anchor:none]">
              {tiles.map((tile, index) => {
                const name = tile.title || tile.caption || `Tile ${index + 1}`
                const caption = tile.caption?.trim() || tile.title || ''
                const count = tile.mediaCount ?? 1
                return (
                  <li key={tile.id} suppressHydrationWarning data-later={index >= INITIAL_COVERS || undefined} style={styles[index]} className="group relative min-w-0">
                    <button
                      onClick={() => handleTileClick(tile.id)}
                      data-testid={`tile-card-${tile.id}`}
                      data-tile-id={mode === layout ? tile.id : undefined}
                      data-album={count > 1 || undefined}
                      data-caption={!home && count === 1 && caption !== name ? caption : undefined}
                      title={name}
                      aria-label={count > 1 ? `${name}, ${count} photos` : name}
                      className="block w-full scroll-mb-24 scroll-mt-16 focus-visible:-outline-offset-2"
                    >
                      <span className={`gallery-image relative block overflow-hidden bg-stone-200 ${home ? 'rounded-md' : 'md:rounded-sm'}`}
                        style={{ aspectRatio: masonry ? tile.image_width / tile.image_height : 1 }}>
                        <Suspense fallback={<span data-pending-cover />}>
                          <Cover tile={tile} index={index} masonry={masonry} />
                        </Suspense>
                        {count > 1 && <CarouselBadge count={count} />}
                      </span>
                      <span className="gallery-title block truncate text-left px-1 text-xs leading-6">{name}</span>
                    </button>
                    {tile.mine && !home && (
                      <div className="hidden md:block absolute right-2 top-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                        <TileMenu tileId={tile.id} boardName={boardName} currentBoardId={boardId} />
                      </div>
                    )}
                  </li>
                )
              })}
              {mode === layout && tiles.length > INITIAL_COVERS && <template id="gallery-cover-limit" />}
            </ul>
          )
        }}
      </LayoutSwipe>
      <Suspense fallback={null}>
        <BoardViewer gallery={gallery} open={handleTileClick} boardName={boardName} tiles={tiles} boardId={boardId} isOwner={isOwner} basePath={effectiveBasePath} />
      </Suspense>
    </>
  )
}

function Cover({ tile, index, masonry }: { tile: Tile; index: number; masonry: boolean }) {
  const landing = use(BoardEntryContext)
  if (landing?.entry) return null
  const { thumbnailUrl } = tile.pending ? use(tile.pending) : tile
  const cover = thumbnailUrl ? (
    <img src={thumbnailUrl} alt="" width={tile.image_width} height={tile.image_height}
      loading={index < 4 ? 'eager' : 'lazy'}
      fetchPriority={index < 3 ? 'high' : 'auto'}
      className={`size-full ${masonry ? 'object-contain' : 'object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]'}`} />
  ) : 'No image'
  return landing ? <ReturningCover>{cover}</ReturningCover> : cover
}

// A save can move the selected photo out of a filter or sorted page, even emptying it.
export function LibrarySelection({ ids }: { ids: string[] }) {
  const selected = useSearchParams().get('tile')
  useEffect(() => {
    if (!selected || ids.includes(selected)) return
    const url = new URL(window.location.href)
    if (url.searchParams.get('tile') !== selected) return
    url.searchParams.delete('tile')
    url.searchParams.delete('photo')
    window.history.replaceState({}, '', url)
  }, [ids, selected])
  return null
}

// Subscribe only the viewer to URL changes, not all 50 cards and their menus.
function BoardViewer({ gallery, open, tiles, boardName, boardId, isOwner, basePath }: BoardTilesViewProps & {
  gallery: RefObject<HTMLUListElement | null>
  open: (id: string) => void
}) {
  const [preview, setPreview] = useState<GalleryTap>()
  const urlTile = useSearchParams().get('tile')
  const selectedTile = preview && !preview.signal.aborted ? preview.card.dataset.tileId : urlTile

  useEffect(() => {
    // Next installs its history integration in a parent effect.
    queueMicrotask(() => {
      if (!gallery.current) return
      const tap = window.takeGalleryTap?.(gallery.current)
      if (!tap) return
      const id = tap.card.dataset.tileId
      if (!id) return tap.finish()
      if (!tap.visible) return open(id)
      tap.signal.addEventListener('abort', () => setPreview(undefined), { once: true })
      setPreview(tap)
    })
  }, [gallery, open])

  // The real modal is mounted now, even if the selected tile suspended.
  // Until this commit, dismissal never has a history entry to undo.
  useLayoutEffect(() => {
    if (!preview || preview.signal.aborted) return
    startTransition(() => {
      preview.finish()
      if (selectedTile && tiles.some(tile => tile.id === selectedTile)) open(selectedTile)
    })
  }, [preview, open, selectedTile, tiles])

  const router = useRouter()
  const removed = useRef<string | null>(null)

  // History restoration can discard a concurrent refresh. Wait for the new URL.
  useEffect(() => {
    if (removed.current && selectedTile !== removed.current) {
      removed.current = null
      router.refresh()
    }
  }, [selectedTile, router])

  // Populate swipe neighbors as soon as the deferred batch arrives, without
  // suspending a viewer already showing a priority tile.
  const [resolved, setResolved] = useState<{ source: Tile[]; tiles: Tile[] } | null>(null)
  useEffect(() => {
    if (!tiles.some(tile => tile.pending)) return
    let active = true
    Promise.all(tiles.map(async tile => tile.pending
      ? { ...tile, ...await tile.pending, pending: undefined }
      : tile
    )).then(ready => {
      if (active) setResolved({ source: tiles, tiles: ready })
    })
    return () => { active = false }
  }, [tiles])

  const selectedIndex = tiles.findIndex((tile) => tile.id === selectedTile)

  const landing = use(BoardEntryContext)
  useLayoutEffect(() => {
    if (selectedIndex < 0 && landing?.entry) landing.reveal()
  }, [selectedIndex, landing])

  const handleClose = useCallback(() => {
    if (window.history.state?.fromGrid) {
      window.history.back()
      return
    }
    // Direct links have no underlying board entry.
    const url = new URL(window.location.href)
    url.searchParams.delete('tile')
    url.searchParams.delete('photo')
    window.history.replaceState({}, '', url)
  }, [])

  const handleNavigate = useCallback((index: number) => {
    const url = new URL(window.location.href)
    url.searchParams.set('tile', tiles[index].id)
    url.searchParams.delete('photo')
    window.history.replaceState({ fromGrid: window.history.state?.fromGrid }, '', url)
  }, [tiles])

  if (selectedIndex < 0) return null
  const available = resolved?.source === tiles ? resolved.tiles : tiles
  const selected = available[selectedIndex]
  const urls = selected.pending ? use(selected.pending) : null
  return (
    <TileLightbox
      entry={landing?.entry}
      returnUrl={landing?.returnUrl}
      tiles={urls ? available.map(tile => tile === selected ? { ...tile, ...urls } : tile) : available}
      currentIndex={selectedIndex}
      boardName={boardName}
      boardId={boardId}
      isOwner={isOwner}
      onClose={handleClose}
      onNavigate={handleNavigate}
      onRemove={() => {
        const id = tiles[selectedIndex].id
        if (new URLSearchParams(window.location.search).get('tile') !== id) {
          router.refresh()
          return
        }
        removed.current = id
        if (tiles.length === 1) handleClose()
        else handleNavigate(selectedIndex + 1 < tiles.length ? selectedIndex + 1 : selectedIndex - 1)
      }}
      basePath={basePath}
    />
  )
}

function CarouselBadge({ count }: { count: number }) {
  return (
    <span
      className="absolute bottom-1.5 left-1.5 flex items-center gap-1 px-2 py-1 rounded-md bg-black/70 text-white text-xs font-medium pointer-events-none"
      aria-label={`${count} images`}
      data-testid="tile-carousel-badge"
    >
      <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="4.5" y="4.5" width="9" height="9" rx="1.5" />
        <path d="M2.5 11V3.5A1.5 1.5 0 0 1 4 2h7.5" strokeLinecap="round" />
      </svg>
      <span>{count}</span>
    </span>
  )
}
