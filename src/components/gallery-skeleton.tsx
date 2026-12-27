import { masonryStyles } from './masonry-grid'

interface GallerySkeletonProps {
  search?: boolean
  home?: boolean
  ratios?: number[]
}

const squares = Array<number>(12).fill(1)

export function GallerySkeleton({ search, home, ratios = squares }: GallerySkeletonProps) {
  const styles = search ? [] : masonryStyles(ratios)
  return (
    <div role="status" aria-label="Loading images" className="loading-frame">
      {!search && (
        <div className="flex h-12 md:h-9 md:mb-2 items-center justify-around md:justify-end md:gap-4">
          <div className="size-5 rounded bg-stone-200 md:w-20" />
          <div className="size-5 rounded bg-stone-200 md:w-20" />
        </div>
      )}
      <ul aria-hidden data-gallery={search ? undefined : home ? 'home' : 'board'}
        className={search ? 'grid max-md:-mx-4 grid-cols-3 md:grid-cols-5 gap-0.5' : 'gallery-grid grid items-start'}>
        {ratios.map((_, i) => (
          <li key={i} style={styles[i]}>
            <div className="gallery-image bg-stone-200/70 md:rounded-sm" />
            <div className="gallery-title h-6" />
          </li>
        ))}
      </ul>
    </div>
  )
}

export function BoardSkeleton({ shared = false }: { shared?: boolean }) {
  return (
    <>
      <div aria-hidden className="board-header flex max-md:-mt-3 py-1.5 gap-2 items-center">
        <div className="size-11 rounded-full bg-stone-100 md:hidden" />
        <div className="flex-1">
          <div className="h-6 w-32 rounded bg-stone-200 md:h-8" />
          <div className="h-4 w-16 rounded bg-stone-100 md:hidden" />
          {shared && <div className="mt-1 h-4 w-20 rounded bg-stone-100" />}
        </div>
        {!shared && <div className="size-11 md:h-9 rounded-full bg-stone-100" />}
      </div>
      <GallerySkeleton />
    </>
  )
}
