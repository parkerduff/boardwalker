export function GallerySkeleton({ search = false }: { search?: boolean }) {
  return (
    <div aria-hidden="true" className="motion-safe:animate-pulse">
      {!search && (
        <div className="flex h-12 items-center justify-around md:justify-end md:gap-4">
          <div className="size-5 rounded bg-stone-200 md:w-20" />
          <div className="size-5 rounded bg-stone-200 md:w-20" />
        </div>
      )}
      <div className={`grid max-md:-mx-4 grid-cols-3 gap-0.5 ${search ? 'md:grid-cols-5' : 'lg:grid-cols-4 md:gap-1.5'}`}>
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="aspect-square bg-stone-200/70 md:rounded-sm" />
        ))}
      </div>
    </div>
  )
}
