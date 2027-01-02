'use client'

import type { dashboardCounts, dashboardPage, DashboardFilter, DashboardSort } from '@/lib/services/dashboard-boards'
import { usePersonalLibrary, useSharing } from './library-mode'

import { useState, useRef, useTransition, useCallback, useEffect, type MouseEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { imageFilter, imageFilters, imageSort, imageSorts, libraryUrl } from '@/lib/library-filter'
import { AddMenu } from './add-menu'
import Link from '@/components/pending-link'
import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'

type BoardPage = Awaited<ReturnType<typeof dashboardPage>>

interface BoardsGridProps {
  initial: BoardPage
  counts: Awaited<ReturnType<typeof dashboardCounts>>
}

export function BoardsGrid({ initial, counts }: BoardsGridProps) {
  const router = useRouter()
  const [pending, navigate] = useTransition()
  const params = useSearchParams()
  const filter = imageFilter(params.get('filter'))
  const sort = imageSort(params.get('sort'))
  const personal = usePersonalLibrary()
  const sharing = useSharing()
  const picker = useTilePicker()
  const toolbar = useRef<HTMLDivElement>(null)
  const pagerTap = useRef<{ x: number; y: number; time: number } | null>(null)
  const active = useRef<AbortController | null>(null)
  const [request, setRequest] = useState<{ sort: DashboardSort; filter: DashboardFilter } | null>(null)
  const loading = !!request
  const [error, setError] = useState(false)
  const [view, setView] = useState<{
    initial: BoardPage
    page: BoardPage
    sort: DashboardSort
    filter: DashboardFilter
    history: (string | undefined)[]
  } | null>(null)
  const expanded = !!view
  const visibilityFilter = view?.filter ?? 'all'
  const sortBy = view?.sort ?? 'updated'
  const { boards, next } = view?.page ?? initial
  const history = view?.history ?? []
  const expanding = loading && view?.page === initial && initial.next
  const placeholders = expanding ? Math.min(counts.all, 24) - boards.length : 0
  const wizardBoards = boards.filter(b => b.canAdd).map(b => ({ id: b.id, name: b.name }))

  const browse = useCallback(async (order: DashboardSort, visibility: DashboardFilter, pages: (string | undefined)[] = [undefined]) => {
    active.current?.abort()
    active.current = new AbortController()
    const { signal } = active.current
    setError(false)
    setRequest({ sort: order, filter: visibility })
    try {
      const response = await fetch('/dashboard/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sort: order, filter: visibility, cursor: pages.at(-1) }),
        signal,
      })
      if (!response.ok) throw new Error()
      const page: BoardPage = await response.json()
      if (!signal.aborted) {
        setView({ initial, page, filter: visibility, sort: order, history: pages })
      }
    } catch {
      if (!signal.aborted) {
        setError(true)
        setView(current => current?.page === initial && initial.next ? null : current)
      }
    } finally {
      if (!signal.aborted) setRequest(null)
    }
  }, [initial])

  useEffect(() => () => active.current?.abort(), [])

  // Paging puts cards under the old button. Ignore only repeat pointer clicks there.
  function guardRepeat(event: MouseEvent) {
    const tap = pagerTap.current
    if (event.detail && tap && performance.now() - tap.time < 350 &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 32) {
      tap.time = performance.now()
      event.preventDefault()
      event.stopPropagation()
    }
  }

  function turnPage(event: MouseEvent, pages: (string | undefined)[]) {
    pagerTap.current = event.detail
      ? { x: event.clientX, y: event.clientY, time: performance.now() }
      : null
    if (toolbar.current && toolbar.current.getBoundingClientRect().top < 0) {
      toolbar.current.scrollIntoView({ behavior: 'instant' })
    }
    browse(sortBy, visibilityFilter, pages)
  }

  // Mutations can reorder boards across page boundaries. Restart the filtered list.
  useEffect(() => {
    if (view && view.initial !== initial && !error) browse(view.sort, view.filter)
  }, [initial, view, browse, error])

  const filterOptions: { value: DashboardFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'private', label: 'Private' },
    { value: 'public', label: 'Public' },
    { value: 'link_shared', label: 'Link only' },
    { value: 'invited', label: 'Shared with me' },
  ]

  const sortOptions: { value: DashboardSort; label: string }[] = [
    { value: 'updated', label: 'Last updated' },
    { value: 'created', label: 'Date created' },
    { value: 'name', label: 'Name' },
    { value: 'tiles', label: 'Most tiles' },
  ]

  return (
    <>
      <div ref={toolbar} aria-busy={pending || loading} className="aria-busy:opacity-65 home-toolbar flex flex-wrap items-center gap-2 max-[360px]:gap-1 mb-2">
        <h1 className="sr-only">Library</h1>
        <label className="mobile-toolbar relative flex items-center gap-1 px-2 h-11 text-sm font-semibold rounded-full">
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4" />
          </svg>
          {{ newest: 'Newest', oldest: 'Oldest', edited: 'Edited', title: 'A–Z' }[sort]}
          <select aria-label="Sort images" value={sort}
            onChange={event => navigate(() => router.push(libraryUrl(filter, imageSort(event.target.value))))}
            className="absolute inset-0 size-full opacity-0 cursor-pointer text-base">
            {Object.entries(imageSorts).map(([value, name]) => (
              <option key={value} value={value}>{name}</option>
            ))}
          </select>
        </label>
        <label className="mobile-toolbar mr-auto relative flex items-center justify-center gap-2 size-11 md:w-auto md:px-3 text-sm rounded-full">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <path d="M3 7h4m4 0h10M3 17h10m4 0h4" />
            <circle cx="9" cy="7" r="2" /><circle cx="15" cy="17" r="2" />
          </svg>
          <span className="hidden md:inline">{filter === 'all' ? 'Filter' : imageFilters[filter]}</span>
          <select aria-label="Filter images" value={filter}
            onChange={event => navigate(() => router.push(libraryUrl(imageFilter(event.target.value), sort)))}
            className="absolute inset-0 size-full opacity-0 cursor-pointer text-base">
            {Object.entries(imageFilters).map(([value, name]) => (
              <option key={value} value={value}>{name}</option>
            ))}
          </select>
        </label>
        <button
          className="home-all mobile-toolbar px-2 h-11 flex items-center gap-1 text-sm font-semibold text-stone-900 disabled:opacity-60"
          hidden={!counts.all} disabled={loading || !counts.all}
          aria-expanded={expanded}
          onClick={() => {
            setError(false)
            if (expanded) setView(null)
            else {
              setView({ initial, page: initial, filter: 'all', sort: 'updated', history: [undefined] })
              if (initial.next) browse('updated', 'all')
            }
          }}
        >
          {loading ? <span role="status">Loading…</span> : expanded ? 'Collapse' : 'All boards'}
          <svg className="max-[360px]:hidden" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d={expanded ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        {counts.all > 0 && (
          <div className={`flex flex-wrap gap-2 order-last w-full ${expanded ? '' : 'hidden'}`}>
            {sharing && (
              <select disabled={loading} aria-label="Filter boards" value={request?.filter ?? visibilityFilter}
                className="action action-secondary max-w-full"
                onChange={event => browse(sortBy, event.target.value as DashboardFilter)}>
                {filterOptions.map(({ value, label }) => (
                  <option key={value} value={value}>{label} ({counts[value]})</option>
                ))}
              </select>
            )}
            <select disabled={loading} aria-label="Sort boards" value={request?.sort ?? sortBy}
              className="action action-secondary max-w-full"
              onChange={event => browse(event.target.value as DashboardSort, visibilityFilter)}>
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        )}
        <AddMenu boards={wizardBoards} hasBoards={counts.all > counts.invited} />
        {filter !== 'all' && (
          <div className="w-full order-last md:hidden">
            <Link href={libraryUrl('all', sort)} aria-label={`Clear filter: ${imageFilters[filter]}`}
              className="inline-flex items-center gap-3 rounded-full bg-stone-100 px-4 h-11 text-sm">
              {imageFilters[filter]} <span aria-hidden="true">×</span>
            </Link>
          </div>
        )}
      </div>
      {error && <p role="alert">Couldn’t load boards. Try again or refresh the page.</p>}
      {counts.all === 0 && (
        <p className="flex min-h-12 items-center justify-center text-center text-sm text-stone-600">Create your first board to start saving images.</p>
      )}

      {/* Empty state for filtered results */}
      {boards.length === 0 && counts.all > 0 && (
        <div className="rounded-lg border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm text-gray-400">No boards match this filter.</p>
        </div>
      )}

      <div onClickCapture={guardRepeat} aria-busy={loading} className={expanded
        ? 'grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-5'
        : 'flex gap-5 overflow-x-auto snap-x -mx-4 px-4 py-1 scroll-px-4 [scrollbar-width:none]'
      }>
        {boards.map((board, index) => (
          <article key={board.id} className={`relative min-w-0 ${expanded ? '' : 'shrink-0 snap-start'}`}>
            <Link
              href={`/boards/${board.id}`}
              prefetch={expanded ? false : undefined}
              className={`board-link group ${expanded ? 'block scroll-mb-24' : 'flex gap-2.5 items-center max-w-48 rounded-lg'}`}
              onPointerDown={event => {
                if (event.pointerType === 'touch' && event.isPrimary) event.currentTarget.setAttribute('data-pressed', '')
              }}
              onPointerUp={event => event.currentTarget.removeAttribute('data-pressed')}
              onPointerCancel={event => event.currentTarget.removeAttribute('data-pressed')}
              data-testid={`board-card-${board.id}`}
            >
              <div className={`overflow-hidden ${expanded ? 'aspect-square rounded-xl bg-gray-100' : 'size-12 shrink-0 rounded-[10px] bg-gray-100'}`}>
                {board.coverUrl && (
                  <img
                    src={board.coverUrl}
                    alt=""
                    className="size-full object-contain"
                    loading={index < 3 ? 'eager' : 'lazy'}
                  />
                )}
              </div>
              <div className={expanded ? 'mt-2' : 'min-w-0'}>
                <h2 className="text-sm font-semibold tracking-tight truncate group-hover:text-teal-700">{board.name}</h2>
                <span className="block text-[13px] text-stone-600">
                  {board._count.board_tiles} {board._count.board_tiles === 1 ? 'tile' : 'tiles'}
                </span>
                <p className={expanded ? 'text-[13px] text-stone-600 truncate' : 'sr-only'}>
                  {sharing && (board.invited ? (personal && board.sharedBy ? 'From ' + board.sharedBy : 'Shared with me') : board.visibility === 'link_shared' ? 'Link only' : board.visibility === 'public' ? 'Public' : 'Private')}
                  <span className="hidden md:inline">{board.description && (!sharing ? board.description : ' · ' + board.description)}</span>
                </p>
              </div>
            </Link>
            {expanded && board.canAdd && !board.coverUrl && (
              <div className="absolute top-0 w-full aspect-square grid place-items-center pointer-events-none">
                <button
                  className="pointer-events-auto min-h-11 text-sm font-medium rounded-full bg-white px-4 py-2 hover:text-teal-700"
                  onClick={() => picker.open(board.id)}
                  aria-label={`Add tiles to ${board.name}`}
                >
                  + Add tiles
                </button>
              </div>
            )}
          </article>
        ))}
        {Array.from({ length: placeholders }, (_, index) => (
          <div key={index} aria-hidden="true">
            <div className="aspect-square rounded-xl bg-gray-100" />
            <div className="mt-2 h-5 w-2/3 rounded bg-gray-100" />
            <div className="text-[13px] invisible">Tiles<br />{sharing && 'Visibility'}</div>
          </div>
        ))}
      </div>

      {expanded && (expanding ? counts.all > 24 : next || history.length > 1) && (
        <nav aria-label="Board pages" onClickCapture={guardRepeat} className="mt-4 flex justify-center gap-4">
          {history.length > 1 && (
            <button disabled={loading} className="action action-secondary"
              onClick={event => turnPage(event, history.slice(0, -1))}>
              Previous boards
            </button>
          )}
          {next && (
            <button disabled={loading} className="action action-secondary"
              onClick={event => turnPage(event, [...history, next])}>
              Next boards
            </button>
          )}
        </nav>
      )}

      {picker.selection && (
        <CreateTileWizard
          boards={wizardBoards}
          preselectedBoardId={picker.selection.boardId}
          initialFile={picker.selection.file}
          onClose={picker.close}
        />
      )}
    </>
  )
}
