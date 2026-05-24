'use client'

import { useState, useMemo, useRef, useEffect } from 'react'
import Link from 'next/link'
import { CreateTileWizard } from './create-tile-wizard'

interface Board {
  id: string
  name: string
  description: string | null
  visibility: string
  _count: { board_tiles: number }
  previewUrls?: string[]
  created_at?: string
  updated_at?: string
}

type VisibilityFilter = 'all' | 'private' | 'public' | 'link_shared'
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
        className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-700 hover:bg-gray-50 transition-colors"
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
        <div className="absolute right-0 mt-1 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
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
        className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-700 hover:bg-gray-50 transition-colors"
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
        <div className="absolute right-0 mt-1 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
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

function BoardPreview({ urls, tileCount, onAddClick }: { urls: string[]; tileCount: number; onAddClick: () => void }) {
  if (urls.length === 0) {
    return (
      <button
        onClick={(e) => {
          e.preventDefault()
          onAddClick()
        }}
        className="w-16 h-16 rounded bg-gray-50 border border-dashed border-gray-200 flex items-center justify-center shrink-0 hover:border-gray-300 hover:bg-gray-100 transition-colors"
        aria-label="Add tiles to board"
      >
        <span className="text-gray-400 text-xl">+</span>
      </button>
    )
  }

  if (tileCount <= 3 || urls.length === 1) {
    return (
      <img
        src={urls[0]}
        alt=""
        className="w-16 h-16 rounded object-cover shrink-0"
        loading="lazy"
      />
    )
  }

  // 2x2 grid for 4+ tiles
  const gridUrls = urls.slice(0, 4)
  return (
    <div className="w-16 h-16 grid grid-cols-2 grid-rows-2 gap-0.5 rounded overflow-hidden shrink-0">
      {gridUrls.map((url, i) => (
        <img key={i} src={url} alt="" className="w-full h-full object-cover" loading="lazy" />
      ))}
      {gridUrls.length < 4 &&
        Array.from({ length: 4 - gridUrls.length }).map((_, i) => (
          <div key={`empty-${i}`} className="bg-gray-100" />
        ))}
    </div>
  )
}

interface BoardsGridProps {
  boards: Board[]
  initialLimit?: number
  showFilters?: boolean
}

export function BoardsGrid({ boards, initialLimit = 9, showFilters = true }: BoardsGridProps) {
  const [showAll, setShowAll] = useState(false)
  const [addToBoardId, setAddToBoardId] = useState<string | null>(null)
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('updated')

  // Filter and sort boards
  const filteredAndSortedBoards = useMemo(() => {
    let result = [...boards]
    
    // Filter by visibility
    if (visibilityFilter !== 'all') {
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

  const visibleBoards = showAll ? filteredAndSortedBoards : filteredAndSortedBoards.slice(0, initialLimit)
  const hasMore = filteredAndSortedBoards.length > initialLimit

  // Count boards by visibility for filter badges
  const counts = useMemo(() => ({
    all: boards.length,
    private: boards.filter(b => b.visibility === 'private').length,
    public: boards.filter(b => b.visibility === 'public').length,
    link_shared: boards.filter(b => b.visibility === 'link_shared').length,
  }), [boards])

  // Convert boards to format expected by CreateTileWizard
  const wizardBoards = boards.map(b => ({ id: b.id, name: b.name }))

  if (boards.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-200 p-10 text-center">
        <p className="text-sm text-gray-400">No boards yet. Create your first board to get started.</p>
      </div>
    )
  }

  const filterOptions: { value: VisibilityFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'private', label: 'Private' },
    { value: 'public', label: 'Public' },
    { value: 'link_shared', label: 'Shared' },
  ]

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'updated', label: 'Last updated' },
    { value: 'created', label: 'Date created' },
    { value: 'name', label: 'Name' },
    { value: 'tiles', label: 'Most tiles' },
  ]

  return (
    <>
      {/* Filter and Sort Controls */}
      {showFilters && (
        <div className="flex items-center gap-2 mb-4 justify-end">
          {/* Filter Dropdown */}
          <FilterDropdown
            value={visibilityFilter}
            onChange={setVisibilityFilter}
            options={filterOptions}
            counts={counts}
          />

          {/* Sort Dropdown */}
          <SortDropdown
            value={sortBy}
            onChange={setSortBy}
            options={sortOptions}
          />
        </div>
      )}

      {/* Empty state for filtered results */}
      {filteredAndSortedBoards.length === 0 && visibilityFilter !== 'all' && (
        <div className="rounded-lg border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm text-gray-400">No {visibilityFilter.replace('_', ' ')} boards.</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleBoards.map((board) => (
          <Link
            key={board.id}
            href={`/boards/${board.id}`}
            className="group rounded-lg border border-gray-200 bg-white p-3 hover:border-gray-300 hover:shadow-sm transition-all h-[88px] flex gap-3"
            data-testid={`board-card-${board.id}`}
          >
            <BoardPreview urls={board.previewUrls || []} tileCount={board._count.board_tiles} onAddClick={() => setAddToBoardId(board.id)} />
            <div className="flex flex-col min-w-0 flex-1">
              <h3 className="font-medium text-gray-900 truncate group-hover:text-teal-600 transition-colors">
                {board.name}
              </h3>
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-400">
                <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">
                  {board.visibility}
                </span>
                <span>{board._count.board_tiles} tiles</span>
              </div>
              {board.description && (
                <p 
                  className="text-xs text-gray-500 mt-1 line-clamp-1"
                  title={board.description}
                >
                  {board.description}
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
      
      {hasMore && !showAll && (
        <button
          onClick={() => setShowAll(true)}
          className="mt-4 w-full py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          Show {filteredAndSortedBoards.length - initialLimit} more boards
        </button>
      )}

      {addToBoardId && (
        <CreateTileWizard
          boards={wizardBoards}
          preselectedBoardId={addToBoardId}
          onClose={() => setAddToBoardId(null)}
        />
      )}
    </>
  )
}
