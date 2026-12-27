'use client'

import { usePersonalLibrary } from './library-mode'

import { useState, useMemo, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { imageFilter, imageFilters, imageSort, imageSorts, libraryUrl } from '@/lib/library-filter'
import { AddMenu } from './add-menu'
import Link from '@/components/pending-link'
import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'

interface Board {
  id: string
  name: string
  description: string | null
  visibility: string
  invited?: boolean
  _count: { board_tiles: number }
  coverUrl?: string
  created_at?: string
  updated_at?: string
}

type VisibilityFilter = 'all' | 'private' | 'public' | 'link_shared' | 'invited'
type SortOption = 'updated' | 'created' | 'name' | 'tiles'

interface BoardsGridProps {
  boards: Board[]
  initialLimit?: number
  showFilters?: boolean
}

export function BoardsGrid({ boards, initialLimit = 9, showFilters = true }: BoardsGridProps) {
  const router = useRouter()
  const [pending, navigate] = useTransition()
  const params = useSearchParams()
  const filter = imageFilter(params.get('filter'))
  const sort = imageSort(params.get('sort'))
  const personal = usePersonalLibrary()
  const [expanded, setExpanded] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const picker = useTilePicker()
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('updated')

  // Filter and sort boards
  const filteredAndSortedBoards = useMemo(() => {
    let result = [...boards]
    
    // Filter by visibility
    if (visibilityFilter === 'invited') {
      result = result.filter(b => b.invited)
    } else if (visibilityFilter !== 'all') {
      result = result.filter(b => b.visibility === visibilityFilter)
    }
    
    // Sort
    result.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'tiles':
          return b._count.board_tiles - a._count.board_tiles
        case 'created':
          return (b.created_at || '').localeCompare(a.created_at || '')
        case 'updated':
        default:
          return (b.updated_at || '').localeCompare(a.updated_at || '')
      }
    })
    
    return result
  }, [boards, visibilityFilter, sortBy])

  const visibleBoards = expanded && showAll ? filteredAndSortedBoards : filteredAndSortedBoards.slice(0, initialLimit)
  const hasMore = filteredAndSortedBoards.length > initialLimit

  // Count boards by visibility for filter badges
  const counts = useMemo(() => ({
    all: boards.length,
    invited: boards.filter(b => b.invited).length,
    private: boards.filter(b => b.visibility === 'private').length,
    public: boards.filter(b => b.visibility === 'public').length,
    link_shared: boards.filter(b => b.visibility === 'link_shared').length,
  }), [boards])

  // Convert boards to format expected by CreateTileWizard
  const wizardBoards = boards.filter(b => !b.invited).map(b => ({ id: b.id, name: b.name }))

  const filterOptions: { value: VisibilityFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'private', label: 'Private' },
    { value: 'public', label: 'Public' },
    { value: 'link_shared', label: 'Link only' },
    { value: 'invited', label: 'Shared with me' },
  ]

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'updated', label: 'Last updated' },
    { value: 'created', label: 'Date created' },
    { value: 'name', label: 'Name' },
    { value: 'tiles', label: 'Most tiles' },
  ]

  return (
    <>
      <div aria-busy={pending} className="aria-busy:opacity-65 home-toolbar flex flex-wrap items-center gap-2 max-[360px]:gap-1 mb-2">
        <h1 className="sr-only">Library</h1>
        <label className="mobile-toolbar relative flex items-center gap-1 px-2 h-11 text-sm font-semibold rounded-full focus-within:ring-2">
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
        <label className="mobile-toolbar mr-auto relative flex items-center justify-center gap-2 size-11 md:w-auto md:px-3 text-sm rounded-full focus-within:ring-2">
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
          className="home-all mobile-toolbar px-2 h-11 flex items-center gap-1 text-sm font-semibold text-stone-900 disabled:hidden"
          disabled={!boards.length}
          aria-expanded={expanded}
          onClick={() => {
            if (expanded) setVisibilityFilter('all')
            setExpanded(!expanded)
          }}
        >
          {expanded ? 'Collapse' : 'All boards'}
          <svg className="max-[360px]:hidden" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d={expanded ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        {showFilters && boards.length > 0 && (
          <div className={`flex flex-wrap gap-2 order-last w-full ${expanded ? '' : 'hidden'}`}>
            {!personal && (
              <select aria-label="Filter boards" value={visibilityFilter}
                className="action action-secondary max-w-full"
                onChange={event => setVisibilityFilter(event.target.value as VisibilityFilter)}>
                {filterOptions.map(({ value, label }) => (
                  <option key={value} value={value}>{label} ({counts[value]})</option>
                ))}
              </select>
            )}
            <select aria-label="Sort boards" value={sortBy}
              className="action action-secondary max-w-full"
              onChange={event => setSortBy(event.target.value as SortOption)}>
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        )}
        <AddMenu boards={wizardBoards} />
        {filter !== 'all' && (
          <div className="w-full order-last md:hidden">
            <Link href={libraryUrl('all', sort)} aria-label={`Clear filter: ${imageFilters[filter]}`}
              className="inline-flex items-center gap-3 rounded-full bg-stone-100 px-4 h-11 text-sm">
              {imageFilters[filter]} <span aria-hidden="true">×</span>
            </Link>
          </div>
        )}
      </div>
      {boards.length === 0 && (
        <p className="flex min-h-12 items-center justify-center text-center text-sm text-stone-600">Create your first board to start saving images.</p>
      )}

      {/* Empty state for filtered results */}
      {filteredAndSortedBoards.length === 0 && visibilityFilter !== 'all' && (
        <div className="rounded-lg border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm text-gray-400">No boards match this filter.</p>
        </div>
      )}

      <div className={expanded
        ? 'grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-5'
        : 'flex gap-5 overflow-x-auto snap-x -mx-4 px-4 py-1 scroll-px-4 [scrollbar-width:none]'
      }>
        {visibleBoards.map((board, index) => (
          <article key={board.id} className={`relative min-w-0 ${expanded ? '' : 'shrink-0 snap-start'}`}>
            <Link
              href={`/boards/${board.id}`}
              className={expanded ? 'group block scroll-mb-24' : 'group flex gap-2.5 items-center max-w-48 rounded-lg'}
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
                  {!personal && (board.invited ? 'Shared with me' : board.visibility === 'link_shared' ? 'Link only' : board.visibility === 'public' ? 'Public' : 'Private')}
                  <span className="hidden md:inline">{board.description && (personal ? board.description : ' · ' + board.description)}</span>
                </p>
              </div>
            </Link>
            {expanded && !board.invited && !board.coverUrl && (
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
      </div>

      {expanded && hasMore && !showAll && (
        <button
          onClick={() => setShowAll(true)}
          className="mt-4 w-full min-h-11 text-sm text-gray-600 hover:text-gray-700"
        >
          Show {filteredAndSortedBoards.length - initialLimit} more boards
        </button>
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
