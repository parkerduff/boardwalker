import Link from '@/components/pending-link'

interface BoardHeaderProps {
  board: { name: string; description: string | null; tile_count: number }
  visibility?: string
  owner?: string | null
  children?: React.ReactNode
}

export function BoardHeader({ board, visibility, owner, children }: BoardHeaderProps) {
  const shared = visibility === 'public' || visibility === 'link_shared'
  return (
    <header data-owner={!!owner || undefined} className="board-header flex items-center justify-between gap-2 max-md:-mx-1 max-md:-mt-3 py-1.5">
      <Link href={shared ? '/' : '/dashboard'} aria-label={shared ? 'Back to home' : 'Back to boards'} className="mobile-toolbar shrink-0 md:hidden grid place-items-center size-11 text-zinc-900">
        <svg width="12" height="20" viewBox="0 0 12 20" fill="none" aria-hidden="true">
          <path d="M10 2L2 10l8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap md:flex-nowrap items-center gap-x-2 md:gap-3 text-xs text-stone-600">
          <h1 className="max-md:w-full text-lg leading-6 md:text-2xl tracking-tight font-semibold truncate text-text-primary">
            {board.name}
          </h1>
          {visibility && <span className="capitalize shrink-0">
            {visibility === 'link_shared' ? 'Link only' : visibility}
          </span>}
          <span className="shrink-0">{board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}</span>
        </div>
        {board.description && <p className="mt-1 text-sm text-stone-600">{board.description}</p>}
        {owner && <p className="mt-1 text-xs text-stone-600">by {owner}</p>}
      </div>
      {children}
    </header>
  )
}

interface BoardPaginationProps {
  path: string
  cursor?: string | null
  nextCursor?: string | null
}

export function BoardPagination({ path, cursor, nextCursor }: BoardPaginationProps) {
  if (!cursor && !nextCursor) return null
  return (
    <nav aria-label="Board pages" className="mt-10 flex justify-center gap-3">
      {cursor && (
        <Link href={path} className="action action-secondary" data-testid="pagination-first-btn">
          ← First
        </Link>
      )}
      {nextCursor && (
        <Link href={`${path}?cursor=${encodeURIComponent(nextCursor)}`}
          className="action action-secondary" data-testid="pagination-next-btn">
          Next →
        </Link>
      )}
    </nav>
  )
}
