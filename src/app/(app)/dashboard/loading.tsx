import { GallerySkeleton } from '@/components/gallery-skeleton'
export function BoardsSectionSkeleton({ filtered = false }: { filtered?: boolean }) {
  return (
    <div className="loading-frame" aria-hidden="true">
      <div className="dock-picker mobile-toolbar md:hidden" />
      <div className="mb-2 flex justify-between">
        <div className="h-11 w-20 rounded-full bg-stone-100" />
        <div className="h-11 w-28 rounded-full bg-stone-100" />
      </div>
      {filtered && <div className="mb-2 h-11 w-32 rounded-full bg-stone-100 md:hidden" />}
      <div className="flex gap-5 overflow-hidden py-1">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-12 w-32 shrink-0 rounded-lg bg-stone-200" />
        ))}
      </div>
    </div>
  )
}

export function LibrarySkeleton() {
  return <GallerySkeleton home />
}

export default function LibraryLoading() {
  return <><BoardsSectionSkeleton /><LibrarySkeleton /></>
}
