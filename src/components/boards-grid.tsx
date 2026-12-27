'use client'

import { usePersonalLibrary } from './library-mode'

import { useState, useMemo, useRef, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { imageFilter, imageFilters, imageSort, imageSorts, libraryUrl } from '@/lib/library-filter'
import { AddMenu } from './add-menu'
import Link from 'next/link'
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

// Filter Dropdown Component
function FilterDropdown({
  value,
  onChange,
  options,
  counts,
}: {
  value: VisibilityFilter
  onChange: (v: VisibilityFilter) => void
  options: { value: VisibilityFilter; label: string }[]
  counts: Record<VisibilityFilter, number>
}) {
  const [isOpen, setIsOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false)
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const currentLabel = options.find(o => o.value === value)?.label || 'All'

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="min-h-11 flex items-center gap-1.5 px-2 md:px-3 py-2 md:py-1.5 text-sm max-md:rounded-full max-md:bg-gray-100 md:border border-gray-200 rounded-md bg-white text-gray-700 hover:bg-gray-50 transition-colors"
      >
        <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
        </svg>
        {value === 'all' ? 'Filter' : currentLabel}
        <svg className={`w-3 h-3 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute left-0 md:left-auto md:right-0 mt-1 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
          {options.map((opt) => {
            const count = counts[opt.value]
            return (
              <button
                key={opt.value}
                onClick={() => {
                  onChange(opt.value)
                  setIsOpen(false)
                }}
                className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between ${
                  value === opt.value
                    ? 'bg-gray-50 text-gray-900'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                <span>{opt.label}</span>
                {opt.value !== 'all' && (
                  <span className="text-gray-400 text-xs">{count}</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Sort Dropdown Component
function SortDropdown({
  value,
  onChange,
  options,
}: {
  value: SortOption
  onChange: (v: SortOption) => void
  options: { value: SortOption; label: string }[]
}) {
  const [isOpen, setIsOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false)
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const currentLabel = options.find(o => o.value === value)?.label || 'Sort'

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="min-h-11 flex items-center gap-1.5 px-2 md:px-3 py-2 md:py-1.5 text-sm max-md:rounded-full max-md:bg-gray-100 md:border border-gray-200 rounded-md bg-white text-gray-700 hover:bg-gray-50 transition-colors"
      >
        <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
        </svg>
        {currentLabel}
        <svg className={`w-3 h-3 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute left-0 md:left-auto md:right-0 mt-1 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => {
                onChange(opt.value)
                setIsOpen(false)
              }}
              className={`w-full text-left px-3 py-2 text-sm ${
                value === opt.value
                  ? 'bg-gray-50 text-gray-900'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface BoardsGridProps {
  boards: Board[]
  initialLimit?: number
  showFilters?: boolean
}

export function BoardsGrid({ boards, initialLimit = 9, showFilters = true }: BoardsGridProps) {
  const router = useRouter()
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
      <div className="home-toolbar flex flex-wrap items-center gap-2 max-[360px]:gap-1 mb-2">
        <h1 className="sr-only">Library</h1>
        <label className="mobile-toolbar relative flex items-center gap-1 px-2 h-11 text-sm font-semibold rounded-full focus-within:ring-2">
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4" />
          </svg>
          {{ newest: 'Newest', oldest: 'Oldest', edited: 'Edited', title: 'A–Z' }[sort]}
          <select aria-label="Sort images" value={sort}
            onChange={event => router.push(libraryUrl(filter, imageSort(event.target.value)))}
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
            onChange={event => router.push(libraryUrl(imageFilter(event.target.value), sort))}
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
              <FilterDropdown
                value={visibilityFilter}
                onChange={setVisibilityFilter}
                options={filterOptions}
                counts={counts}
              />
            )}
            <SortDropdown
              value={sortBy}
              onChange={setSortBy}
              options={sortOptions}
            />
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
        <p className="py-12 text-center text-stone-600">Create your first board to start saving images.</p>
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
                  className="pointer-events-auto text-sm font-medium rounded-full bg-white px-4 py-2 hover:text-teal-700"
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
