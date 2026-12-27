import { GallerySkeleton } from '@/components/gallery-skeleton'

export default function BoardLoading() {
  return (
    <div aria-hidden="true">
      <div className="flex h-16 gap-3 items-center">
        <div className="size-11 rounded-full bg-stone-100 md:hidden" />
        <div className="flex-1">
          <div className="h-5 w-32 rounded bg-stone-200" />
          <div className="mt-2 h-3 w-16 rounded bg-stone-100" />
        </div>
        <div className="size-11 rounded-full bg-stone-100" />
      </div>
      <GallerySkeleton />
    </div>
  )
}
