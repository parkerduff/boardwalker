'use client'

/**
 * Global Search
 *
 * Header-bar search with dropdown showing top boards + tiles.
 * Keyboard nav: ArrowUp/Down to navigate, Enter to select, Esc to close.
 * Cmd+K / Ctrl+K to focus, type to search.
 *
 * Visibility:
 *  - Boards: owned + public + viewer-access
 *  - Tiles: owned + public + tiles on accessible boards
 *  (link_shared boards excluded from global search for non-owners)
 */

import { useEffect, useMemo, useRef, useState, useCallback, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

interface BoardResult {
  id: string
  name: string
  description: string | null
  visibility: string
  tile_count: number
}

interface TileResult {
  id: string
  title: string | null
  caption: string | null
  image: {
    thumbnail_url: string
  } | null
}

type SelectableItem =
  | { type: 'board'; id: string; href: string }
  | { type: 'tile'; id: string; href: string }
  | { type: 'view-all'; href: string }

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 3

type Group = 'tiles' | 'boards'
interface Suggestions {
  query: string
  order: Group[]
  boards: BoardResult[]
  tiles: TileResult[]
  failed: boolean
}

function emptySuggestions(query: string): Suggestions {
  return { query, order: [], boards: [], tiles: [], failed: false }
}

function useSuggestions(query: string, retry: number) {
  const [results, setResults] = useState(() => emptySuggestions(''))
  useEffect(() => {
    setResults(emptySuggestions(query))
    if (!query) return
    const controller = new AbortController()
    const { signal } = controller
    async function load(group: Group) {
      let items: BoardResult[] | TileResult[] = []
      let failed = false
      try {
        const response = await fetch(`/api/search/${group}?q=${encodeURIComponent(query)}&pageSize=5`, { signal })
        if (!response.ok) throw new Error()
        const page = await response.json()
        if (!Array.isArray(page.data)) throw new Error()
        items = page.data
      } catch {
        failed = true
      }
      if (signal.aborted) return
      // Append rather than insert above an option already under the pointer.
      setResults(previous => ({
        ...previous, [group]: items, order: [...previous.order, group], failed: previous.failed || failed,
      }))
    }
    const timer = setTimeout(() => {
      void load('boards')
      void load('tiles')
    }, DEBOUNCE_MS)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query, retry])
  return useMemo(() => results.query === query ? results : emptySuggestions(query), [results, query])
}

interface GlobalSearchProps {
  inputRef: React.RefObject<HTMLInputElement | null>
  onActivate: () => void
  onDismiss: () => void
  onOpen: () => void
  onClose: () => void
}

export function GlobalSearch({ inputRef, onOpen, onClose, onDismiss, onActivate }: GlobalSearchProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlQuery = pathname === '/search' ? (searchParams.get('q') ?? '') : ''

  const [query, setQuery] = useState(urlQuery)
  const [pending, navigate] = useTransition()
  const [isOpen, setIsOpen] = useState(false)
  const [retry, setRetry] = useState(0)
  const term = isOpen && query.trim().length >= MIN_QUERY_LENGTH ? query.trim() : ''
  const { boards, tiles, failed, order } = useSuggestions(term, retry)
  const isLoading = !!term && order.length < 2
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!query && !pending) window.dispatchEvent(new Event('boardwalker:search-cleared'))
  }, [query, pending])

  // Sync input with URL when navigating to /search
  useEffect(() => {
    setQuery(urlQuery)
    setIsOpen(false)
    onClose()
  }, [pathname, urlQuery, onClose])

  // Build a flat ordered list of selectable items (matches dropdown render order)
  const selectableItems = useMemo<SelectableItem[]>(() => {
    const trimmed = query.trim()
    const items: SelectableItem[] = []
    for (const group of order) {
      if (group === 'boards') boards.forEach((b) => items.push({ type: 'board', id: b.id, href: `/boards/${b.id}` }))
      else tiles.forEach((t) => items.push({ type: 'tile', id: t.id, href: `/tiles/${t.id}` }))
    }
    if (!isLoading && trimmed && (boards.length > 0 || tiles.length > 0)) {
      items.push({ type: 'view-all', href: `/search?q=${encodeURIComponent(trimmed)}` })
    }
    return items
  }, [boards, tiles, query, order, isLoading])

  // Late groups append to the end; preserve the current keyboard selection.
  useEffect(() => {
    setSelectedIndex(window.matchMedia('(width < 48rem)').matches ? -1 : 0)
  }, [term, retry])

  // Close desktop dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (window.matchMedia('(width < 48rem)').matches) return
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        onClose()
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [onClose])

  // Global keyboard shortcuts: Cmd+K to focus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        onOpen()
        setIsOpen(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onOpen])

  const handleSelect = useCallback(() => {
    setIsOpen(false)
    setQuery(urlQuery)
    onClose()
  }, [onClose, urlQuery])

  function selectResult(event: { preventDefault: () => void }, href: string) {
    event.preventDefault()
    navigate(() => router.push(href))
    handleSelect()
  }

  const dismissSearch = useCallback(() => {
    setIsOpen(false)
    setQuery(urlQuery)
    inputRef.current?.blur()
    onDismiss()
  }, [inputRef, onDismiss, urlQuery])

  // Input-level keyboard handling: arrow keys, enter, escape
  const handleInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        dismissSearch()
        return
      }

      if (!isOpen || !selectableItems.length || (selectedIndex < 0 && e.key === 'Enter')) {
        // Plain Enter on empty/loading state: navigate to /search if query is long enough
        if (e.key === 'Enter' && query.trim().length >= MIN_QUERY_LENGTH) {
          e.preventDefault()
          inputRef.current?.blur()
          navigate(() => router.push(`/search?q=${encodeURIComponent(query.trim())}`))
          setIsOpen(false)
          onClose()
        }
        return
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex((i) => (i + 1) % selectableItems.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex((i) => (Math.max(0, i) - 1 + selectableItems.length) % selectableItems.length)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const item = selectableItems[selectedIndex]
        if (item) {
          navigate(() => router.push(item.href))
          handleSelect()
        }
      }
    },
    [isOpen, selectableItems, selectedIndex, query, router, handleSelect, dismissSearch, onClose, inputRef]
  )

  const trimmedLength = query.trim().length
  const isQueryTooShort = trimmedLength > 0 && trimmedLength < MIN_QUERY_LENGTH
  const hasResults = boards.length > 0 || tiles.length > 0
  const showDropdown = isOpen && trimmedLength > 0

  // Helper: position within selectableItems for an item by type+id
  const indexOfBoard = (id: string) =>
    selectableItems.findIndex((it) => it.type === 'board' && it.id === id)
  const indexOfTile = (id: string) =>
    selectableItems.findIndex((it) => it.type === 'tile' && it.id === id)
  const indexOfViewAll = () => selectableItems.findIndex((it) => it.type === 'view-all')

  function handleMobileKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!isOpen || !window.matchMedia('(width < 48rem)').matches) return
    if (event.key === 'Escape' && event.target !== inputRef.current) dismissSearch()
    if (event.key !== 'Tab') return

    const controls = event.currentTarget.querySelectorAll<HTMLElement>('input, button, a[href]')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.target === event.currentTarget || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }
  }

  return (
    <div ref={containerRef} aria-busy={pending} role="search" aria-label="Search boards and tiles" tabIndex={-1} onKeyDown={handleMobileKeys} className="aria-busy:opacity-65 outline-none relative w-full max-w-xl flex items-center">
      {pending && <span role="status" className="sr-only">Opening results</span>}
      {isOpen && (
        <div aria-hidden="true" className="md:hidden fixed inset-0 -z-10 bg-black/35 touch-none" onClick={dismissSearch} />
      )}
      <div className="relative group flex-1 min-w-0">
        <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none transition-colors group-focus-within:text-gray-600" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setIsOpen(true)
            setQuery(e.target.value)
          }}
          onFocus={() => {
            setIsOpen(true)
            if (window.matchMedia('(width < 48rem)').matches) onActivate()
          }}
          onKeyDown={handleInputKeyDown}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Search boards and tiles"
          placeholder="Search boards and tiles"
          className="w-full h-10 pl-10 pr-12 md:pr-28 text-sm bg-gray-100 md:bg-white border border-transparent md:border-gray-200 rounded-xl md:rounded-full md:shadow-sm md:hover:border-gray-300 focus:outline-none focus:ring-1 focus:ring-black/20 md:focus:ring-2 md:focus:ring-teal-500/30 md:focus:border-teal-500 transition-all placeholder:text-gray-400"
          data-testid="global-search-input"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls="global-search-listbox"
          aria-autocomplete="list"
        />
        {/* Right-side controls: hint, then clear button */}
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          {query.trim() ? (
            <>
              <span className="hidden md:flex items-center gap-1 text-[10px] font-medium text-gray-500">
                <kbd className="px-1.5 py-0.5 bg-gray-50 border border-gray-200 rounded">↵</kbd>
                <span>to search</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  inputRef.current?.focus()
                }}
                aria-label="Clear search"
                className="flex items-center justify-center w-5 h-5 max-md:after:absolute max-md:after:size-11 rounded-full bg-gray-200 hover:bg-gray-300 text-gray-600 transition-colors"
                data-testid="global-search-clear"
              >
                <ClearIcon className="w-3 h-3" />
              </button>
            </>
          ) : (
            <kbd className="hidden md:flex items-center gap-0.5 h-5 px-1.5 text-[10px] font-medium text-gray-400 bg-gray-50 border border-gray-200 rounded">
              ⌘K
            </kbd>
          )}
        </div>
      </div>

      {isOpen && (
        <button
          type="button"
          aria-label="Cancel search"
          className="md:hidden h-11 px-2 ml-1 text-base font-medium"
          onClick={dismissSearch}
        >
          Cancel
        </button>
      )}

      {showDropdown && (
        <div
          id="global-search-listbox"
          role="listbox" aria-busy={isLoading}
          className="absolute top-full -inset-x-2 md:inset-x-0 mt-2 bg-white md:border border-gray-200 rounded-xl md:shadow-xl max-h-[calc(var(--available,100dvh)-6rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain z-50"
          data-testid="global-search-dropdown"
        >
          {/* Quick preview indicator */}
          {hasResults && (
            <div className="hidden md:block px-3 py-1.5 text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-50 border-b border-gray-100">
              Quick preview · Press ↵ Enter for full search
            </div>
          )}

          {/* Too-short hint */}
          {isQueryTooShort && (
            <div className="px-4 py-6 text-sm text-gray-500 text-center">
              Type at least {MIN_QUERY_LENGTH} characters to search
            </div>
          )}

          {!isQueryTooShort && isLoading && !hasResults && (
            <div className="px-4 py-6 text-sm text-gray-500 text-center">Searching...</div>
          )}

          {!failed && !isQueryTooShort && !isLoading && !hasResults && (
            <div className="px-4 py-6 text-sm text-gray-500 text-center">
              No results for &ldquo;{query.trim()}&rdquo;
            </div>
          )}

          {order.map(group => group === 'boards' ? boards.length > 0 && (
            <div key="boards" className="py-1">
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Boards
              </div>
              {boards.map((board) => {
                const idx = indexOfBoard(board.id)
                const selected = idx === selectedIndex
                return (
                  <Link prefetch={false}
                    key={board.id}
                    href={`/boards/${board.id}`}
                    onNavigate={event => selectResult(event, selectableItems[idx].href)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    role="option"
                    aria-selected={selected}
                    className={`flex items-start gap-3 px-3 py-2 transition-colors ${
                      selected ? 'bg-teal-50' : 'hover:bg-gray-50'
                    }`}
                    data-testid={`global-search-board-${board.id}`}
                  >
                    <BoardIcon className="w-4 h-4 mt-0.5 text-gray-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-900 truncate">
                          {board.name}
                        </span>
                        {board.visibility === 'public' && (
                          <span className="text-[10px] text-gray-400 px-1 py-0.5 rounded bg-gray-100 shrink-0">
                            public
                          </span>
                        )}
                      </div>
                      {board.description && (
                        <p className="text-xs text-gray-500 truncate">{board.description}</p>
                      )}
                      <p className="text-[11px] text-gray-400">
                        {board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}
                      </p>
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : tiles.length > 0 && (
            <div key="tiles" className="py-1 border-t border-gray-100">
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Tiles
              </div>
              {tiles.map((tile) => {
                const idx = indexOfTile(tile.id)
                const selected = idx === selectedIndex
                return (
                  <Link prefetch={false}
                    key={tile.id}
                    href={`/tiles/${tile.id}`}
                    onNavigate={event => selectResult(event, selectableItems[idx].href)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    role="option"
                    aria-selected={selected}
                    className={`flex items-start gap-3 px-3 py-2 transition-colors ${
                      selected ? 'bg-teal-50' : 'hover:bg-gray-50'
                    }`}
                    data-testid={`global-search-tile-${tile.id}`}
                  >
                    {tile.image?.thumbnail_url ? (
                      <img
                        src={tile.image.thumbnail_url}
                        alt=""
                        className="w-8 h-8 object-cover rounded shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 bg-gray-100 rounded shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-gray-900 truncate">
                        {tile.title || 'Untitled tile'}
                      </div>
                      {tile.caption && (
                        <p className="text-xs text-gray-500 truncate">{tile.caption}</p>
                      )}
                    </div>
                  </Link>
                )
              })}
            </div>
          ))}

          {failed && !isLoading && (
            <button className="min-h-11 w-full text-sm" onClick={() => setRetry(retry + 1)}>
              Some results failed to load. Retry
            </button>
          )}
          {/* "View all" footer */}
          {!isLoading && hasResults && query.trim() && (() => {
            const idx = indexOfViewAll()
            const selected = idx === selectedIndex
            return (
              <Link prefetch={false}
                href={`/search?q=${encodeURIComponent(query.trim())}`}
                onNavigate={event => selectResult(event, selectableItems[idx].href)}
                onMouseEnter={() => setSelectedIndex(idx)}
                role="option"
                aria-selected={selected}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm border-t border-gray-100 transition-colors ${
                  selected ? 'bg-teal-50 text-teal-700' : 'text-gray-600 hover:bg-gray-50'
                }`}
                data-testid="global-search-view-all"
              >
                <span>
                  View all results for{' '}
                  <span className="font-medium text-gray-900">&ldquo;{query.trim()}&rdquo;</span>
                </span>
                <span className="hidden md:flex items-center gap-1 text-xs text-gray-400">
                  <kbd className="px-1.5 py-0.5 bg-gray-50 border border-gray-200 rounded text-[10px]">
                    ↵
                  </kbd>
                </span>
              </Link>
            )
          })()}
        </div>
      )}
    </div>
  )
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
    </svg>
  )
}

function ClearIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function BoardIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
    </svg>
  )
}
