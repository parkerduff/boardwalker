import { GallerySkeleton } from '@/components/gallery-skeleton'
export function BoardsSectionSkeleton() {
  return (
    <div className="motion-safe:animate-pulse" aria-hidden="true">
      <div className="mb-2 flex justify-between">
        <div className="h-11 w-20 rounded-full bg-stone-100" />
        <div className="h-11 w-28 rounded-full bg-stone-100" />
      </div>
      <div className="flex gap-5 overflow-hidden py-1">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-12 w-32 shrink-0 rounded-lg bg-stone-200" />
        ))}
      </div>
    </div>
  )
}

export default function LibraryLoading() {
  return <><BoardsSectionSkeleton /><GallerySkeleton /></>
}
