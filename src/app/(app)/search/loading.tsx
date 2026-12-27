import { GallerySkeleton } from '@/components/gallery-skeleton'

export default function SearchLoading() {
  return (
    <>
      <div aria-hidden="true" className="flex gap-2 pb-4 overflow-hidden">
        {[96, 132, 100].map(width => (
          <div key={width} style={{ width }} className="shrink-0 h-11 rounded-full bg-stone-100" />
        ))}
      </div>
      <GallerySkeleton search />
    </>
  )
}
